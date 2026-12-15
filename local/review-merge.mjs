import {ensure} from '../lib/errors.mjs';
import {reviewRating} from '../lib/department-review.mjs';

const axes=['time','quality'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const pair=v=>({time:v?.time??null,quality:v?.quality??null});
function sourceId(task,source){
  if(task.remote)return task.remote.id;
  if(!task.sourceUrl)return '';
  const u=new URL(task.sourceUrl);
  return u.origin+u.pathname===source.sourceUrl.split('?')[0]&&u.searchParams.get('table')===source.tableId?u.searchParams.get('record'):'';
}
export function mergeSheet(record,group,source){
  const tasks=[],used=new Set(),children=record.children??={};
  const excluded=[...(record.excluded||[]).filter(e=>!e.fromSheet)];
  const old=record.tasks;
  for(const {task,children:linked} of group?.tasks||[]){
    const remote=task.remote;
    let prior=old.find(t=>sourceId(t,source)===remote.id);
    if(!prior&&source.key==='design'){
      const match=old.filter(t=>!t.remote&&!t.sourceUrl&&t.title===task.title&&t.weight===task.weight);
      if(match.length===1&&group.tasks.filter(i=>i.task.title===task.title).length===1)prior=match[0];
    }
    const id=prior?.id||remote.id;
    ensure(!used.has(id)&&(!old.some(t=>t.id===id)||prior),'任务与原表记录不一致，请核对',409);
    used.add(id);
    const next={id,...task},rating=record.ratings[id]||{};
    if(prior?.pending){
      const pending=structuredClone(prior.pending);
      let conflict=false;
      for(const k of axes){
        if(!Object.hasOwn(pending.base,k)){rating[k]=remote[k];continue;}
        if(rating[k]===remote[k])delete pending.base[k];
        else if(pending.base[k]!==remote[k])conflict=true;
      }
      if(Object.keys(pending.base).length)next.pending={...pending,conflict};
    }else{
      for(const k of axes){
        // Imported drafts have no write intent. Keep them local until an
        // explicit review, and never replay historical ratings on startup.
        if(remote[k]!==null||prior?.remote?.[k]!=null||rating[k]==null)rating[k]=remote[k];
      }
    }
    record.ratings[id]=rating;
    if(linked.length||children[id]?.some(c=>c.fromSheet)){
      const manual=(children[id]||[]).filter(c=>!c.fromSheet&&!linked.some(l=>l.id===c.id));
      children[id]=[...manual,...linked.map(c=>({...c,fromSheet:true}))];
    }
    tasks.push(next);
  }
  for(const t of old){
    if(used.has(t.id))continue;
    const r=record.ratings[t.id];
    if(t.pending||(!t.remote&&(r?.time!=null||r?.quality!=null||r?.note))){
      tasks.push({...t,problem:'当前未纳入飞书计分范围，原评分已保留，暂停写回'});
    }else if(t.remote||!t.sourceUrl){
      excluded.push({title:t.title,url:t.sourceUrl,reason:'飞书已移出本月计分范围，历史版本已保留',fromSheet:true});
    }
  }
  for(const item of group?.excluded||[])excluded.push({...item,fromSheet:true});
  const order=new Map(old.map((t,i)=>[t.id,i]));
  record.tasks=tasks.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
  record.excluded=excluded.filter(e=>!used.has(e.url?.split('record=').at(-1)));
  return record;
}
export function queueRating(task,previous,raw,actor){
  const rating=reviewRating(raw);
  ensure(task.remote&&!task.problem,'该项尚未关联有效飞书记录，不能写回',409);
  ensure(!task.pending?.conflict,'该项两端评分有冲突，请先选择保留哪一边',409);
  if(same(pair(previous),pair(rating)))return rating;
  const base={};
  for(const k of axes){
    ensure(rating[k]!=null||task.remote[k]==null,'已写入的分数如需清空，请在飞书原表操作',409);
    if(rating[k]!==task.remote[k])base[k]=task.remote[k];
  }
  if(Object.keys(base).length)task.pending={base,actor,conflict:false};
  else delete task.pending;
  return rating;
}
export function resolveRating(record,body,actor){
  const task=record.tasks.find(t=>t.id===body.taskId);
  ensure(task?.pending&&!task.problem&&['sheet','local'].includes(body.keep),'当前没有可处理的差异',409);
  const rating=record.ratings[task.id];
  if(body.keep==='sheet'){
    Object.assign(rating,pair(task.remote));
    delete task.pending;
  }else{
    ensure(task.pending.conflict,'当前没有评分冲突',409);
    delete task.pending;
    queueRating(task,task.remote,rating,actor);
  }
}
export function writeIntent(record,task,source){
  if(!task.pending||task.problem||task.pending.conflict)return;
  const r=record.ratings[task.id];
  if(r?.time==null||r.quality==null)return;
  reviewRating(r);
  const fields={};
  for(const [k,column] of [['time','managerTime'],['quality','managerQuality']]){
    if(!Object.hasOwn(task.pending.base,k))continue;
    ensure(task.pending.base[k]===task.remote[k],'飞书评分发生变化，请核对',409);
    fields[source.fields[column]]=r[k];
  }
  if(Object.keys(fields).length)return {id:task.remote.id,actor:task.pending.actor,fields};
}
