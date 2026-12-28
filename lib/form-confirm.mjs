// 考评表维护：名单里直接选择录入方式和指标类型，维护好后按人员或按部门提交确认。
// 确认只记录“这张考评表已核对”，不影响员工自评和评分；确认后设置有变化，自动变为待重新确认。
import {ensure} from './errors.mjs';
import {isHrbpOf} from './hrbp-of.mjs';
import {canManageRoster} from './cycle-roster.mjs';
import {assessmentWorkflowReason} from './assessment-eligibility.mjs';
import {isHrbpOkr} from './assessment-scope.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {KIND_FROM} from './assess-kind.mjs';
import {SHEET_WAYS,SHEET_TYPES} from './work-sheet.mjs';
import {keyOf,setupProblem} from './form-setup-state.mjs';
const formOf=(s,id)=>{const a=s.assessments.find(a=>a.id===id);ensure(a,'考核单不存在',404);return a;};
const monthOf=(s,a)=>s.cycles.find(c=>c.id===a.cycleId)?.month||'';
// 只记住选择，不写任何任务内容；已有考核表或分数的，要在“设置”里更换。
export function setFormPlan(s,u,b){
 const a=formOf(s,b.id);ensure(isHrbpOf(u,a)&&a.employeeId!==u.id,'不是你负责的员工',403);
 ensure(b.way!==undefined||b.type!==undefined,'没有需要保存的选择');ensure(b.way===undefined||(SHEET_WAYS.includes(b.way)&&b.way!=='direct'),'请选择工作任务录入方式');ensure(b.type===undefined||Object.hasOwn(SHEET_TYPES,b.type),'请选择指标类型');
 ensure(a.status==='active','考核已发布或归档，不能修改',409);ensure(monthOf(s,a)>=KIND_FROM,'2026年12月起的考核才能选择',409);const issue=assessmentWorkflowReason(s,a);ensure(!issue,issue,409);
 ensure(isHrbpOkr(a)&&moduleEnabled(a,'okr'),'本期工作任务考评已关闭',409);ensure(!a.externalOkr,'工作任务得分已由多维表格同步',409);
 ensure(!a.workSheet&&!a.hrbpOkrEvaluation,a.employeeName+'已设置工作任务，请点“设置”更换',409);
 if(b.way!==undefined)delete a.directScore;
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
 for(const a of forms)a.formConfirm={key:keyOf(a),by:u.id,byName:u.name,at};
 return forms.map(a=>a.id).join(',');
}
