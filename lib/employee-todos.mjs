import {currentAssessment} from './assessment-eligibility.mjs';
import {workInputsDisabled} from './assessment-scope.mjs';
import {taskSelfComplete} from './task-self.mjs';
import {isMonthlyCollaboration} from './monthly-collaboration.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete,QUALITY_SELF_REASON_POLICY} from './quality-self-review.mjs';
import {FORM_TEMPLATE,reviewersOf} from './form-engine.mjs';
import {sheetWaiting} from './work-sheet.mjs';
import {gateText} from './form-setup-state.mjs';
import {tasksOnly,hasModuleExemptions,allModulesDisabled,moduleEnabled,availableModules,MODULE_LABELS} from './module-policy.mjs';
export function employeeTodo(a,tasks,person){
 if(person.assessmentPaused)return {stage:'paused',title:'本人的绩效考核暂缓',body:'本期无需填写个人绩效；如有指定给你的评分，请到绩效考核工作台处理。'};
 if(!a)return {stage:'none',title:'当前没有需要填写的绩效表',body:'考核单安排后，会在这里显示你的填写事项。'};
 if(a.status!=='active')return {stage:'result',title:a.status==='archived'?'本月绩效已归档':'本月绩效结果已发布',body:allModulesDisabled(a)?'本月免考；可查看本月参评范围及归档记录。':hasModuleExemptions(a)?'本月保留项目分别展示分数，不合成总分。':a.finalScore!=null?`最终得分 ${a.finalScore} 分${a.grade?' · '+a.grade:''}${a.gradeReason?'。'+a.gradeReason:''}`:'可查看本月已提交的内容。'};
 if(allModulesDisabled(a))return {stage:'exempt',title:'本月免考',body:'本月无需填写个人绩效。管理员核对后发布记录；你给其他员工的评分仍需在绩效考核工作台完成。'};
 if(tasksOnly(a))return {stage:'submitted',title:'本期无需填写自评',body:'你的考核只看工作任务，由直属上级填写完成情况并评分。结果发布后可以在这里查看。'};
 if(hasModuleExemptions(a)&&!moduleEnabled(a,'quality')&&!a.setupGate&&!sheetWaiting(a))return {stage:'submitted',title:'本月无需填写核心素质自评',body:`本月保留${availableModules(a).filter(key=>moduleEnabled(a,key)).map(key=>MODULE_LABELS[key]).join('、')}，由相应评分人处理，无需本人提交。`};
 if(a.setupGate)return a.setupGate.state==='unset'&&!a.workSheet&&a.workSheetAccess?.kind==='employee'&&!a.workSheetAccess.problem?{stage:'enter_tasks',title:'请填报工作任务',body:'填写任务事项、权重、交付标准和时效要求。保存后直属上级和HRBP可以同步查看，HRBP确认后再填写完成情况和自评。'}:{stage:'wait_confirm',title:'等待HRBP确认考评表',body:gateText(a.setupGate)+'。'+(a.workSheet&&a.workSheetAccess?.kind==='employee'&&!a.workSheetAccess.problem?'确认前可以修改工作任务，确认后不能再改。':'')};
 if(workInputsDisabled(a)){if(sheetWaiting(a))return {stage:'work_sheet',title:'请填写工作任务考核表',body:a.workSheet.rows[0]?.type==='kpi'?'KPI指标已设置好，请填写每项指标的目标完成情况和自评分。':'HRBP已设置好任务，请填写每项任务的完成情况、实际完成时间和自评分。'};if(a.monthlySubmission?.status==='submitted')return {stage:'submitted',title:'综合素质自评已提交',body:'等待直属上级、HRBP及指定跨部门评分人完成评分。'};if(!qualitySelfReviewComplete(a))return {stage:'quality_self',title:'请填写综合素质自评',body:'六项分别填写0—10分自评分。'+QUALITY_SELF_REASON_POLICY};return {stage:'submit',title:'请提交综合素质自评',body:'提交后通知直属上级与HRBP评分，本次不填写工作事项。'};}
 if(!tasks.length)return {stage:'goals',title:isMonthlyCollaboration(a)?'填写本月工作事项':'先填写本月工作目标',body:isMonthlyCollaboration(a)?'填写工作事项、标准、日期和权重，无需上级确认。':'添加工作任务、交付标准、日期和权重，再由直属上级确认。'};
 if(isMonthlyCollaboration(a)&&a.monthlySubmission?.status!=='submitted'&&Math.abs(tasks.reduce((n,t)=>n+t.weight,0)-100)>0.001)return {stage:'weights',title:'工作事项权重合计须为100%',body:'请编辑工作事项调整权重，填写完成后直接提交整月绩效。'};
 if(!isMonthlyCollaboration(a)&&!a.managerConfirmedAt)return {stage:'wait_goals',title:'等待直属上级确认目标',body:'你可以先核对或补充工作目标，上级确认后再进行本人确认。'};
 if(!isMonthlyCollaboration(a)&&!a.employeeConfirmedAt)return {stage:'confirm',title:'请确认本月工作目标',body:'核对任务、交付标准、日期和权重，确认后填写员工总结与自评。'};
 if(a.monthlySubmission?.status==='submitted')return {stage:'submitted',title:'本月绩效已提交',body:'等待评分；如果绩效表被退回，需要补充的内容会在这里提示。'};
 const remaining=tasks.filter(t=>isMonthlyCollaboration(a)?!taskSelfComplete(t):['planned','returned'].includes(t.status));
 if(remaining.length)return {stage:'tasks',title:`还有 ${remaining.length} 项工作事项需要填写`,body:remaining.some(t=>t.status==='returned')?'请根据退回意见修改员工总结与自评，再提交整月绩效。':'填写并保存员工总结、时效与质量自评。'};
 const missing=qualitySelfReviewRequired(a)?[]:FORM_TEMPLATE.quality.filter(i=>!a.qualityCases?.[i.key]?.trim());
 if(qualitySelfReviewRequired(a)&&!qualitySelfReviewComplete(a))return {stage:'quality_self',title:'请完成核心素质自评和原因',body:'六项分别填写0—10分自评。'+QUALITY_SELF_REASON_POLICY};
 if(missing.length)return {stage:'cases',title:`还需补充 ${missing.length} 项典型事例`,body:'在下方填写当月事例并保存，完成后即可提交整月绩效。'};
 return {stage:'submit',title:'填报已齐，请提交本月绩效',body:a.monthlySubmission?.returnReason?'退回原因：'+a.monthlySubmission.returnReason:qualitySelfReviewRequired(a)?'提交后会自动通知直属上级和HRBP评分。':'提交后会自动通知直属上级评分。'};
}
export function employeeReviewTodos(s,u,cycleId){
 return s.tasks.filter(t=>{const a=s.assessments.find(a=>a.id===t.assessmentId);return a?.cycleId===cycleId&&currentAssessment(s,a)&&!isMonthlyCollaboration(a)&&reviewersOf(t).includes(u.id)&&(t.status==='submitted'||(t.status==='accepted'&&!t.collaborationEvaluations?.['reviewer:'+u.id]));});
}
