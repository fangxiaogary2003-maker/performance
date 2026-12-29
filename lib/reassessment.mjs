import {isHrbpOf} from './hrbp-of.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {resetExternalOkr} from './external-okr.mjs';
import {ensure} from './errors.mjs';
import {clearTalent} from './quarter-review.mjs';
import {sheetActive,sheetHasManagerScores,clearSheetScores} from './work-sheet.mjs';
import {workInputsDisabled} from './assessment-scope.mjs';
import {addMessageEvent,returnMonthly} from './app-events.mjs';
import {monthlyReviewersOf} from './monthly-collaboration.mjs';
import {assessmentWorkflowEnabled,assessmentWorkflowReason} from './assessment-eligibility.mjs';
export function returnForReassessment(s,u,a,body,at){
 ensure(a,'考核单不存在',404);
 ensure(isHrbpOf(u,a)||u.roles.includes('admin'),'仅本单HRBP或管理员可退回重评',403);
 const issue=assessmentWorkflowReason(s,a);ensure(!issue,issue,409);
 ensure(moduleEnabled(a,'quality'),'本月核心素质已关闭，无需退回员工填报',409);
 ensure(a.status==='active','考核已经发布或归档，不能退回重评',409);
 ensure(a.collaborationMode==='monthly'&&a.monthlySubmission?.status==='submitted','仅已提交的月度绩效可退回重评',409);
 ensure(typeof body.reason==='string'&&body.reason.trim()&&body.reason.length<=2000,'请填写退回原因，最多2000字');
 ensure(body.submissionId===a.monthlySubmission.id,'员工已重新提交，请刷新后核对要退回的考核单',409);
 const reason=body.reason.trim(),id=crypto.randomUUID(),record={id,at,actorId:u.id,actorName:u.name,reason,submission:structuredClone(a.monthlySubmission),qualityEvaluations:structuredClone(a.qualityEvaluations||{}),hrbpOkrEvaluation:structuredClone(a.hrbpOkrEvaluation||null),...(a.externalOkr?{externalOkr:structuredClone(a.externalOkr)}:{}),...(a.workSheet?{workSheet:structuredClone(a.workSheet)}:{}),collaborationReviewerIds:monthlyReviewersOf(a),collaborationAssignmentVersion:a.collaborationAssignmentVersion,monthlyCollaborationEvaluations:structuredClone(a.monthlyCollaborationEvaluations||{}),components:structuredClone(a.components||{})};
 (a.reassessmentHistory||=[]).push(record);
 resetExternalOkr(a,u,'退回重评：'+reason,at);if(moduleEnabled(a,'okr'))clearSheetScores(a,'退回重评：'+reason,u,at);
 clearTalent(a,u,'退回重评：'+reason,at);if(Object.keys(a.qualityEvaluations||{}).length)(a.qualityEvaluationHistory||=[]).push({evaluations:structuredClone(a.qualityEvaluations),reason,actorId:u.id,at});
 if(moduleEnabled(a,'okr')&&a.hrbpOkrEvaluation)(a.hrbpOkrHistory||=[]).push({...structuredClone(a.hrbpOkrEvaluation),clearedBy:u.id,clearReason:reason,clearedAt:at});
 if(moduleEnabled(a,'collaboration')&&Object.keys(a.monthlyCollaborationEvaluations||{}).length)(a.collaborationAssignmentHistory||=[]).push({reviewerIds:monthlyReviewersOf(a),assignmentVersion:a.collaborationAssignmentVersion,evaluations:structuredClone(a.monthlyCollaborationEvaluations),reason,actorId:u.id,at});
 // Preserve private drafts in storage; never project them to other users or archives.
 if(a.monthlyFormDrafts&&Object.keys(a.monthlyFormDrafts).length)(a.reassessmentDraftHistory||=[]).push({requestId:id,at,drafts:structuredClone(a.monthlyFormDrafts)});
 a.monthlyFormDrafts={};a.qualityEvaluations={};if(moduleEnabled(a,'collaboration'))a.monthlyCollaborationEvaluations={};a.components={};if(moduleEnabled(a,'okr'))delete a.hrbpOkrEvaluation;
 a.qualityScoringRound=(a.qualityScoringRound||0)+1;if(moduleEnabled(a,'collaboration'))a.collaborationAssignmentVersion=(a.collaborationAssignmentVersion||0)+1;
 if(!workInputsDisabled(a))for(const task of s.tasks.filter(t=>t.assessmentId===a.id)){
  (task.evaluationHistory||=[]).push({managerEvaluation:structuredClone(task.managerEvaluation||null),collaborationEvaluations:structuredClone(task.collaborationEvaluations||{}),taskVersion:task.version,submissionVersion:task.submissionVersion||0,reason,actorId:u.id,at});
  task.managerEvaluation=null;task.collaborationEvaluations={};task.status='returned';
 }
 returnMonthly(a,reason);a.monthlySubmission.reassessmentId=id;a.monthlySubmission.returnedBy=u.id;
 addMessageEvent(s,{id:'hrbp_return:'+id,kind:'assessment_returned',assessmentId:a.id,recipientId:a.employeeId,extra:{submissionId:a.monthlySubmission.id,reassessmentId:id}});
}

