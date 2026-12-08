import {moduleEnabled} from './module-policy.mjs';
import {ensure} from './errors.mjs';
import {workInputsDisabled} from './assessment-scope.mjs';
import {addMessageEvent,returnMonthly} from './app-events.mjs';
import {monthlyReviewersOf} from './monthly-collaboration.mjs';
export function returnForReassessment(s,u,a,body,at){
 ensure(a,'考核单不存在',404);
 ensure(a.hrbpId===u.id||u.roles.includes('admin'),'仅本单HRBP或管理员可退回重评',403);
 ensure(moduleEnabled(a,'quality'),'本月核心素质已关闭，无需退回员工填报',409);
 ensure(a.status==='active','考核已经发布或归档，不能退回重评',409);
 ensure(a.collaborationMode==='monthly'&&a.monthlySubmission?.status==='submitted','仅已提交的月度绩效可退回重评',409);
 ensure(typeof body.reason==='string'&&body.reason.trim()&&body.reason.length<=2000,'请填写退回原因，最多2000字');
 ensure(body.submissionId===a.monthlySubmission.id,'员工已重新提交，请刷新后核对要退回的考核单',409);
 const reason=body.reason.trim(),id=crypto.randomUUID(),record={id,at,actorId:u.id,actorName:u.name,reason,submission:structuredClone(a.monthlySubmission),qualityEvaluations:structuredClone(a.qualityEvaluations||{}),hrbpOkrEvaluation:structuredClone(a.hrbpOkrEvaluation||null),collaborationReviewerIds:monthlyReviewersOf(a),collaborationAssignmentVersion:a.collaborationAssignmentVersion,monthlyCollaborationEvaluations:structuredClone(a.monthlyCollaborationEvaluations||{}),components:structuredClone(a.components||{})};
 (a.reassessmentHistory||=[]).push(record);
 if(Object.keys(a.qualityEvaluations||{}).length)(a.qualityEvaluationHistory||=[]).push({evaluations:structuredClone(a.qualityEvaluations),reason,actorId:u.id,at});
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
