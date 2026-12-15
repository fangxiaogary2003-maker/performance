import {ensure} from '../lib/errors.mjs';
import {firstReviewMonth,readLeadSheet,sheets} from './review-sheets.mjs';

// One worker per Base. Read through before each write, then read back before
// acknowledging the intent. After a crash the same merge recognizes a prior ACK.
export function reviewSync({reviews,registry,client,clock=()=>Date.now()}){
  const active=new Map(),again=new Set(),cache=new Map(),timers=new Map();
  async function sync(key,force){
    const source=sheets.get(key),target=reviews.target(key);
    if(!source||!target?.months.length)return;
    const {owner,months}=target,scope=JSON.stringify([owner,months]),last=cache.get(key);
    const service=registry.forSource(source.sourceId);
    ensure(service.status().enabled,'本来源尚未开启',409);
    if(!force&&last?.scope===scope&&clock()-last.at<10*60000){
      const meta=await client.readReview('/base/v3/bases/'+source.appToken+'/tables?limit=300');
      const rev=meta.data?.tables?.find(t=>t.id===source.tableId)?.rev;
      if(rev===last.rev){
        reviews.setStatus(key,{checkedAt:new Date(clock()).toISOString()});
        return;
      }
    }
    cache.delete(key);
    reviews.setStatus(key,{busy:true});
    const read=()=>readLeadSheet(source,owner,client.readReview);
    let sheet=await read(),plans=reviews.reconcile(key,owner,sheet);
    const attempted=new Set();
    while(plans.length&&attempted.size<10){
      const plan=plans[0];
      ensure(!attempted.has(plan.id),'飞书读回未确认本次评分',409);
      attempted.add(plan.id);
      await client.patchReview(source,plan,()=>reviews.authorize(key,owner,plan));
      sheet=await read();
      plans=reviews.reconcile(key,owner,sheet);
      const task=sheet.months.get(plan.month)?.tasks.find(t=>t.task.remote.id===plan.id)?.task;
      ensure(task&&!task.problem&&Object.entries(plan.fields).every(([k,v])=>task.remote[k===source.fields.managerTime?'time':'quality']===v),'飞书读回评分不一致',409);
    }
    if(plans.length)again.add(key);
    // Always recompute from the source formulas. No local preview can become a
    // confirmed score, even after a successful write.
    await service.sync({force:true,reviewOwner:owner,fromMonth:firstReviewMonth});
    if(!plans.length)cache.set(key,{scope,rev:sheet.rev,at:clock()});
    reviews.setStatus(key,{checkedAt:new Date(clock()).toISOString()});
    return {writes:attempted.size};
  }
  function run(key,force=false){
    if(active.has(key)){
      if(force)again.add(key);
      return active.get(key);
    }
    const job=sync(key,force).catch(e=>{
      cache.delete(key);
      const code=/^\d+$/.test(e.code)?'（'+e.code+'）':'';
      reviews.setStatus(key,{error:'同步未完成'+code+'，已保留评分，下轮自动重试。请核对原表权限和记录状态。'});
      console.error('Department OKR sync deferred',key,code||e.status||'network');
      return {failed:true};
    }).finally(()=>{
      active.delete(key);
      if(again.delete(key))schedule(key);
    });
    active.set(key,job);
    return job;
  }
  function schedule(key){
    cache.delete(key);
    clearTimeout(timers.get(key));
    timers.set(key,setTimeout(()=>{timers.delete(key);void run(key,true);},1200).unref());
  }
  reviews.onRating(schedule);
  return {run,tick:()=>Promise.all([...sheets.keys()].map(key=>run(key)))};
}
