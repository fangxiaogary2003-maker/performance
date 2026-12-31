import {assessmentWorkflowEnabled,currentAssessment,assessmentWorkflowReason} from './assessment-eligibility.mjs';
import {moduleEnabled,tasksOnly,collaborationReady,collaborationContext} from './module-policy.mjs';
import {workInputsDisabled} from './assessment-scope.mjs';
import {isHrbpOf,hrbpIdsOf} from './hrbp-of.mjs';
import {isQuarter,monthCycle,quarterLabel} from './assess-kind.mjs';
import {talentPending} from './quarter-items.mjs';
import {managerQualityReady,hrbpQualityEvents,qualityEvaluationComplete} from './quality-review.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete} from './quality-self-review.mjs';
import {pilotSelfManagerAuthorized} from './pilot-self-review.mjs';
import {ADMIN_DIGEST_POLICY_ID} from './admin-digest.mjs';
import {FORM_TEMPLATE,reviewersOf} from './form-engine.mjs';
import {ensure} from './errors.mjs';
import {isMonthlyCollaboration,monthlyReviewersOf,currentMonthlyEvaluation} from './monthly-collaboration.mjs';
import {cycleProgress,cyclePendingFor,isExemptRow} from './cycle-progress.mjs';
import {scoringNudgeItems,scoringNudgeKinds,personNudgeItems,PERSON_NUDGE_KIND,CANDIDATE_NUDGE_KIND} from './manual-nudges.mjs';
import {taskSelfComplete,validTaskSelfScore} from './task-self.mjs';
import {managerSheetPending,sheetActive,sheetWaiting} from './work-sheet.mjs';
import {setupGate,gateText} from './form-setup-state.mjs';
export function validateMonthlySubmission(s,u,a){
 ensure(a&&a.status==='active'&&a.employeeId===u.id,'仅员工本人可提交当前考核',403);ensure(moduleEnabled(a,'quality'),'本月核心素质已关闭，无需员工自评提交',409);ensure(a.monthlySubmission?.status!=='submitted','本次整月绩效已提交，请等待上级处理',409);
 const workflowIssue=assessmentWorkflowReason(s,a);ensure(!workflowIssue,workflowIssue,409);
 ensure(!u.assessmentPaused,'本人的个人考核暂缓，当前不提交整月考核',409);ensure(!setupGate(s,a),gateText(setupGate(s,a)),409);if(workInputsDisabled(a)){ensure(!sheetWaiting(a),a.workSheet?.rows[0]?.type==='kpi'?'请先填写工作任务考核表中的目标完成情况和自评分':'请先填写工作任务考核表中的完成情况、实际完成时间和自评分',409);ensure(qualitySelfReviewComplete(a),'请完成综合素质六项自评分及按分数要求的事项说明',409);return;}const tasks=s.tasks.filter(t=>t.assessmentId===a.id);if(isMonthlyCollaboration(a)){ensure(tasks.length,'请先填写工作事项',409);ensure(Math.abs(tasks.reduce((n,t)=>n+t.weight,0)-100)<0.001,'工作事项权重合计须为100%',409);}else ensure(a.employeeConfirmedAt&&tasks.length,'请先完成目标签约',409);
 if(isMonthlyCollaboration(a)){ensure(tasks.every(taskSelfComplete),'请先保存全部工作事项的员工总结、时效与质量自评',409);}
 else{ensure(tasks.every(t=>['submitted','accepted'].includes(t.status)),'请先提交全部任务成果，并处理退回事项',409);ensure(tasks.every(t=>validTaskSelfScore(t.selfEvaluation?.timeliness)&&validTaskSelfScore(t.selfEvaluation?.quality)),'请补齐各任务时效及质量自评',409);}
 if(!qualitySelfReviewRequired(a))ensure(FORM_TEMPLATE.quality.every(i=>a.qualityCases?.[i.key]?.trim()),'请先保存核心素质六项典型事例',409);
 if(qualitySelfReviewRequired(a))ensure(qualitySelfReviewComplete(a),'请先完成核心素质六项自评分及按分数要求的事项说明',409);
}
export function afterMessageAction(s,u,action,b,{a,t,ta,oldCases}){
 const queue=(kind,recipientId,as,task,tag)=>addMessageEvent(s,{id:`${kind}:${task?.id||as.id}:${tag}`,kind,assessmentId:as.id,recipientId,taskId:task?.id||null,extra:task?{round:task.submissionVersion||0}:{goalVersion:as.goalVersion}});
 const queueMonthly=(as,only=null)=>{if(!isMonthlyCollaboration(as)||!collaborationReady(as))return;for(const recipientId of monthlyReviewersOf(as).filter(id=>!only||only.includes(id)))addMessageEvent(s,{id:`monthly_collaboration:${as.id}:${collaborationContext(as)}:${as.collaborationAssignmentVersion}:${recipientId}`+(as.moduleParticipationVersion?':modules'+as.moduleParticipationVersion:''),kind:'monthly_collaboration',assessmentId:as.id,recipientId,extra:{submissionId:collaborationContext(as),assignmentVersion:as.collaborationAssignmentVersion,moduleVersion:as.moduleParticipationVersion||0}});};
 if(action==='requestGoalConfirmation')queue('goal_confirmation',a.managerId,a,null,a.goalVersion+':'+a.managerId);
 if(action==='approveGoals'&&a.goalReviewRequest?.goalVersion===a.goalVersion)queue('goal_confirmed',a.employeeId,a,null,a.goalVersion+':'+a.employeeId);
 // 员工提交时，确认考评表后已通知过、还没评分的评分人不重复通知。
 if(action==='submitAssessment')queueMonthly(a,monthlyReviewersOf(a).filter(id=>!s.notificationEvents?.some(e=>e.kind==='monthly_collaboration'&&e.assessmentId===a.id&&e.recipientId===id&&eventCurrent(s,e))));
 if(['clearScores','setAssessmentModules'].includes(action))queueMonthly(a);
 if(action==='confirmForms')for(const as of s.assessments.filter(a=>b.items.some(i=>i.id===a.id)&&a.crossStartedAt&&a.crossStartedAt===a.formConfirm?.at))queueMonthly(as);
 if(action==='setCrossReview'&&b.enabled)for(const as of s.assessments.filter(a=>b.ids.includes(a.id)))queueMonthly(as);
 if(action==='clearScores'&&moduleEnabled(a,'quality')&&workInputsDisabled(a)&&a.monthlySubmission?.status==='submitted')addMessageEvent(s,{id:`manager_rescore:${a.id}:${a.monthlySubmission.id}:${a.qualityScoringRound||0}`,kind:'manager_submission',assessmentId:a.id,recipientId:a.managerId,extra:{submissionId:a.monthlySubmission.id,moduleVersion:a.moduleParticipationVersion||0}});
 // 没有综合素质的考核单（产线员工等）没有员工提交这一步，清空评分后同样通知上级重评。
 if(action==='clearScores'&&!moduleEnabled(a,'quality')&&managerSheetPending(a)&&a.managerId!==u.id)addMessageEvent(s,{id:`manager_rescore:${a.id}:sheet${a.workSheet.version}`,kind:'manager_submission',assessmentId:a.id,recipientId:a.managerId,extra:{moduleVersion:a.moduleParticipationVersion||0}});
 if(['submitAssessment','clearScores','setAssessmentModules'].includes(action))for(const event of hrbpQualityEvents(s).filter(e=>e.assessmentId===a?.id))addMessageEvent(s,event);
 if(action==='setAssessmentModules'){
  if(moduleEnabled(a,'quality')&&a.monthlySubmission?.status==='submitted'&&!qualityEvaluationComplete(a.qualityEvaluations?.manager))addMessageEvent(s,{id:`manager_modules:${a.id}:${a.moduleParticipationVersion}`,kind:'manager_submission',assessmentId:a.id,recipientId:a.managerId,extra:{submissionId:a.monthlySubmission.id,moduleVersion:a.moduleParticipationVersion}});
  if(a.assessmentScope==='hrbp_okr'&&moduleEnabled(a,'okr'))for(const id of hrbpIdsOf(a))addMessageEvent(s,{id:`hrbp_okr:${a.id}:${a.moduleParticipationVersion}`+(id===a.hrbpId?'':':'+id),kind:'hrbp_okr',assessmentId:a.id,recipientId:id,extra:{moduleVersion:a.moduleParticipationVersion}});
 }
 // A reassignment notifies only the newly added reviewer(s); an unchanged reviewer keeps their earlier notice and score.
 if(action==='assignMonthlyCollaboration')for(const as of s.assessments.filter(a=>b.assessmentIds.includes(a.id)))queueMonthly(as,as.collaborationAddedReviewerIds||null);
 if(action==='carryMonthlyReviewers')for(const as of s.assessments.filter(a=>b.assessmentIds.includes(a.id)&&a.collaborationCarriedFrom))queueMonthly(as);
 if(action==='submit'&&t.cross)for(const rid of reviewersOf(t))queue('task_review',rid,ta,t,(t.submissionVersion||0)+':'+rid);
 if(action==='assign')for(const task of s.tasks.filter(x=>b.ids.includes(x.id)&&x.status==='submitted'))for(const rid of reviewersOf(task))queue('task_review',rid,s.assessments.find(a=>a.id===task.assessmentId),task,(task.submissionVersion||0)+':'+rid);
 if(action==='review'&&b.decision==='returned'){returnMonthly(ta,'任务退回补充');queue('task_returned',ta.employeeId,ta,t,t.submissionVersion||0);}
 if(action==='changeTask'){const was=ta.monthlySubmission?.status==='submitted';returnMonthly(ta,'目标发生变更，请重新确认并提交');if(was)queue('assessment_returned',ta.employeeId,ta,null,ta.goalVersion);}
 if(action==='saveQualityCases'&&a.employeeId!==u.id&&oldCases!==JSON.stringify(a.qualityCases||{})){const was=a.monthlySubmission?.status==='submitted';returnMonthly(a,'典型事例发生变更，请核对后重新提交');if(was)queue('assessment_returned',a.employeeId,a,null,a.monthlySubmission.id);}
}
export function addMessageEvent(s,{id,kind,assessmentId,recipientId,taskId=null,extra={}}){const a=s.assessments.find(a=>a.id===assessmentId);if(a?.status==='active'&&!assessmentWorkflowEnabled(s,a))return;s.notificationEvents||=[];if(!s.notificationEvents.some(e=>e.id===id))s.notificationEvents.push({id,kind,assessmentId,recipientId,taskId,at:new Date().toISOString(),...extra});}
export function returnMonthly(a,reason){if(a.monthlySubmission?.status==='submitted'){a.monthlySubmission.status='returned';a.monthlySubmission.returnReason=reason;a.monthlySubmission.returnedAt=new Date().toISOString();}}
export function monthlyRecipients(s,plan){
 const month=plan.assessmentMonth,c=monthCycle(s,month),assessments=s.assessments.filter(a=>a.cycleId===c?.id&&currentAssessment(s,a)),ids=new Set();
 if(plan.stage.day<=2)for(const p of s.people.filter(p=>p.active&&p.feishuOpenId&&!p.assessmentPaused)){const a=s.assessments.find(a=>a.cycleId===c?.id&&a.employeeId===p.id);if(currentAssessment(s,a)&&setupGate(s,a))for(const id of hrbpIdsOf(a).filter(id=>id!==a.employeeId))ids.add(id);else if(currentAssessment(s,a)&&(moduleEnabled(a,'quality')&&a.monthlySubmission?.status!=='submitted'||sheetWaiting(a)))ids.add(p.id);}
 if(plan.stage.day>=3)for(const a of assessments){const tasks=s.tasks.filter(t=>t.assessmentId===a.id);if(plan.stage.day===3||plan.stage.day===5){if((!workInputsDisabled(a)&&tasks.some(t=>!t.managerEvaluation))||(moduleEnabled(a,'quality')&&!a.qualityEvaluations?.manager)||managerSheetPending(a)||talentPending(a))ids.add(a.managerId);}
 if(plan.stage.day>=4){if(moduleEnabled(a,'quality')&&(!a.qualityEvaluations?.hrbp||talentPending(a,'hrbp')))for(const id of hrbpIdsOf(a))ids.add(id);for(const t of tasks.filter(t=>t.cross))for(const rid of reviewersOf(t)){if(t.status!=='accepted'||!t.collaborationEvaluations?.['reviewer:'+rid])ids.add(rid);}if(a.bonus?.status==='pending_hrd')ids.add(a.hrdId);if(a.bonus?.status==='pending_manager')ids.add(a.managerId);}
 if(plan.stage.day===5&&moduleEnabled(a,'quality')&&a.monthlySubmission?.status!=='submitted'&&!setupGate(s,a))ids.add(a.employeeId);}
 return [...ids].filter(id=>s.people.some(p=>p.id===id&&p.active&&p.feishuOpenId));
}
// A reviewer kept across a reassignment keeps their earlier card (collaborationCarry, valid only for the round it was written in).
const monthlyCardVersionOk=(a,e)=>e.assignmentVersion===a.collaborationAssignmentVersion||(a.collaborationCarry?.version===a.collaborationAssignmentVersion&&e.assignmentVersion>=(a.collaborationCarry.from?.[e.recipientId]??Infinity));
export function eventCurrent(s,e){
 if(s.pilotWorkspace?.active===false)return false;const p=s.people.find(p=>p.id===e.recipientId&&p.active);if(!p)return false;if(e.kind==='test')return true;if(e.kind===CANDIDATE_NUDGE_KIND)return !s.pilotWorkspace;if(e.kind==='monthly')return !e.cycleId||cyclePendingFor(cycleProgress(s,e.cycleId),e.recipientId).length>0;if(e.kind==='cycle_summary')return false;if(e.kind==='cycle_digest'){const report=cycleProgress(s,e.cycleId);return !s.pilotWorkspace&&e.workspaceId==='company'&&e.policyId===ADMIN_DIGEST_POLICY_ID&&p.roles.includes('admin')&&!!report?.counts.total&&!report.allPublished;}
 if(e.kind==='result_published'){const r=s.assessments.find(a=>a.id===e.assessmentId);return !!r&&r.status!=='active'&&r.employeeId===e.recipientId&&!r.resultViewedAt;}
 if(e.kind===PERSON_NUDGE_KIND)return personNudgeItems(s,e.cycleId,e.recipientId,e.assessmentId).length>0;
 if(scoringNudgeKinds.includes(e.kind)){const ids=new Set(e.assessmentIds||[e.assessmentId]);return scoringNudgeItems(s,e.cycleId,e.recipientId,e.kind).some(i=>ids.has(i.assessmentId));}
 const a=s.assessments.find(a=>a.id===e.assessmentId),t=s.tasks.find(t=>t.id===e.taskId);if(!currentAssessment(s,a))return false;
 if(e.kind==='score_returned')return !!a&&a.status==='active'&&(a.monthlySubmission?.id||null)===(e.submissionId||null)&&(e.target==='manager'?a.managerId===e.recipientId&&(moduleEnabled(a,'quality')?!a.qualityEvaluations?.manager:managerSheetPending(a)):monthlyReviewersOf(a).includes(e.recipientId)&&!a.monthlyCollaborationEvaluations?.[e.recipientId]);
 if(e.moduleVersion!=null&&e.moduleVersion!==(a.moduleParticipationVersion||0))return false;
 if(['manager_submission','monthly_collaboration'].includes(e.kind)&&(e.moduleVersion||0)!==(a.moduleParticipationVersion||0))return false;
 if(e.kind==='hrbp_okr')return !a.externalOkr&&!a.workSheet&&moduleEnabled(a,'okr')&&isHrbpOf({id:e.recipientId},a)&&!(typeof a.hrbpOkrEvaluation?.score==='number'&&a.hrbpOkrEvaluation.score>=0&&a.hrbpOkrEvaluation.score<=100&&(isHrbpOf({id:a.hrbpOkrEvaluation.actorId},a)||a.hrbpOkrEvaluation.source==='candidate_review'));
 if(e.kind==='regular_started')return a.employeeId===e.recipientId&&!a.monthlySubmission;
 if(e.kind==='form_confirmed')return a.employeeId===e.recipientId&&!setupGate(s,a)&&(moduleEnabled(a,'quality')?a.monthlySubmission?.status!=='submitted':sheetWaiting(a));
 if(e.kind==='manual_nudge')return !setupGate(s,a)&&moduleEnabled(a,'quality')&&a.employeeId===e.recipientId&&a.cycleId===e.cycleId&&a.monthlySubmission?.status!=='submitted';
 if(e.kind==='pilot_invitation')return moduleEnabled(a,'quality')&&!!s.pilotWorkspace&&a.employeeId===e.recipientId&&!a.monthlySubmission;
 if(workInputsDisabled(a)&&['task_review','task_returned','goal_confirmation','goal_confirmed','manager_quality'].includes(e.kind))return false;
 if(e.kind==='goal_confirmation')return !isMonthlyCollaboration(a)&&a.managerId===e.recipientId&&a.goalVersion===e.goalVersion&&!a.managerConfirmedAt&&!a.employeeConfirmedAt;
 if(e.kind==='goal_confirmed')return !isMonthlyCollaboration(a)&&a.employeeId===e.recipientId&&a.goalVersion===e.goalVersion&&!!a.managerConfirmedAt&&!a.employeeConfirmedAt;
 if(e.kind==='monthly_collaboration')return isMonthlyCollaboration(a)&&collaborationReady(a)&&monthlyReviewersOf(a).includes(e.recipientId)&&collaborationContext(a)===e.submissionId&&monthlyCardVersionOk(a,e)&&!currentMonthlyEvaluation(a,e.recipientId);
 if(e.kind==='manager_quality')return !workInputsDisabled(a)&&a.managerId===e.recipientId&&a.monthlySubmission?.id===e.submissionId&&(a.qualityScoringRound||0)===(e.qualityRound||0)&&managerQualityReady(s,a);
 if(e.kind==='hrbp_quality')return hrbpQualityEvents(s).some(current=>current.id===e.id);
 if(e.kind==='manager_submission')return !moduleEnabled(a,'quality')?a.managerId===e.recipientId&&managerSheetPending(a):a.managerId===e.recipientId&&a.monthlySubmission?.status==='submitted'&&a.monthlySubmission.id===e.submissionId&&(workInputsDisabled(a)?managerSheetPending(a)||talentPending(a)||!qualityEvaluationComplete(a.qualityEvaluations?.manager):(s.tasks.some(t=>t.assessmentId===a.id&&!t.managerEvaluation)||!a.qualityEvaluations?.manager));
 if(e.kind==='task_review')return t&&['submitted','accepted'].includes(t.status)&&(t.status!=='accepted'||!t.collaborationEvaluations?.['reviewer:'+e.recipientId])&&reviewersOf(t).includes(e.recipientId)&&(t.submissionVersion||0)===e.round;
 if(e.kind==='task_returned')return a.employeeId===e.recipientId&&t?.status==='returned';
 if(e.kind==='assessment_returned')return moduleEnabled(a,'quality')&&a.employeeId===e.recipientId&&a.monthlySubmission?.status==='returned'&&(!e.submissionId||e.submissionId===a.monthlySubmission.id)&&(!e.reassessmentId||e.reassessmentId===a.monthlySubmission.reassessmentId);
 return false;
}
export function appMessageCard(s,e,base){
 const a=s.assessments.find(a=>a.id===e.assessmentId),t=s.tasks.find(t=>t.id===e.taskId),month=e.month||s.cycles.find(c=>c.id===a?.cycleId)?.month;
 let title='绩效待办',text='',page='mine',button='打开绩效工作台';
 if(e.kind==='manual_nudge'){title=month+' 绩效填写催促';text='请完成并提交 '+month+' 工作月份的绩效自评。目前系统尚未收到你的提交；如已填写，请记得点击提交。';page='mine';button='填写并提交我的绩效';}
 if(scoringNudgeKinds.includes(e.kind)){const collab=e.kind==='manual_nudge_collab',ids=new Set(e.assessmentIds||[e.assessmentId]),items=scoringNudgeItems(s,e.cycleId,e.recipientId,e.kind).filter(i=>ids.has(i.assessmentId)),names=[...new Set(items.map(i=>i.employee))];title=month+(collab?' 跨部门评分催办':' 综合素质评分催办');text='以下 '+names.length+' 位员工的 '+month+' 工作月份'+(collab?'跨部门评分':'综合素质评分')+'还在等你完成：\n'+items.slice(0,10).map(i=>i.employee+'：'+i.step).join('\n')+(items.length>10?'\n其余请进入系统查看。':'')+'\n请尽快完成，以免影响结果发布。';page=collab?'review':'overview';button=collab?'去完成跨部门评分':'去完成综合素质评分';}
 if(e.kind===CANDIDATE_NUDGE_KIND){const names=e.names||[],who=s.people.find(p=>p.id===e.requestedBy)?.name||'管理员';title=month+' 候选打分提醒';text=who+' 提醒你完成 '+month+' 工作月份的候选打分，还有 '+names.length+' 人没有提交：\n'+names.slice(0,20).join('、')+(names.length>20?' 等':'')+'\n已保存草稿的也需要点击提交。';page='candidates';button='去打分';}
 if(e.kind===PERSON_NUDGE_KIND){const items=personNudgeItems(s,e.cycleId,e.recipientId,e.assessmentId),own=a?.employeeId===e.recipientId,who=s.people.find(p=>p.id===e.requestedBy)?.name||'HRBP',reviewer=!own&&items.length>0&&items.every(i=>i.role==='reviewer');title=month+' 考核催办'+(own?'':'：'+(a?.employeeName||''));text=who+' 提醒你'+(own?'完成你本人 ':'处理 '+(a?.employeeName||'')+' 的 ')+month+' 工作月份考核，以下环节还在等你：\n'+items.map(i=>'· '+i.step).join('\n')+'\n请尽快完成，以免影响结果发布。';const setup=items.length>0&&items.every(i=>i.key==='form_confirm');page=own?'mine':reviewer?'review':setup?'forms':'overview';button=own?'去完成我的绩效':reviewer?'去完成跨部门评分':setup?'去确认考评表':'去处理';}
 if(e.kind==='score_returned'){const r=(a?.scoreReturns||[]).find(x=>x.id===e.returnId),collab=e.target==='collab';title=month+' 评分退回重评：'+(a?.employeeName||'');text=(r?.actorName||'HRBP')+' 审核后退回了你对 '+(a?.employeeName||'')+' 的 '+month+' 工作月份'+(collab?'跨部门评分':a&&!moduleEnabled(a,'quality')?'工作任务评分':'综合素质评分')+'，请参考意见重新评分。\n退回原因：'+(r?.reason||'请进入系统查看');page=collab?'review':'team';button='重新评分';}
 if(e.kind==='pilot_invitation'){title=(s.pilotWorkspace?.title||'小范围流程试跑')+' · 请填写绩效';text=`${a.employeeName}，请填写 ${month} 月工作绩效试跑单。测试直属上级：${s.people.find(p=>p.id===a.managerId)?.name}；HRBP：${s.people.find(p=>p.id===a.hrbpId)?.name}。填写工作事项、员工总结、自评和典型事例后，直接提交整月绩效，无需上级确认。测试内容单独保存。`+(pilotSelfManagerAuthorized(a,s.pilotWorkspace)?'\n本单由你分别完成员工、主管和HRBP环节；提交后在“团队评分”切换评分身份。':'');page='mine';button='开始填写试跑绩效';}
 if(e.kind==='regular_started'){title='转正考核已发起，请填写自评';text=`${a.employeeName}，${a.startedByName||'HRBP'} 已为你发起转正考核，请按整个试用期的表现填写综合素质六项自评，有工作任务考核表的一并填写，${a.regularDue?'请在 '+a.regularDue+' 前完成。':''}提交后由直属上级、跨部门评分人和HRBP评分。`;button='填写转正考核';if(a&&setupGate(s,a)){title='转正考核已发起';text=`${a.employeeName}，${a.startedByName||'HRBP'} 已为你发起转正考核${a.regularDue?'，完成日期 '+a.regularDue:''}。HRBP确认考评表后，会通知你填写自评。`;button='查看转正考核';}}
 if(e.kind==='form_confirmed'){const quality=moduleEnabled(a,'quality');title=month+' 考评表已确认，请填写自评';text=`${a.employeeName}，你的 ${month} 考评表已由HRBP确认。请${[sheetActive(a)&&'填写工作任务的完成情况和自评分',quality&&'完成综合素质六项自评'].filter(Boolean).join('，并')}${quality?'，填好后提交':''}。`;page='mine';button='填写自评';}
 if(e.kind==='goal_confirmation'){title='工作事项待上级确认';text=`${a.employeeName} 已填写 ${month} 月工作事项，请核对任务、标准、日期和权重后确认。`;page='team';button='确认员工工作事项';}
 if(e.kind==='goal_confirmed'){title='工作事项已由上级确认';text=`你的 ${month} 月工作事项已确认。请本人确认后填写员工总结、自评和典型事例，统一提交整月绩效。`;page='mine';button='继续填写绩效';}
 if(e.kind==='manager_submission'){title='员工已提交绩效，请评分';text=`${a.employeeName} 已提交 ${month} 月度绩效。系统已核对你是本次考核的直属上级，请查看绩效表，${isMonthlyCollaboration(a)?(qualitySelfReviewRequired(a)?'参考员工自评分与自评原因，完成任务时效、质量及核心素质评分。':'完成任务时效、质量及核心素质评分。'):'完成相应验收后评分。'}`;page='team';button='查看员工并评分';}
 if(e.kind==='manager_quality'){title='核心素质待上级评分';text=`${a.employeeName} 的 ${month} 月工作事项评分已完成，还需要你完成核心素质六项评价。请查看员工当月典型事例并逐项评分。`;page='team';button='立即评分核心素质六项';}
 if(e.kind==='manager_submission'&&workInputsDisabled(a)){title='综合素质待上级评分';text=`${a.employeeName} 已提交 ${month} 月综合素质六项自评，请参考自评及已填写的事项说明完成直属上级评分。`;page='team';button='查看综合素质并评分';if(sheetActive(a)){const quality=moduleEnabled(a,'quality');title=quality?'员工考核待你评分':'工作任务待你评分';text=`${a.employeeName} 的 ${month} 月考核等你评分：${quality?'工作任务考核表和综合素质在同一张表里，一次评完、一次提交。':'请按工作任务考核表逐项评分。'}`;button='开始评分';}}
 if(e.kind==='manager_submission'&&tasksOnly(a)){title='产线员工考核待你评分';text=`${a.employeeName} 的 ${month} 考评表已由HRBP确认，请填写每个考核项目的目标完成情况说明并评分，填完一次提交。员工不用自评。`;button='开始评分';}
 if(e.kind==='pilot_invitation'&&workInputsDisabled(a)){text=`${a.employeeName}，请填写 ${month} 月综合素质六项自评分，7.5分至不足9分说明选填；9分及以上或低于7.5分须补充具体事项，低分还需说明原因。提交后由直属上级与HRBP分别评分。跨部门评分人由HRBP指定，完成跨部门五项评分。${a.assessmentScope==='hrbp_okr'?'本次不填写工作事项，OKR由HRBP直接评分，按原表合成总分。':'本次不填写工作事项，分别展示两项成绩，不合成总分。'}测试直属上级：${s.people.find(p=>p.id===a.managerId)?.name}；HRBP：${s.people.find(p=>p.id===a.hrbpId)?.name}。`;button='填写综合素质自评';}
 if(e.kind==='hrbp_quality'){title=workInputsDisabled(a)?'综合素质待HRBP评分':'核心素质待HRBP评分';text=`${a.employeeName} 已提交 ${month} 月绩效，并完成核心素质六项自评。请查看员工自评及已填写的事项说明，独立完成 HRBP 六项评分。`;page='team';button='查看自评并填写HRBP评分';}
 if(e.kind==='hrbp_quality'&&workInputsDisabled(a))text+=`${isQuarter(a)?' 季度考核还要评人才建设三项。':''} ${moduleEnabled(a,'collaboration')?'如尚未指定跨部门评分人，请在HRBP分派中指定两位异部门同事。':''}${a.assessmentScope==='hrbp_okr'&&!a.externalOkr&&!a.workSheet&&moduleEnabled(a,'okr')?' 同时请录入该员工的OKR百分制分数。':''}`;
 if(e.kind==='hrbp_okr'){title='OKR待HRBP评分';text=`${a.employeeName} 的 ${month} 月OKR需要你录入0—100分；仅处理本月保留的考评项目。`;page='team';button='录入本月OKR';}
 if(e.kind==='monthly_collaboration'){title='月度跨部门评分待办';text=`${a.employeeName} 的 ${month} 月跨部门评分已开始。你是HRBP指定的跨部门评分人，请对该员工当月整体协作表现完成五项评价。`;page='review';button='查看月度绩效并评分';}
 if(e.kind==='task_review'){title='跨部门任务待验收';text=`${a.employeeName} 已提交 ${month} 的「${t.title}」，你是 HRBP 指定的验收人，请查看交付材料并完成验收／评价。`;page='review';button='查看待验收任务';}
 if(e.kind==='task_returned'||e.kind==='assessment_returned'){title='绩效材料需要补充';text=`你的 ${month} 绩效${t?'任务「'+t.title+'」':''}已退回，请进入系统查看意见并补齐。`;button='补充我的绩效';}
 if(e.kind==='result_published'){title=`${month} 绩效考核结果已发布`;text=`${a.employeeName}，你的 ${month} 绩效考核结果已发布${a.grade?'，等级 '+a.grade:''}。点击下方按钮查看本月绩效考核表（考核内容与打分明细）。`;page='mine';button='查看我的考核表';}
 if(e.kind==='test'){title='自建应用连接测试';text='这是一条应用个人卡片测试，未提交或发布任何真实绩效结果。';}
 if(e.kind==='monthly'){title=`${month} 绩效提醒 · ${e.stageTitle}`;text=e.stageBody;page=e.page;button='处理我的绩效待办';}
 if(e.kind==='monthly'&&e.cycleId){const report=cycleProgress(s,e.cycleId),items=cyclePendingFor(report,e.recipientId);title=`${month} 绩效待办提醒`;text=`你还有 ${items.length} 项待处理事项：\n`+items.slice(0,8).map(i=>`${i.employee}：${i.step}${i.detail?'（'+i.detail+'）':''}`).join('\n')+(items.length>8?'\n其余事项请进入系统查看。':'');page=e.page;button='处理我的绩效待办';}
 if(e.kind==='cycle_digest'){const report=cycleProgress(s,e.cycleId),unfinished=report.rows.filter(r=>!r.published&&r.participationStatus!=='本月免考');title=`${month} 绩效${e.overdue?'逾期':'进度'}汇总 · 17:00日报`;text=`${e.date}（北京时间）\n参评 ${report.counts.total} 人；已提交 ${report.counts.submitted} 人；评分齐全 ${report.counts.scored} 人；已发布 ${report.counts.completed} 人；流程未完成 ${report.counts.unfinished} 人。\n`+(report.allPublished?'全员考核已完成，正式结果汇总已生成，可进入系统下载。':unfinished.slice(0,8).map(r=>`${r.name}：${r.stage}；当前责任人：${r.responsible||'管理员核对'}`).join('\n'))+(unfinished.length>8?'\n卡片列出前8人，按钮可查看所有员工及完整责任清单。':'')+(report.globalIssues.length?'\n管理员待处理：'+report.globalIssues.join('；'):'');page='reports';button='查看全员进度与汇总表';}
 if(e.kind==='cycle_summary'){title=`${month} ${e.phase==='complete'?'正式结果':'评分'}汇总表已生成`;text=`本月 ${e.total} 人${e.phase==='complete'?'的考核结果均已发布，可下载正式结果汇总表。':'评分已齐，可下载待发布汇总表，核对后再发布正式结果。'}`;page='reports';button='查看并下载汇总表';}
 if(['cycle_summary','cycle_digest'].includes(e.kind)||(e.kind==='monthly'&&e.cycleId))if(text.length>1800)text=text.slice(0,1750)+'\n其余事项及完整责任人请进入系统查看。';
 // 季度考核、转正考核的卡片写明考核名称，不写成“某月”。
 const cyc=s.cycles.find(c=>c.id===(a?.cycleId||e.cycleId)),special=cyc?.regular?'转正考核':a&&isQuarter(a)&&!scoringNudgeKinds.includes(e.kind)?quarterLabel(a.quarter)+'考核':null;
 if(special&&month){const swap=x=>x.split(month).map((part,i)=>i?special+part.replace(/^ ?(工作月份的?|月度|月)?(OKR|绩效考核|绩效|考核)?/,(m,x,y)=>y==='OKR'?' OKR':''):part).join('').replace(/本月/g,'本次').replace(/当月/g,cyc?.regular?'试用期':'本季度');title=swap(title);text=swap(text);}
 const u=new URL(base);u.pathname=u.pathname.replace(/\/+$/,'')+'/';if(month)u.searchParams.set('month',month);if(e.reportId)u.searchParams.set('reportId',e.reportId);if(e.kind==='cycle_digest')u.searchParams.set('reportFilter','all');if(e.kind==='monthly_collaboration'||(e.kind==='score_returned'&&e.target==='collab'))u.searchParams.set('collaborationAssessmentId',a.id);u.searchParams.set('page',page);if(a&&page==='team')u.searchParams.set('assessmentId',a.id);if(['manager_quality','hrbp_quality'].includes(e.kind))u.searchParams.set('focus','quality');if(t&&page!=='team')u.searchParams.set('taskId',t.id);if(e.kind==='result_published'&&a)u.searchParams.set('sheet',a.id);
 if(s.pilotWorkspace){title='【流程试跑】'+title;text+='\n本次为独立流程测试，结果不计入正式绩效。';}
 return {config:{wide_screen_mode:true},header:{template:'green',title:{tag:'plain_text',content:title}},elements:[{tag:'div',text:{tag:'plain_text',content:text}},{tag:'action',actions:[{tag:'button',text:{tag:'plain_text',content:button},type:'primary',url:u.href}]},{tag:'note',elements:[{tag:'plain_text',content:e.kind==='result_published'?'考核结果详情请在绩效系统中查看。':'仅发送待办提示。评分、材料及审批请在绩效系统中完成。'}]}]};
}
