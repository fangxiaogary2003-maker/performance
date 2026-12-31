export function applyAssessmentPauses(s){
 for(const p of s.people){const path=p.departmentPathIds?.length?p.departmentPathIds:p.departmentId?[p.departmentId]:[];let rule;
  for(const departmentId of path){rule=(s.assessmentPauseRules||[]).find(r=>r.departmentId===departmentId);if(rule)break;}
  if(rule){p.assessmentPaused=rule.paused===true;p.assessmentPauseSource='department_rule';p.assessmentPauseReason=rule.reason||null;}
  else if(p.assessmentPauseSource==='department_rule'){p.assessmentPaused=false;p.assessmentPauseReason=null;}
 }
}
export function eligibleForAssessment(s,p){
 return ineligibleReason(s,p)===null;
}
// Why a person cannot get an assessment form right now; null when they can.
export function ineligibleReason(s,p){
 if(!p)return '人员不存在';
 if(!p.active)return '账号已停用';
 if(p.assessmentPaused)return p.assessmentPauseReason?'个人考核暂缓：'+p.assessmentPauseReason:'个人考核暂缓';
 if(!p.managerId||p.managerId===p.id)return '缺少直属上级';
 if(!p.hrbpId)return p.hrbpIssue||'缺少HRBP';
 const manager=s.people.find(x=>x.id===p.managerId&&x.active),hrbp=s.people.find(x=>x.id===p.hrbpId&&x.active&&x.roles.includes('hrbp'));
 if(!manager)return '直属上级不存在或已停用';
 if(!hrbp)return '负责HRBP不存在、停用或缺少角色';
 if(hrbp.id===p.id&&!p.hrbpSelf&&p.hrbpSelfReviewAuthorized!==true)return 'HRBP本人兼任规则尚未明确';
 return null;
}
// People removed from one cycle's roster keep their record here and are never auto-enrolled for that cycle again.
export const rosterExclusion=(s,cycleId,personId)=>(s.rosterExclusions||[]).find(r=>r.cycleId===cycleId&&r.personId===personId)||null;
export const rosterExcluded=(s,cycleId,personId)=>!!rosterExclusion(s,cycleId,personId);

// This is about the assessed employee, not their scorers. A disabled scorer must
// still leave the active employee visible so HR can fix that assignment.
export function assessmentWorkflowReason(s,a){
 if(!a)return '考核单不存在';
 const p=s.people?.find(p=>p.id===a.employeeId);
 if(!p)return '考核员工不存在，当前考核已暂停';
 if(p.active!==true)return '员工账号已停用，当前考核已暂停，请刷新当前待办';
 if(p.assessmentPaused)return '员工个人考核暂缓，当前不处理评分';
 if(rosterExcluded(s,a.cycleId,a.employeeId))return '员工已移出本期考核名单';
 return null;
}
export const assessmentWorkflowEnabled=(s,a)=>assessmentWorkflowReason(s,a)===null;
export const currentAssessment=(s,a)=>a?.status==='active'&&assessmentWorkflowEnabled(s,a);
