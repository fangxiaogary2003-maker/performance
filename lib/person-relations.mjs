import {isHrbpOf,hrbpIdsOf,hrbpKey} from './hrbp-of.mjs';
import {clearTalent} from './quarter-review.mjs';
import {ensure} from './errors.mjs';
import {hrbpForPerson,fillSelfHrbp} from './hrbp-routing.mjs';
import {KIND_FROM} from './assess-kind.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {workInputsDisabled} from './assessment-scope.mjs';
import {hrbpQualityEvents} from './quality-review.mjs';
import {addMessageEvent} from './app-events.mjs';
import {clearSheetScores,managerSheetPending} from './work-sheet.mjs';
// Direct manager / HRBP maintenance by admins and the person's current HRBP.
// Manual choices are marked so the Feishu directory sync and submission-time leader lookup leave them alone.
// Unpublished forms move to the new owner; scores and private drafts of the previous owner go to history.
const isAdmin=u=>u.roles?.includes('admin');
export function canEditRelations(s,u,p){
 if(!p||s.pilotWorkspace)return false;
 return isAdmin(u)||(p.id!==u.id&&isHrbpOf(u,p)&&!!u.roles?.includes('hrbp'));
}
function moveScorer(s,u,a,kind,reason,at,keepIds=[]){
 // 共同负责的HRBP调整后，仍在负责的HRBP已填的评分保留。
 const moved={},kept=x=>keepIds.includes(x?.actorId);
 if(a.qualityEvaluations?.[kind]&&!kept(a.qualityEvaluations[kind])){moved.quality=true;(a.qualityEvaluationHistory||=[]).push({evaluations:{[kind]:structuredClone(a.qualityEvaluations[kind])},reason,actorId:u.id,at,relationChange:kind});delete a.qualityEvaluations[kind];}
 for(const key of Object.keys(a.monthlyFormDrafts||{}).filter(k=>k===kind||k.startsWith(kind+'@')))if(!kept(a.monthlyFormDrafts[key])){(a.reassessmentDraftHistory||=[]).push({relationChange:kind,at,drafts:{[key]:structuredClone(a.monthlyFormDrafts[key])}});delete a.monthlyFormDrafts[key];}
 if(kind==='hrbp'&&a.hrbpOkrEvaluation&&a.hrbpOkrEvaluation.source!=='candidate_review'&&!kept(a.hrbpOkrEvaluation)){moved.okr=true;(a.hrbpOkrHistory||=[]).push({...structuredClone(a.hrbpOkrEvaluation),clearedBy:u.id,clearReason:reason,clearedAt:at});delete a.hrbpOkrEvaluation;}
 if(kind==='manager'){clearSheetScores(a,reason,u,at);clearTalent(a,u,reason,at,'manager');}
 if(kind==='hrbp'&&!kept(a.talentEvaluations?.hrbp))clearTalent(a,u,reason,at,'hrbp');
 if(kind==='manager'&&!workInputsDisabled(a))for(const t of s.tasks.filter(t=>t.assessmentId===a.id&&t.managerEvaluation)){(t.evaluationHistory||=[]).push({managerEvaluation:structuredClone(t.managerEvaluation),taskVersion:t.version,submissionVersion:t.submissionVersion||0,reason,actorId:u.id,at});t.managerEvaluation=null;if(t.status==='accepted')t.status='submitted';}
 if(moved.quality)a.qualityScoringRound=(a.qualityScoringRound||0)+1;
 return moved;
}
// 2026年11月及以前的工作任务由HRBP录分，HR负责人的旧考核单保留原来的HRBP；12月起改为本人、不需HRBP评分。
const hrbpMoved=(s,a,p)=>!!p.hrbpId&&hrbpKey(a)!==hrbpKey(p)&&!(p.hrbpSelf&&(s.cycles.find(c=>c.id===a.cycleId)?.month||'')<KIND_FROM);
// Re-point the person's unpublished forms after a relation change; returns the ids that changed.
export function syncActiveAssessments(s,u,p,{oldManagerId,oldHrbpId},reason,at,source='manual'){
 const changed=[];
 for(const a of s.assessments.filter(a=>a.employeeId===p.id&&a.status==='active')){
  let touched=false;
  const pinned=['manual','department_head'].includes(p.managerAssignmentSource)?p.managerAssignmentSource:'configured';
  if(['manual','department_head'].includes(a.managerSource)&&a.managerSource!==pinned&&a.managerId===p.managerId){a.managerSource=pinned;touched=true;}
  if(a.managerId!==p.managerId&&p.managerId){
   (a.managerBindingHistory||=[]).push({oldManagerId:a.managerId||null,newManagerId:p.managerId,source,actorId:u.id,reason,at});
   moveScorer(s,u,a,'manager',reason,at);a.managerId=p.managerId;a.managerSource=['manual','department_head'].includes(p.managerAssignmentSource)?p.managerAssignmentSource:'configured';a.managerVerifiedAt=null;
   const sent=a.monthlySubmission?.status==='submitted';if(sent)a.monthlySubmission.managerId=p.managerId;
   if(moduleEnabled(a,'quality')?sent:managerSheetPending(a))addMessageEvent(s,{id:`manager_reassigned:${a.id}:${a.monthlySubmission?.id||'sheet'}:${p.managerId}:${at}`,kind:'manager_submission',assessmentId:a.id,recipientId:p.managerId,extra:{submissionId:a.monthlySubmission?.id||null,moduleVersion:a.moduleParticipationVersion||0}});
   touched=true;
  }
  if(hrbpMoved(s,a,p)){
   const before=hrbpIdsOf(a),after=hrbpIdsOf(p),added=after.filter(id=>!before.includes(id));
   (a.hrbpReassignmentHistory||=[]).push({oldHrbpId:a.hrbpId||null,newHrbpId:p.hrbpId,...(before.length>1||after.length>1?{oldHrbpIds:before,newHrbpIds:after}:{}),source,actorId:u.id,reason,at});
   moveScorer(s,u,a,'hrbp',reason,at,after);a.hrbpId=p.hrbpId;if(p.coHrbpIds?.length)a.coHrbpIds=[...p.coHrbpIds];else delete a.coHrbpIds;if(p.hrbpSelf){a.hrbpSelf=true;delete a.directScore;if(a.formPlan?.way==='direct')delete a.formPlan.way;}else delete a.hrbpSelf;a.hrbpSelfReviewAuthorized=p.hrbpId===p.id&&p.hrbpSelfReviewAuthorized===true;
   a.hrbpAssignmentSnapshot={...(a.hrbpAssignmentSnapshot||{}),source:p.hrbpAssignmentSource||'manual',selfReviewAuthorized:a.hrbpSelfReviewAuthorized,changedAt:at};
   if(a.assessmentScope==='hrbp_okr'&&moduleEnabled(a,'okr'))for(const id of added)addMessageEvent(s,{id:`hrbp_okr:${a.id}:reassigned:${id}:${at}`,kind:'hrbp_okr',assessmentId:a.id,recipientId:id,extra:{moduleVersion:a.moduleParticipationVersion||0}});
   for(const event of hrbpQualityEvents(s).filter(e=>e.assessmentId===a.id))addMessageEvent(s,event);
   touched=true;
  }
  if(touched)changed.push(a.id);
 }
 return changed;
}
// Unpublished forms whose 直属上级 / HRBP no longer match the person's current record (e.g. after a Feishu directory
// sync or a department head change) are re-pointed, so 催办, scoring rights and the progress list follow the new owner.
export const relationsOutOfSync=(s,p)=>!!p&&s.assessments.some(a=>a.employeeId===p.id&&a.status==='active'&&((p.managerId&&a.managerId!==p.managerId)||hrbpMoved(s,a,p)));
export function syncOutOfDateAssessments(s,u,reason,at,source,people=s.people){
 const changed=[];
 for(const p of people)if(p.active!==false&&relationsOutOfSync(s,p))changed.push(...syncActiveAssessments(s,u,p,{oldManagerId:null,oldHrbpId:null},reason,at,source));
 return changed;
}
// 考核单恢复到名单后：移出期间换过直属上级、HRBP的，按当前人员资料更新。
export const syncRestored=(s,u,p,at)=>syncOutOfDateAssessments(s,u,'恢复考核时按当前人员资料更新',at,'roster_restore',[p]);
export function setPersonRelations(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不调整人员关系',403);
 const p=s.people.find(x=>x.id===b.personId);ensure(p,'人员不存在',404);
 ensure(canEditRelations(s,u,p),p.id===u.id?'不能调整本人的直属上级':'仅管理员或该员工当前的HRBP可以调整直属上级',403);
 const reason=typeof b.reason==='string'?b.reason.trim():'';ensure(reason&&reason.length<=500,'请填写调整原因，最多500字');
 const oldManagerId=p.managerId||null,oldHrbpId=p.hrbpId||null,mSrc=x=>x.managerAssignmentSource==='manual'?'manual':'feishu',hSrc=x=>x.hrbpAssignmentSource==='department_rule'?'rule':'manual',oldManagerSource=mSrc(p),oldHrbpSource=hSrc(p);
 // Validate both choices before writing anything.
 let next;
 if(b.managerFollowFeishu===true)next={managerId:p.managerId||null,managerSource:'feishu',manager:null};
 else{
  const managerId=typeof b.managerId==='string'&&b.managerId?b.managerId:null;ensure(managerId,'请选择直属上级');ensure(managerId!==p.id,'不能将员工本人设为直属上级');
  const m=s.people.find(x=>x.id===managerId&&x.active);ensure(m,'直属上级不存在或已停用');next={managerId,managerSource:'manual',manager:m};
 }
 // HRBP is set per department in 架构管理 only; individual adjustments keep the current HRBP.
 let hrbpNext={hrbpId:oldHrbpId};
 const sameAsBefore=next.managerId===oldManagerId&&hrbpNext.hrbpId===oldHrbpId&&next.managerSource===oldManagerSource&&(hrbpNext.hrbpAssignmentSource?hSrc(hrbpNext):oldHrbpSource)===oldHrbpSource;
 const outOfSync=s.assessments.some(a=>a.employeeId===p.id&&a.status==='active'&&((next.managerId&&a.managerId!==next.managerId)||(hrbpNext.hrbpId&&a.hrbpId!==hrbpNext.hrbpId)));
 ensure(!sameAsBefore||outOfSync,'直属上级没有变化');
 p.managerId=next.managerId;p.managerAssignmentSource=next.managerSource;if(next.manager&&!next.manager.roles.includes('manager'))next.manager.roles.push('manager');
 Object.assign(p,hrbpNext);
 (p.relationHistory||=[]).push({at,actorId:u.id,actorName:u.name,reason,oldManagerId,newManagerId:p.managerId||null,oldHrbpId,newHrbpId:p.hrbpId||null,managerSource:p.managerAssignmentSource||null,hrbpSource:p.hrbpAssignmentSource||null});
 const changed=syncActiveAssessments(s,u,p,{oldManagerId,oldHrbpId},reason,at);
 return {target:changed.length?changed.join(','):p.id};
}
export function relationsMutate(s,u,action,b,at){
 if(action!=='setPersonRelations')return null;
 return setPersonRelations(s,u,b,at);
}
// 系统启动时：补上HR负责人的HRBP（本人），并更新12月起还没发布的考核单。
export function syncSelfHrbp(s,at=new Date().toISOString()){
 const people=fillSelfHrbp(s);if(people.length)syncOutOfDateAssessments(s,{id:'system',name:'系统',roles:[]},'HR负责人的HRBP默认为本人，不需HRBP评分',at,'self_hrbp',people);
 return people.length>0;
}
