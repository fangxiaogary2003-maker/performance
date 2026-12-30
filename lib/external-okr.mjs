import {round2} from './rounding.mjs';
import {ensure} from './errors.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {rosterExcluded} from './assessment-eligibility.mjs';
import {workSheetScore,sheetFilled} from './work-sheet.mjs';
import {isHrbpOf} from './hrbp-of.mjs';

// 候选打分 totals are entered by that board's rater, not by the form's HRBP.
export const CANDIDATE_OKR='candidate_review';
export const okrSourceLabel=a=>a?.hrbpOkrEvaluation?.source===CANDIDATE_OKR?'候选打分OKR':'HRBP直接录入OKR';
const numeric=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
const clone=v=>structuredClone(v);
const version=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
const department=(value,config)=>config.departmentId&&value.departmentId?value.departmentId===config.departmentId:!!config.departmentPath&&(value.departmentPath||value.dept||value.department)===config.departmentPath;
// Older monthly forms froze only the leaf name. Use the person's verified current
// department only while that frozen name still agrees; never override a stored ID/path.
const frozenDepartment=(a,p,config)=>a.departmentId||a.departmentPath||a.hrbpAssignmentSnapshot?.departmentPath?department({...a,departmentPath:a.departmentPath||a.hrbpAssignmentSnapshot?.departmentPath},config):department(p,config)&&a.department===p.dept&&a.department===config.departmentPath?.split(' > ').at(-1);
const scopeText=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&value.trim()===value&&!/[\u0000-\u001f\u007f]/u.test(value);
// Explicit multi-department sources must name exact scopes. Existing single-
// department configurations retain their original matching behavior.
export function externalOkrScopes(config){
 if(!config||!Object.hasOwn(config,'scopes'))return [config||{}];
 ensure(Array.isArray(config.scopes)&&config.scopes.length>0&&config.scopes.length<=100,'OKR来源部门范围必须是非空数组，最多100项',500);
 const ids=new Set(),paths=new Set();
 return config.scopes.map(scope=>{
  ensure(scope&&typeof scope==='object'&&!Array.isArray(scope),'OKR来源部门范围格式无效',500);
  const hasId=Object.hasOwn(scope,'departmentId'),hasPath=Object.hasOwn(scope,'departmentPath');
  ensure(hasId||hasPath,'OKR来源部门范围缺少部门标识或完整路径',500);
  ensure(!hasId||scopeText(scope.departmentId,200),'OKR来源部门标识格式无效',500);
  ensure(!hasPath||scopeText(scope.departmentPath,1000),'OKR来源部门路径格式无效',500);
  ensure(!hasId||!ids.has(scope.departmentId),'OKR来源部门标识重复',500);
  ensure(!hasPath||!paths.has(scope.departmentPath),'OKR来源部门路径重复',500);
  if(hasId)ids.add(scope.departmentId);if(hasPath)paths.add(scope.departmentPath);
  return {...(hasId?{departmentId:scope.departmentId}:{}),...(hasPath?{departmentPath:scope.departmentPath}:{})};
 });
}
// Server-maintained, month-independent links never replace the HRBP or the original department snapshot.
function recurringLink(s,a,p,sourceId){
 const links=s?.externalOkrLinks?.filter(x=>x.employeeId===a.employeeId)||[];
 if(links.length!==1)return null;
 const link=links[0];
 return link.sourceId===sourceId&&link.openId&&link.openId===p?.feishuOpenId&&p.id===a.employeeId&&
  link.departmentId&&link.departmentId===p.departmentId&&link.departmentPath===p.departmentPath&&
  s.people.filter(q=>q.active&&q.feishuOpenId===link.openId).length===1?link:null;
}
function verifiedPreviousGroup(a,p,scope,link){
 const previous=link?.previousGroup,frozen=a.hrbpAssignmentSnapshot;
 // A reviewed split only covers the exact old parent and current child, for this one employee.
 return !!previous?.id&&!!previous.path&&!!frozen&&!a.departmentId&&!a.departmentPath&&
  link.departmentPath===scope.departmentPath&&link.departmentId===scope.departmentId&&
  frozen.departmentId===previous.id&&frozen.departmentPath===previous.path&&
  p.departmentPathIds?.includes(previous.id)&&link.departmentPath.split(' > ').slice(0,-1).join(' > ')===previous.path;
}
export function matchExternalOkrScope(a,p,config,s){
 const scopes=externalOkrScopes(config);
 if(!a||!p)return null;
 const link=recurringLink(s,a,p,config.sourceId);
 if(!link&&s?.externalOkrLinks?.some(x=>x.employeeId===a.employeeId))return null;
 const matches=scopes.filter(scope=>department(p,scope)&&(frozenDepartment(a,p,scope)||verifiedPreviousGroup(a,p,scope,link)));
 ensure(matches.length<=1,'员工及本月考核同时匹配多个OKR来源部门范围，请核对配置',409);
 return matches[0]||null;
}
const history=(a,reason,at,actor)=>{if(a.externalOkr)(a.externalOkrHistory||=[]).push({...clone(a.externalOkr),changeReason:reason,changedAt:at,...(actor?{changedBy:actor.id}: {})});};
const audit=(s,a,action,at,actor,details)=>{(s.audit||=[]).push({id:crypto.randomUUID(),at,actorId:actor?.id||'system',actorName:actor?.name||'系统',action,target:a.id,targets:[a.id],details});};
export function effectiveOkr(a){
 const e=a.externalOkr;
 if(e){const valid=['pending','confirmed'].includes(e.state)&&numeric(e.score)&&!(e.problems||[]).length;return {score:valid?e.score:null,confirmed:valid&&e.state==='confirmed',external:true,...(!valid?{problem:(e.problems||[]).join('；')||'多维表格评分尚未完整'}:{})};}
 if(a.workSheet){const v=workSheetScore(a.workSheet);return {score:v===null?null:round2(v*10),...(v===null?{}:{exact:v*10}),confirmed:v!==null,external:false,sheet:true,filled:sheetFilled(a.workSheet)};}
 const e2=a.hrbpOkrEvaluation,valid=!!e2&&(isHrbpOf({id:e2.actorId},a)||e2.source===CANDIDATE_OKR)&&numeric(e2.score);return {score:valid?e2.score:null,confirmed:!!valid,external:false};
}
export function externalOkrBlocker(a){const value=effectiveOkr(a);return !value.external?value.score===null?value.sheet?(value.filled?'工作任务考核表缺上级评分':'工作任务考核表待员工填写完成情况和自评'):'OKR缺HRBP直接评分':null:value.score===null?'OKR待来源评分或核对：'+value.problem:!value.confirmed?'OKR待管理员确认多维表格分数':null;}
function applicable(s,a,config){const p=s.people.find(p=>p.id===a.employeeId);return config.enabled!==false&&!s.pilotWorkspace&&a.status==='active'&&a.assessmentScope==='hrbp_okr'&&a.collaborationMode==='monthly'&&moduleEnabled(a,'okr')&&p?.active&&!p.assessmentPaused&&!rosterExcluded(s,a.cycleId,p.id)&&matchExternalOkrScope(a,p,config,s);}
export function applyExternalOkrSnapshot(s,snapshot,config,at=snapshot.fetchedAt||new Date().toISOString()){
 ensure(snapshot.sourceId===config.sourceId,'OKR来源不匹配',409);ensure(Array.isArray(snapshot.entries),'OKR来源数据不完整',502);
 externalOkrScopes(config);
 const entries=new Map();for(const e of snapshot.entries){ensure(e.openId&&/^\d{4}-(0[1-9]|1[0-2])$/.test(e.month)&&typeof e.fingerprint==='string'&&e.fingerprint,'OKR人员或月份标识无效',502);const k=e.openId+'|'+e.month;ensure(!entries.has(k),'OKR来源人员月份重复',502);entries.set(k,e);}
 let updated=0,incomplete=0,skipped=0;const sourceId=config.sourceId;
 const matchingScopes=new Map(s.assessments.map(a=>{
  // 转正考核考整个试用期，不取某一个月的多维表格分数。
  if(a.kind==='regular'||s.cycles.find(c=>c.id===a.cycleId)?.regular)return [a,null];
  const pin=s.externalOkrLinks?.find(x=>x.employeeId===a.employeeId&&x.sourceId===sourceId);
  if(snapshot.dashboardUrl&&!pin?.dashboard)return [a,null];
  if(pin?.fromMonth&&!(s.cycles.find(c=>c.id===a.cycleId)?.month>=pin.fromMonth))return [a,null];
  if(!a.externalOkr&&s.externalOkrLinks?.some(x=>x.employeeId===a.employeeId)&&
     (a.hrbpOkrEvaluation||a.directScore||a.formPlan?.way||a.formConfirm))return [a,null];
  // A fast lead refresh cannot replace the regular department-wide job or
  // claim a pre-existing manual score when adding a new lead source.
  if(config.reviewOwner){
   const p=s.people.find(p=>p.id===a.employeeId),month=s.cycles.find(c=>c.id===a.cycleId)?.month;
   if(p?.feishuOpenId!==config.reviewOwner||!month||month<config.fromMonth)return [a,null];
  }
  // An imported work-task sheet is the chosen source for this form; a table sync never replaces it.
  if(a.workSheet&&!a.externalOkr)return [a,null];
  if(((config.leadKey&&a.hrbpOkrEvaluation)||a.hrbpOkrEvaluation?.source===CANDIDATE_OKR)&&!a.externalOkr)return [a,null];
  return [a,applicable(s,a,config)];
 }));
 // Detect true competing claims before changing even an in-memory preview.
 for(const a of s.assessments){
  if(!matchingScopes.get(a)||!a.externalOkr||a.externalOkr.sourceId===sourceId||a.externalOkr.state==='confirmed')continue;
  const p=s.people.find(p=>p.id===a.employeeId),month=s.cycles.find(c=>c.id===a.cycleId)?.month;
  ensure(!entries.has(p.feishuOpenId+'|'+month),'该考核单已绑定其他OKR来源',409);
 }
 for(const a of s.assessments){
  const scope=matchingScopes.get(a);
  if(!scope||a.externalOkr?.state==='confirmed'){skipped++;continue;}
  const p=s.people.find(p=>p.id===a.employeeId),month=s.cycles.find(c=>c.id===a.cycleId)?.month,openId=p.feishuOpenId;
  const entry=openId?entries.get(openId+'|'+month):null;
  if(!entry&&!a.externalOkr&&!recurringLink(s,a,p,sourceId))continue;
  if(!entry&&a.externalOkr&&a.externalOkr.sourceId!==sourceId){skipped++;continue;}
  ensure(!a.externalOkr||a.externalOkr.sourceId===sourceId,'该考核单已绑定其他OKR来源',409);
  // An application-specific identity must resolve to exactly one active employee.
  const unique=openId&&s.people.filter(x=>x.active&&x.feishuOpenId===openId).length===1;
  const problems=entry?[...(entry.problems||[])]:['来源视图中未找到该员工本月数据，请核对月份或视图范围'];if(!unique)problems.push('飞书人员身份缺失或重复，请管理员核对');
  if(entry&&entry.score!==null&&!numeric(entry.score))problems.push('来源分数不在0—100分范围内');
  const valid=entry&&numeric(entry.score)&&!problems.length;
  const next={sourceId,sourceName:config.sourceName,sourceUrl:config.sourceUrl,departmentId:scope.departmentId||null,departmentPath:scope.departmentPath||null,openId,month,score:valid?entry.score:null,state:valid?'pending':'incomplete',sourceFingerprint:entry?.fingerprint||'missing:'+month,fingerprint:version(),recordIds:[...(entry?.recordIds||[])],recordCount:entry?.recordCount||0,ratedCount:entry?.ratedCount||0,problems,syncedAt:at,checkedAt:at};
  const old=a.externalOkr;
  if(snapshot.dashboardUrl){
   next.sourceUrl=snapshot.dashboardUrl;
   next.sourceName=config.sourceName.replace(/ OKR 多维表格$/,'')+' · 绩效总分看板';
   next.dashboardOrigin=entry?.origin||'waiting';
   if(recurringLink(s,a,p,sourceId)?.monthlyDashboard)next.sourceName=next.sourceName.replace('负责人 ·',' ·');
   if(!entry&&unique)next.problems=[snapshot.missingReason||'已关联，等待飞书提供本月数据'];
   // Keep the previous number visible for reconciliation, but never confirm a conflicting total.
   if(!valid&&numeric(old?.score)&&old.openId===openId&&old.month===month){
    next.score=old.score;
    next.problems.push('保留上次未确认的 '+old.score+' 分，核对前不参与计算');
   }
  }
  const comparable=x=>JSON.stringify([x?.dashboardOrigin,x?.sourceUrl,x?.sourceFingerprint||x?.fingerprint,x?.state,x?.score,x?.problems,x?.departmentId||null,x?.departmentPath||null]);
  if(comparable(old)===comparable(next))continue;
  history(a,'多维表格自动同步',at);a.externalOkr=next;updated++;if(!valid)incomplete++;
  audit(s,a,'syncExternalOkr',at,null,{sourceId,month,score:next.score,state:next.state,recordCount:next.recordCount});
 }
 return {changed:updated>0,updated,incomplete,skipped};
}
function guard(s,u,a){ensure(u?.active!==false&&u?.roles?.includes('admin'),'仅系统管理员可确认或解锁OKR',403);ensure(a&&s.assessments.includes(a),'考核单不存在',404);ensure(!s.pilotWorkspace&&a.status==='active','仅正式工作区未发布考核可操作',409);const p=s.people.find(p=>p.id===a.employeeId);ensure(p?.active&&!p.assessmentPaused&&!rosterExcluded(s,a.cycleId,p.id),'员工本月考核已暂停或移出名单',409);ensure(moduleEnabled(a,'okr')&&a.assessmentScope==='hrbp_okr'&&a.collaborationMode==='monthly','本月OKR考评已关闭',409);ensure(a.externalOkr,'本单未接入多维表格',409);const e=a.externalOkr;ensure(matchExternalOkrScope(a,p,e,s)&&p.feishuOpenId===e.openId&&s.people.filter(x=>x.active&&x.feishuOpenId===e.openId).length===1&&s.cycles.find(c=>c.id===a.cycleId)?.month===e.month,'员工部门、身份或考核月份已变更，请管理员重新核对接入范围',409);}
export function confirmExternalOkr(s,u,a,b,at=new Date().toISOString()){
 guard(s,u,a);const e=a.externalOkr;ensure(e.state==='pending'&&numeric(e.score)&&!(e.problems||[]).length,'来源评分尚未完整或已确认，请刷新核对',409);ensure(typeof b.fingerprint==='string'&&b.fingerprint===e.fingerprint,'来源分数已更新，请刷新核对后再确认',409);
 history(a,'管理员确认',at,u);a.externalOkr={...e,state:'confirmed',confirmedAt:at,confirmedBy:u.id,confirmedByName:u.name};audit(s,a,'confirmExternalOkr',at,u,{sourceId:e.sourceId,month:e.month,score:e.score});
}
export function reopenExternalOkr(s,u,a,b,at=new Date().toISOString()){
 guard(s,u,a);ensure(a.externalOkr.state==='confirmed','本单尚未确认，无需解锁',409);ensure(typeof b.reason==='string'&&b.reason.trim()&&b.reason.length<=2000,'请填写解锁原因，最多2000字');resetExternalOkr(a,u,b.reason.trim(),at);audit(s,a,'reopenExternalOkr',at,u,{reason:b.reason.trim(),sourceId:a.externalOkr.sourceId});
}
export function resetExternalOkr(a,u,reason,at){if(!a.externalOkr||!moduleEnabled(a,'okr'))return;history(a,reason,at,u);const {confirmedAt,confirmedBy,confirmedByName,...next}=a.externalOkr;a.externalOkr={...next,fingerprint:version(),state:numeric(next.score)&&!next.problems?.length?'pending':'incomplete'};}
export function externalOkrExport(a){const e=a.externalOkr;if(!e)return null;return {score:effectiveOkr(a).score,actor:e.confirmedByName||'管理员待确认',comment:e.sourceName+'；'+(e.state==='confirmed'?'管理员已确认并锁定':'待管理员确认'),at:e.confirmedAt||e.syncedAt,sourceUrl:e.sourceUrl};}

export {frozenDepartment as externalOkrDepartmentMatches};
