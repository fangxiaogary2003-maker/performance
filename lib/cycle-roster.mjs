import {ensure} from './errors.mjs';
import {ineligibleReason,rosterExclusion} from './assessment-eligibility.mjs';
import {newAssessment} from './form-engine.mjs';
import {canEditRelations} from './person-relations.mjs';
import {employmentType,staffCategory,canSetEmploymentType} from './employment-type.mjs';
// Per-cycle roster: admins and the responsible HRBP decide who takes part in one assessment period.
// Removing someone keeps their assessment and tasks verbatim in s.rosterExclusions (never sent to browsers);
// putting them back restores that record unchanged, so no filled content or scores are lost.
const isAdmin=u=>u.roles?.includes('admin');
const STATUS_LABEL={active:'进行中',published:'已发布',archived:'已归档'};
function responsibleHrbp(s,u,cycleId,personId){
 const person=s.people.find(p=>p.id===personId),current=s.assessments.find(a=>a.cycleId===cycleId&&a.employeeId===personId),stored=rosterExclusion(s,cycleId,personId)?.assessment;
 return person?.hrbpId===u.id||current?.hrbpId===u.id||stored?.hrbpId===u.id;
}
export function canManageRoster(s,u,cycleId,personId){
 if(s.pilotWorkspace)return false;
 if(isAdmin(u))return true;
 return personId!==u.id&&responsibleHrbp(s,u,cycleId,personId);
}
// Whether the roster page is offered at all: admins, and HRBPs who currently look after someone.
export function rosterMaintainer(s,u){
 if(s.pilotWorkspace)return false;
 return isAdmin(u)||s.people.some(p=>p.id!==u.id&&p.hrbpId===u.id)||s.assessments.some(a=>a.employeeId!==u.id&&a.hrbpId===u.id)||(s.rosterExclusions||[]).some(r=>r.personId!==u.id&&r.assessment?.hrbpId===u.id);
}
function enroll(s,p,cycle){
 const peer=s.assessments.find(a=>a.cycleId===cycle.id);
 const a=newAssessment(p,cycle.id,{assessmentScope:s.assessmentScope,qualitySelfReviewVersion:s.qualitySelfReviewEnabled===true?1:0,collaborationMode:peer?.collaborationMode||'monthly'});
 s.assessments.push(a);return a;
}
export function setRosterParticipation(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不调整考核名单',403);
 const cycle=s.cycles.find(c=>c.id===b.cycleId);ensure(cycle,'考核周期不存在',404);
 const person=s.people.find(p=>p.id===b.personId);ensure(person,'人员不存在',404);
 ensure(typeof b.include==='boolean','请选择是否参加本期考核');
 ensure(canManageRoster(s,u,cycle.id,person.id),person.id===u.id?'不能调整本人的考核名单':'仅管理员或该员工的HRBP可以维护本期名单',403);
 const reason=typeof b.reason==='string'?b.reason.trim():'';ensure(reason.length<=500,'原因最多500字');
 const existing=s.assessments.find(a=>a.cycleId===cycle.id&&a.employeeId===person.id),record=rosterExclusion(s,cycle.id,person.id);
 if(!b.include){
  ensure(reason,'请填写本期不考核的原因');
  ensure(!record,'该员工已移出本期名单，请刷新后核对',409);
  if(existing)ensure(existing.status==='active','本期结果已'+STATUS_LABEL[existing.status]+'，不能移出名单',409);
  const tasks=existing?s.tasks.filter(t=>t.assessmentId===existing.id):[];
  (s.rosterExclusions||=[]).push({id:crypto.randomUUID(),cycleId:cycle.id,personId:person.id,reason,at,actorId:u.id,actorName:u.name,assessment:existing?structuredClone(existing):null,tasks:structuredClone(tasks)});
  if(existing){s.assessments=s.assessments.filter(a=>a.id!==existing.id);s.tasks=s.tasks.filter(t=>t.assessmentId!==existing.id);}
  return existing?.id||cycle.id;
 }
 ensure(person.active,'账号已停用，请先在人员管理中恢复账号后再纳入本期考核',409);
 ensure(!existing,'该员工已在本期名单中，请刷新后核对',409);
 if(record?.assessment){
  s.rosterExclusions=s.rosterExclusions.filter(r=>r!==record);
  s.assessments.push(record.assessment);s.tasks.push(...(record.tasks||[]));
  return record.assessment.id;
 }
 const issue=ineligibleReason(s,person);ensure(!issue,'暂不能纳入本期考核：'+issue+'。请先在人员管理中补齐',409);
 if(record)s.rosterExclusions=s.rosterExclusions.filter(r=>r!==record);
 return enroll(s,person,cycle).id;
}
export function rosterMutate(s,u,action,b,at){
 if(action!=='setRosterParticipation')return null;
 return {target:setRosterParticipation(s,u,b,at)};
}
// Pickers for the relation editor: active people as managers, active HRBPs as HRBPs.
export function relationCandidates(s,u){
 if(!rosterMaintainer(s,u))return null;
 const brief=p=>({id:p.id,name:p.name,dept:p.dept});
 return {managers:s.people.filter(p=>p.active).map(brief),hrbps:s.people.filter(p=>p.active&&p.roles.includes('hrbp')).map(brief)};
}
// Roster rows for the people this user may maintain; stored records stay on the server.
export function rosterView(s,u){
 if(!rosterMaintainer(s,u))return null;
 const ids=new Set();
 for(const p of s.people)if(isAdmin(u)?p.active:(p.id!==u.id&&p.hrbpId===u.id))ids.add(p.id);
 for(const a of s.assessments)if(isAdmin(u)||(a.employeeId!==u.id&&a.hrbpId===u.id))ids.add(a.employeeId);
 for(const r of s.rosterExclusions||[])if(isAdmin(u)||(r.personId!==u.id&&(r.assessment?.hrbpId===u.id||s.people.find(p=>p.id===r.personId)?.hrbpId===u.id)))ids.add(r.personId);
 const entries=[];
 for(const c of s.cycles)for(const personId of ids){
  const p=s.people.find(x=>x.id===personId),a=s.assessments.find(x=>x.cycleId===c.id&&x.employeeId===personId),r=rosterExclusion(s,c.id,personId);
  if(!p&&!a&&!r)continue;
  const base={cycleId:c.id,personId,name:p?.name||a?.employeeName||r?.assessment?.employeeName||personId,dept:p?.dept||a?.department||r?.assessment?.department||'',departmentPath:p?.departmentPath||a?.departmentPath||p?.dept||a?.department||'',active:p?.active!==false,managerId:p?.managerId||null,hrbpId:p?.hrbpId||null,managerName:s.people.find(x=>x.id===p?.managerId)?.name||null,hrbpName:s.people.find(x=>x.id===p?.hrbpId)?.name||null,employmentType:employmentType(p),staffCategory:staffCategory(p),canSetEmploymentType:canSetEmploymentType(s,u,p),managerSource:p?.managerAssignmentSource==='manual'?'manual':'feishu',hrbpSource:p?.hrbpAssignmentSource==='department_rule'?'rule':'manual',canManage:canManageRoster(s,u,c.id,personId),canEditRelations:canEditRelations(s,u,p)};
  if(a)entries.push({...base,state:'included',assessmentId:a.id,assessmentStatus:a.status});
  else if(r)entries.push({...base,state:'excluded',reason:r.reason,at:r.at,actorName:r.actorName,keptRecord:!!r.assessment});
  else if(p?.active)entries.push({...base,state:'absent',issue:ineligibleReason(s,p)});
 }
 return entries;
}