// HRBP review of scoring objectivity: send one scorer's evaluation back for re-scoring, leaving everyone else's scores in place.
// Targets: 'employee' (full return, same as returnForReassessment), 'manager' (直属上级综合素质评分), 'collab:<reviewerId>' (one cross-department reviewer).
export const SCORE_RETURNED_KIND='score_returned';
export function scorerReturnTargets(s,a){
 const name=id=>s.people.find(p=>p.id===id)?.name||'';const out=[];const sheetOnly=a&&!moduleEnabled(a,'quality')&&sheetActive(a)&&sheetHasManagerScores(a.workSheet);
 if(!a||a.status==='active'&&!assessmentWorkflowEnabled(s,a))return out;
 if(a.monthlySubmission?.status==='submitted')out.push({target:'employee',recipientId:a.employeeId,name:a.employeeName,relation:'员工本人',item:'整月自评',note:'员工补充后重新提交，全部评分人需重新评分'});
 if(sheetOnly)out.push({target:'manager',recipientId:a.managerId,name:name(a.managerId),relation:'直属上级',item:'工作任务评分',note:'只清空直属上级的评分，其他内容保留'});
 if(moduleEnabled(a,'quality')&&a.qualityEvaluations?.manager)out.push({target:'manager',recipientId:a.managerId,name:name(a.managerId),relation:'直属上级',item:sheetActive(a)&&sheetHasManagerScores(a.workSheet)?'工作任务与综合素质评分':'综合素质评分',note:'只清空直属上级的评分，其他评分保留'});
 if(moduleEnabled(a,'collaboration'))for(const rid of monthlyReviewersOf(a))if(a.monthlyCollaborationEvaluations?.[rid])out.push({target:'collab:'+rid,recipientId:rid,name:name(rid),relation:'跨部门评分人',item:'跨部门评分',note:'只清空该评分人的跨部门评分，其他评分保留'});
 return out;
}
export function returnToScorer(s,u,a,body,at){
 ensure(a,'考核单不存在',404);
 ensure(isHrbpOf(u,a)||u.roles.includes('admin'),'仅本单HRBP或管理员可以退回评分',403);
 const issue=assessmentWorkflowReason(s,a);ensure(!issue,issue,409);
 ensure(a.status==='active','考核已经发布或归档，不能退回',409);
 const noSelf=!moduleEnabled(a,'quality');
 ensure(a.collaborationMode==='monthly'&&(noSelf||a.monthlySubmission?.status==='submitted'),'员工尚未提交，没有可退回的评分',409);
 ensure(typeof body.reason==='string'&&body.reason.trim()&&body.reason.length<=2000,'请填写退回原因，最多2000字');
 ensure((body.submissionId||null)===(a.monthlySubmission?.id||null),'员工已重新提交，请刷新后再操作',409);
 const target=String(body.target||'');
 if(target==='employee')return returnForReassessment(s,u,a,body,at);
 const t=scorerReturnTargets(s,a).find(x=>x.target===target);
 ensure(t,'该评分人尚未提交评分或已被退回，请刷新后再操作',409);
 ensure(t.recipientId!==u.id,'不能把评分退回给自己，请直接修改你的评分',409);
 const reason=body.reason.trim(),id=crypto.randomUUID();
 if(target==='manager'){
  if(a.qualityEvaluations?.manager&&!noSelf){(a.qualityEvaluationHistory||=[]).push({evaluations:{manager:structuredClone(a.qualityEvaluations.manager)},reason,actorId:u.id,at,returnedTo:'manager'});
  delete a.qualityEvaluations.manager;}clearTalent(a,u,'退回重评：'+reason,at,'manager');if(sheetActive(a))clearSheetScores(a,'退回重评：'+reason,u,at);
 }else{
  const rid=t.recipientId;
  (a.collaborationEvaluationHistory||=[]).push({reviewerId:rid,evaluation:structuredClone(a.monthlyCollaborationEvaluations[rid]),reason,actorId:u.id,at});
  delete a.monthlyCollaborationEvaluations[rid];
 }
 (a.scoreReturns||=[]).push({id,at,actorId:u.id,actorName:u.name,target:target.startsWith('collab:')?'collab':'manager',recipientId:t.recipientId,recipientName:t.name,item:t.item,reason});
 addMessageEvent(s,{id:'score_return:'+id,kind:SCORE_RETURNED_KIND,assessmentId:a.id,recipientId:t.recipientId,extra:{returnId:id,target:target.startsWith('collab:')?'collab':'manager',submissionId:a.monthlySubmission?.id||null}});
 return t;
}
