// 考评表维护：名单里直接选择录入方式和指标类型，维护好后按人员或按部门提交确认。
// 工作任务考评项设置好才能确认；确认后员工才能填写自评。确认后设置有变化，自动变为待重新确认。
import {ensure} from './errors.mjs';
import {formSetProblem} from './hrbp-of.mjs';
import {canManageRoster} from './cycle-roster.mjs';
import {assessmentWorkflowReason} from './assessment-eligibility.mjs';
import {isHrbpOkr} from './assessment-scope.mjs';
import {moduleEnabled,tasksOnly} from './module-policy.mjs';
import {KIND_FROM} from './assess-kind.mjs';
import {SHEET_WAYS,SHEET_TYPES,sheetWaiting,managerSheetPending} from './work-sheet.mjs';
import {keyOf,setupProblem} from './form-setup-state.mjs';
import {addMessageEvent} from './app-events.mjs';
const formOf=(s,id)=>{const a=s.assessments.find(a=>a.id===id);ensure(a,'考核单不存在',404);return a;};
const monthOf=(s,a)=>s.cycles.find(c=>c.id===a.cycleId)?.month||'';
// 只记住选择，不写任何任务内容；已有考核表或分数的，要在“设置”里更换。
export function setFormPlan(s,u,b){
 const a=formOf(s,b.id);const problem=formSetProblem(u,a);ensure(!problem,problem,problem==='不是你负责的员工'?403:409);
 ensure(b.way!==undefined||b.type!==undefined,'没有需要保存的选择');ensure(b.way===undefined||(SHEET_WAYS.includes(b.way)&&b.way!=='direct'),'请选择工作任务录入方式');ensure(b.type===undefined||Object.hasOwn(SHEET_TYPES,b.type),'请选择指标类型');
 ensure(a.status==='active','考核已发布或归档，不能修改',409);ensure(monthOf(s,a)>=KIND_FROM,'2026年12月起的考核才能选择',409);const issue=assessmentWorkflowReason(s,a);ensure(!issue,issue,409);
 ensure(isHrbpOkr(a)&&moduleEnabled(a,'okr'),'本期工作任务考评已关闭',409);ensure(!a.externalOkr,'工作任务得分已由多维表格同步',409);
 ensure(!a.workSheet&&!a.hrbpOkrEvaluation,a.employeeName+'已设置工作任务，请点“设置”更换',409);
 ensure(b.type===undefined||!tasksOnly(a),'产线员工使用产线员工考核表，不用选择指标类型',409);
 if(b.way!==undefined&&a.directScore){delete a.directScore;delete a.formConfirm;}
 a.formPlan={...a.formPlan,...(b.way!==undefined?{way:b.way}:{}),...(b.type!==undefined?{type:b.type}:{})};return a.id;
}
// items: [{id,key}]，key 是页面上看到的设置；任意一人不符合，整次都不提交。
export function confirmForms(s,u,b,at){
 const items=Array.isArray(b.items)?b.items:[];ensure(items.length>0&&items.length<=500&&new Set(items.map(i=>i?.id)).size===items.length,'请选择要确认的员工');
 const forms=items.map(i=>{
  const a=formOf(s,i.id);ensure(canManageRoster(s,u,a.cycleId,a.employeeId),a.employeeId===u.id?'不能确认本人的考评表':'仅管理员或该员工的HRBP可以提交维护确认：'+a.employeeName,403);
  ensure(a.status==='active',a.employeeName+'的结果已发布，无需确认',409);ensure(monthOf(s,a)>=KIND_FROM,'2026年12月起的考核才需要维护确认',409);
  const problem=setupProblem(a);ensure(!problem,a.employeeName+'：'+problem,409);ensure(i.key===keyOf(a),a.employeeName+'的考评表刚被修改，请核对后再确认',409);return a;
 });
 for(const a of forms){
  a.formConfirm={key:keyOf(a),by:u.id,byName:u.name,at};
  // 跨部门评分同时开始；评分轮次沿用到员工提交之后，已评的分不用重评。上级和HRBP等员工提交自评后再评。
  if(moduleEnabled(a,'collaboration')&&!a.crossStartedAt){a.moduleWorkflowId||=a.monthlySubmission?.id||crypto.randomUUID();a.crossStartedAt=at;}
  // 产线员工不用自评：确认后直接通知直属上级填写完成情况并评分。
  if(tasksOnly(a)&&managerSheetPending(a))addMessageEvent(s,{id:'production_ready:'+a.id+':'+a.formConfirm.key,kind:'manager_submission',assessmentId:a.id,recipientId:a.managerId,extra:{moduleVersion:a.moduleParticipationVersion||0}});
  // 通知员工可以填写了；已提交的、没有内容要填的不通知。
  if(a.monthlySubmission?.status!=='submitted'&&(moduleEnabled(a,'quality')||sheetWaiting(a)))addMessageEvent(s,{id:'form_confirmed:'+a.id+':'+a.formConfirm.key,kind:'form_confirmed',assessmentId:a.id,recipientId:a.employeeId});
 }
 return forms.map(a=>a.id).join(',');
}
