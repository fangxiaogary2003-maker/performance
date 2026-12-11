import {ensure} from './errors.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {rosterExcluded} from './assessment-eligibility.mjs';

const numeric=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
const clone=v=>structuredClone(v);
const version=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
const department=(value,config)=>config.departmentId&&value.departmentId?value.departmentId===config.departmentId:!!config.departmentPath&&(value.departmentPath||value.dept||value.department)===config.departmentPath;
// Older monthly forms froze only the leaf name. Use the person's verified current
// department only while that frozen name still agrees; never override a stored ID/path.
const frozenDepartment=(a,p,config)=>a.departmentId||a.departmentPath||a.hrbpAssignmentSnapshot?.departmentPath?department({...a,departmentPath:a.departmentPath||a.hrbpAssignmentSnapshot?.departmentPath},config):department(p,config)&&a.department===p.dept&&a.department===config.departmentPath?.split(' > ').at(-1);
const history=(a,reason,at,actor)=>{if(a.externalOkr)(a.externalOkrHistory||=[]).push({...clone(a.externalOkr),changeReason:reason,changedAt:at,...(actor?{changedBy:actor.id}: {})});};
const audit=(s,a,action,at,actor,details)=>{(s.audit||=[]).push({id:crypto.randomUUID(),at,actorId:actor?.id||'system',actorName:actor?.name||'系统',action,target:a.id,targets:[a.id],details});};
export function effectiveOkr(a){
 const e=a.externalOkr;
 if(e){const valid=['pending','confirmed'].includes(e.state)&&numeric(e.score)&&!(e.problems||[]).length;return {score:valid?e.score:null,confirmed:valid&&e.state==='confirmed',external:true,...(!valid?{problem:(e.problems||[]).join('；')||'多维表格评分尚未完整'}:{})};}
 const e2=a.hrbpOkrEvaluation,valid=e2?.actorId===a.hrbpId&&numeric(e2.score);return {score:valid?e2.score:null,confirmed:!!valid,external:false};
}
export function externalOkrBlocker(a){const value=effectiveOkr(a);return !value.external?value.score===null?'OKR缺HRBP直接评分':null:value.score===null?'OKR待来源评分或核对：'+value.problem:!value.confirmed?'OKR待管理员确认多维表格分数':null;}
function applicable(s,a,config){const p=s.people.find(p=>p.id===a.employeeId);return config.enabled!==false&&!s.pilotWorkspace&&a.status==='active'&&a.assessmentScope==='hrbp_okr'&&a.collaborationMode==='monthly'&&moduleEnabled(a,'okr')&&p?.active&&!p.assessmentPaused&&!rosterExcluded(s,a.cycleId,p.id)&&department(p,config)&&frozenDepartment(a,p,config);}
export function applyExternalOkrSnapshot(s,snapshot,config,at=snapshot.fetchedAt||new Date().toISOString()){
 ensure(snapshot.sourceId===config.sourceId,'OKR来源不匹配',409);ensure(Array.isArray(snapshot.entries),'OKR来源数据不完整',502);
 const entries=new Map();for(const e of snapshot.entries){ensure(e.openId&&/^\d{4}-(0[1-9]|1[0-2])$/.test(e.month)&&typeof e.fingerprint==='string'&&e.fingerprint,'OKR人员或月份标识无效',502);const k=e.openId+'|'+e.month;ensure(!entries.has(k),'OKR来源人员月份重复',502);entries.set(k,e);}
 let updated=0,incomplete=0,skipped=0;const sourceId=config.sourceId;
 for(const a of s.assessments){
  if(!applicable(s,a,config)||a.externalOkr?.state==='confirmed'){skipped++;continue;}
  const p=s.people.find(p=>p.id===a.employeeId),month=s.cycles.find(c=>c.id===a.cycleId)?.month,openId=p.feishuOpenId;
  const entry=openId?entries.get(openId+'|'+month):null;
  if(!entry&&!a.externalOkr)continue;
  ensure(!a.externalOkr||a.externalOkr.sourceId===sourceId,'该考核单已绑定其他OKR来源',409);
  // An application-specific identity must resolve to exactly one active employee.
  const unique=openId&&s.people.filter(x=>x.active&&x.feishuOpenId===openId).length===1;
  const problems=entry?[...(entry.problems||[])]:['来源视图中未找到该员工本月数据，请核对月份或视图范围'];if(!unique)problems.push('飞书人员身份缺失或重复，请管理员核对');
  if(entry&&entry.score!==null&&!numeric(entry.score))problems.push('来源分数不在0—100分范围内');
  const valid=entry&&numeric(entry.score)&&!problems.length;
  const next={sourceId,sourceName:config.sourceName,sourceUrl:config.sourceUrl,departmentId:config.departmentId||null,departmentPath:config.departmentPath||null,openId,month,score:valid?entry.score:null,state:valid?'pending':'incomplete',sourceFingerprint:entry?.fingerprint||'missing:'+month,fingerprint:version(),recordIds:[...(entry?.recordIds||[])],recordCount:entry?.recordCount||0,ratedCount:entry?.ratedCount||0,problems,syncedAt:at,checkedAt:at};
  const old=a.externalOkr,comparable=x=>JSON.stringify([x?.sourceFingerprint||x?.fingerprint,x?.state,x?.score,x?.problems]);
  if(comparable(old)===comparable(next))continue;
  history(a,'多维表格自动同步',at);a.externalOkr=next;updated++;if(!valid)incomplete++;
  audit(s,a,'syncExternalOkr',at,null,{sourceId,month,score:next.score,state:next.state,recordCount:next.recordCount});
 }
 return {changed:updated>0,updated,incomplete,skipped};
}
function guard(s,u,a){ensure(u?.active!==false&&u?.roles?.includes('admin'),'仅系统管理员可确认或解锁OKR',403);ensure(a&&s.assessments.includes(a),'考核单不存在',404);ensure(!s.pilotWorkspace&&a.status==='active','仅正式工作区未发布考核可操作',409);const p=s.people.find(p=>p.id===a.employeeId);ensure(p?.active&&!p.assessmentPaused&&!rosterExcluded(s,a.cycleId,p.id),'员工本月考核已暂停或移出名单',409);ensure(moduleEnabled(a,'okr')&&a.assessmentScope==='hrbp_okr'&&a.collaborationMode==='monthly','本月OKR考评已关闭',409);ensure(a.externalOkr,'本单未接入多维表格',409);const e=a.externalOkr;ensure(department(p,e)&&frozenDepartment(a,p,e)&&p.feishuOpenId===e.openId&&s.people.filter(x=>x.active&&x.feishuOpenId===e.openId).length===1&&s.cycles.find(c=>c.id===a.cycleId)?.month===e.month,'员工部门、身份或考核月份已变更，请管理员重新核对接入范围',409);}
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
