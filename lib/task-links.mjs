import {isHrbpOf} from './hrbp-of.mjs';
import {ensure} from './errors.mjs';
import {parseBaseLink,taskTablePreview,scoreRows,scaleUnclear,SCORE_SCALES} from './task-score-table.mjs';
import {parseWorkSheetTable,matchWorkSheets,workSheetForms,keepFilled,dropClearedScores,normalizeSheet,extraHeaders,extraValue} from './work-sheet.mjs';
// 飞书多维表格联动：HRBP核对导入后保存链接，之后由系统定时读取，表格有变化就更新考核单。
// 按单个员工联动：formIds 是用这个链接导入过的考核单，表格里的其他人不会带入。同一张表给多人使用时共用一条联动，只读取一次。
// 在系统里改过、上级已评分、已发布的不再覆盖。
const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
const isAdmin=u=>!!u?.roles?.includes('admin');
const linkKey=link=>{const x=parseBaseLink(link);return [x.token,x.tableId,x.viewId||''].join('/');};
export const taskLinksOf=s=>s.taskLinks||[];
const liveForms=(s,l)=>s.assessments.filter(a=>l.formIds.includes(a.id)&&a.status==='active'&&isHrbpOf({id:l.ownerId},a));
export const activeTaskLinks=s=>s.pilotWorkspace?[]:taskLinksOf(s).filter(l=>s.people.some(p=>p.id===l.ownerId&&p.active)&&liveForms(s,l).length>0);
const tagged=(a,id)=>a.workSheet?.linkId===id||a.hrbpOkrEvaluation?.linkId===id;
// 导入时调用：keepLink 新建或更新联动；linkId 为定时同步写入。返回写入的考核单都记上来源。
export function noteTaskLink(s,u,action,b,at){
 if(b?.from!=='bitable'||(!b.keepLink&&!b.linkId))return null;
 let l;
 if(b.linkId){l=taskLinksOf(s).find(l=>l.id===b.linkId);ensure(l&&l.ownerId===u.id,'联动记录不存在',404);}
 else{
  ensure(!s.pilotWorkspace,'独立测试中不保存联动',403);const key=linkKey(b.link),mode=action==='importWorkSheets'?'sheet':'score';
  ensure(mode==='sheet'||SCORE_SCALES.some(([v])=>v===String(b.scale||'100')),'计分方式无效');
  l=taskLinksOf(s).find(l=>l.cycleId===b.cycleId&&l.ownerId===u.id&&linkKey(l.link)===key);
  if(!l){l={id:crypto.randomUUID(),cycleId:b.cycleId,ownerId:u.id,formIds:[],at};(s.taskLinks||=[]).push(l);}
  Object.assign(l,{link:String(b.link).trim().slice(0,1000),mode,...(mode==='score'?{scale:String(b.scale||'100')}:{}),updatedAt:at,formIds:[...new Set([...l.formIds,...b.items.map(i=>i.id)])]});delete l.error;
 }
 for(const {id} of b.items){const a=s.assessments.find(a=>a.id===id);if(action==='importWorkSheets')a.workSheet.linkId=l.id;else{a.hrbpOkrEvaluation.linkId=l.id;a.hrbpOkrEvaluation.from='bitable';}}
 return l;
}
export function removeTaskLink(s,u,b){
 const l=taskLinksOf(s).find(l=>l.id===b.id);ensure(l,'联动已停止',404);ensure(l.ownerId===u.id||isAdmin(u),'仅设置人或管理员可以停止联动',403);
 ensure(!b.formId||l.formIds.includes(b.formId),'联动已停止',404);const gone=b.formId?[b.formId]:l.formIds;
 // 停止后，已同步的内容改由系统维护，上级可以继续修改。
 for(const a of s.assessments)if(gone.includes(a.id)&&a.status==='active')for(const x of [a.workSheet,a.hrbpOkrEvaluation])if(x?.linkId===l.id)delete x.linkId;
 l.formIds=l.formIds.filter(id=>!gone.includes(id));if(!l.formIds.length)s.taskLinks=taskLinksOf(s).filter(x=>x!==l);return {target:l.cycleId};
}
// 计算表格当前内容需要更新哪些考核单，不写入。
export function taskLinkChanges(s,l,snapshot){
 const u=s.people.find(p=>p.id===l.ownerId),found=taskTablePreview(s,u,l.cycleId,snapshot),form=id=>s.assessments.find(a=>a.id===id);
 ensure(found.hasMonth,'表格里没有“考核月份”列，已暂停自动更新');ensure(found.mode===l.mode,'表格的列已改变，请重新读取并导入一次');
 const items=[],problems=[];let kept=0;
 if(l.mode==='score'){
  ensure(l.scale!=='100'||!scaleUnclear(found.rows),'表里的分数都不超过10，请重新导入一次并选择计分方式');
  for(const r of scoreRows(found.rows,l.scale)){
   const a=form(r.id);if(r.skip||!a||a.status!=='active'||!l.formIds.includes(a.id))continue;
   if(a.workSheet||(a.directScore&&!a.hrbpOkrEvaluation)||(a.hrbpOkrEvaluation&&a.hrbpOkrEvaluation.linkId!==l.id)){kept++;continue;}
   if(r.problem){problems.push(r.name+'：'+r.problem);continue;}
   const e=a.hrbpOkrEvaluation;if(!e||e.score!==r.score||e.comment!==r.comment.trim())items.push({id:a.id,score:r.score,comment:r.comment});
  }
  return {action:'importHrbpOkr',items,problems,kept};
 }
 for(const g of matchWorkSheets(parseWorkSheetTable(found.table,{plan:true}),workSheetForms(s,u,l.cycleId).filter(f=>l.formIds.includes(f.id)))){
  const a=g.form&&form(g.form.id);
  if(a&&((a.workSheet&&a.workSheet.linkId!==l.id)||(!a.workSheet&&(a.hrbpOkrEvaluation||a.directScore))||a.workSheet?.scoredKind==='manager')){kept++;continue;}
  if(g.problems.length){if(a)problems.push(g.name+'：'+g.problems[0]);continue;}
  let rows=keepFilled(a.workSheet?.rows,g.rows,{ownFirst:!!a.workSheet?.filledAt});
  // 与保存后的内容比较：保存时会去掉的内容不算变化，避免每次同步都重新写入。
  try{rows=dropClearedScores(a,normalizeSheet(rows,{withManager:true,plan:true}));}catch(e){problems.push(g.name+'：'+e.message);continue;}
  const view=(list,names=extraHeaders(list))=>(list||[]).map(r=>[names,...names.map(k=>extraValue(r,k)),...['type','title','weight','goal','standard','due','criteria','result','finishedAt','selfTimeliness','selfQuality','selfScore','selfNote','managerTimeliness','managerQuality','managerScore','managerComment','source'].map(k=>r[k]??'')]);
  if(!same(view(a.workSheet?.rows),view(rows)))items.push({id:a.id,version:g.form.version,rows});
 }
 return {action:'importWorkSheets',items,problems,kept};
}
// 应用一次同步。只有内容或异常提示有变化时才算有改动，避免无谓地更新数据版本、让正在填写的人反复刷新。
export function applyTaskLink(s,id,read,mutate,at=new Date().toISOString()){
 const l=taskLinksOf(s).find(l=>l.id===id);if(!l)return {changed:false,updated:0,problems:[],error:'联动已停止'};
 const before=JSON.stringify([l.error||'',l.problems||[]]);let updated=0,problems=[],kept=0,error='';
 try{
  if(read.error)throw read.error;const next=taskLinkChanges(s,l,read.snapshot);problems=next.problems.slice(0,20);kept=next.kept;
  if(next.items.length){mutate(s,s.people.find(p=>p.id===l.ownerId),next.action,{cycleId:l.cycleId,from:'bitable',link:l.link,linkId:l.id,auto:true,items:next.items});updated=next.items.length;}
 }catch(e){error=e.status?e.message:'暂时无法读取多维表格，稍后自动重试';}
 const live=taskLinksOf(s).find(l=>l.id===id);if(error)live.error=error;else delete live.error;if(problems.length)live.problems=problems;else delete live.problems;if(updated)live.updatedAt=at;
 return {changed:updated>0||JSON.stringify([live.error||'',live.problems||[]])!==before,updated,kept,problems,error};
}
export const taskLinksView=(s,u)=>taskLinksOf(s).filter(l=>l.ownerId===u.id||isAdmin(u)).map(l=>({id:l.id,cycleId:l.cycleId,link:l.link,mode:l.mode,formIds:l.formIds,updatedAt:l.updatedAt,error:l.error,problems:l.problems,mine:l.ownerId===u.id,ownerName:s.people.find(p=>p.id===l.ownerId)?.name||'',count:s.assessments.filter(a=>tagged(a,l.id)).length}));
