import {isHrbpOf} from './hrbp-of.mjs';
import {AppError} from './errors.mjs';
import {monthlyFormSource,monthlyFormEditSource} from './monthly-form.mjs';
import {hrbpOkrSource,hrbpOkrEditSource} from './hrbp-okr-source.mjs';
import {monthlyCollaborationSource,monthlyReviewersOf} from './monthly-collaboration.mjs';
import {collaborationContext} from './module-policy.mjs';
export const scopedSubmissionActions=new Set(['saveMonthlyFormDraft','submitMonthlyForm','saveHrbpOkr','scoreMonthlyCollaboration','upload']);
export function validateSubmissionRevision(s,u,action,b,revision){
 const a=s.assessments.find(a=>a.id===b.id);let scoped=false;
 if(a&&['saveMonthlyFormDraft','submitMonthlyForm'].includes(action)&&['employee','manager','hrbp'].includes(b.kind)){
  if(b.kind==='hrbp'?!isHrbpOf(u,a):(b.kind==='employee'?a.employeeId:a.managerId)!==u.id)throw new AppError('不是此表单的填写人',403);
  const original=typeof b.source==='string'&&b.source===monthlyFormSource(s,a,b.kind);
  const legacy=a.collaborationMode==='monthly'&&['hrbp_okr','ratings_only'].includes(a.assessmentScope)&&!a.monthlyFormDrafts?.[b.kind]&&!(b.kind==='employee'?a.qualitySelfEvaluation:a.qualityEvaluations?.[b.kind])&&!s.tasks.some(t=>t.assessmentId===a.id);
  scoped=original&&(b.editSource===undefined?legacy:b.editSource===monthlyFormEditSource(s,a,b.kind,u.id));
  if(b.editSource!==undefined&&b.editSource!==monthlyFormEditSource(s,a,b.kind,u.id))throw new AppError('本人的表单或草稿已更新，当前输入已保留，请刷新核对后再提交',409);
 }
 if(a&&action==='saveHrbpOkr'){
  if(!isHrbpOf(u,a))throw new AppError('仅本单HRBP可以录入OKR分数',403);
  scoped=typeof b.source==='string'&&b.source===hrbpOkrSource(s,a)&&(b.editSource===undefined?!a.hrbpOkrEvaluation:b.editSource===hrbpOkrEditSource(s,a));
  if(b.editSource!==undefined&&b.editSource!==hrbpOkrEditSource(s,a))throw new AppError('本人的OKR评分记录已更新，当前输入已保留，请刷新核对后再提交',409);
 }
 if(a&&action==='scoreMonthlyCollaboration'){
  if(!monthlyReviewersOf(a).includes(u.id))throw new AppError('不是本月指定的跨部门评分人',403);
  const context=b.assignmentVersion===a.collaborationAssignmentVersion&&b.submissionId===collaborationContext(a)&&(b.moduleVersion||0)===(a.moduleParticipationVersion||0);
  scoped=context&&(b.evaluationSource===undefined?!a.monthlyCollaborationEvaluations?.[u.id]:b.evaluationSource===monthlyCollaborationSource(a,u.id));
  if(b.evaluationSource!==undefined&&b.evaluationSource!==monthlyCollaborationSource(a,u.id))throw new AppError('本人的评分记录或评分轮次已更新，当前输入已保留，请刷新核对后再提交',409);
 }
 if(!Number.isSafeInteger(b.revision)||b.revision<0||b.revision>revision||(b.revision!==revision&&!scoped)){
  const error=new AppError('页面已过期，请刷新后重试',409);error.code='PAGE_REVISION_CONFLICT';error.currentRevision=revision;throw error;
 }
}
