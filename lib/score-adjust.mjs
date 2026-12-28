// 考核表最后的加分项、减分项：仅负责该员工的HRBP填写，不需审批，在绩效总分基础上直接加减。
// 加分合计、减分合计各不超过10分，总分限制在0—100分；不改变双门槛和红线的判断。
import {ensure} from './errors.mjs';
import {workSheetMonth} from './work-sheet.mjs';
import {hasModuleExemptions} from './module-policy.mjs';
import {assessmentWorkflowReason} from './assessment-eligibility.mjs';
export const ADJUST_LIMIT=10;
export const ADJUST_RULE='加分合计最多10分，减分合计最多10分；计入后总分最低0分、最高100分。';
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
const num=v=>typeof v==='number'&&Number.isFinite(v);
export function adjustTotals(items){
 const sum=kind=>round((items||[]).filter(i=>i.kind===kind).reduce((n,i)=>n+(num(i.points)?i.points:0),0));
 return {plus:sum('plus'),minus:sum('minus')};
}
export const clampTotal=v=>Math.min(100,Math.max(0,round(v)));
export const applyAdjust=(total,x)=>total===null||total===undefined?null:clampTotal(total+(x?.plus||0)-(x?.minus||0));
export function normalizeAdjust(items){
 ensure(Array.isArray(items)&&items.length<=20,'加分项、减分项最多20条');
 const out=items.map((i,n)=>{
  const at='第'+(n+1)+'条',kind=i?.kind;ensure(['plus','minus'].includes(kind),at+'：请选择加分或减分');const label=at+(kind==='plus'?'加分':'减分');
  ensure(num(i.points)&&i.points>0&&i.points<=ADJUST_LIMIT,label+'：分数须大于0、不超过10');ensure(Math.abs(i.points*100-Math.round(i.points*100))<1e-6,label+'：分数最多两位小数');
  const reason=typeof i.reason==='string'?i.reason.trim():'';ensure(reason,label+'：请填写原因');ensure(reason.length<=1000,label+'：原因最多1000字');
  return {kind,points:round(i.points),reason};
 });
 const {plus,minus}=adjustTotals(out);ensure(plus<=ADJUST_LIMIT,'加分合计不能超过10分，目前是'+plus+'分');ensure(minus<=ADJUST_LIMIT,'减分合计不能超过10分，目前是'+minus+'分');
 return out;
}
// 月度：与工作任务考核表同一批考核单（2026年12月起，含试用期员工）。关闭了部分项目的月份没有总分，不适用。
export const adjustApplies=(s,a)=>workSheetMonth(s,a)&&!hasModuleExemptions(a);
export function adjustProblem(s,u,a){
 if(!adjustApplies(s,a))return hasModuleExemptions(a)?'本月有关闭的考评项目，不合成总分，不能加减分':'加分项、减分项从2026年12月的考核开始使用';
 if(a.hrbpId!==u.id||a.employeeId===u.id)return '仅负责该员工的HRBP可以填写加分项、减分项';
 if(a.status!=='active')return '考核已发布或归档，不能修改加分项、减分项';
 return assessmentWorkflowReason(s,a)||null;
}
export function saveScoreAdjust(s,u,b,at){
 const a=s.assessments.find(a=>a.id===b.id);ensure(a,'考核单不存在',404);
 const problem=adjustProblem(s,u,a);ensure(!problem,problem,/^仅负责/.test(problem||'')?403:409);
 ensure((b.expected??null)===(a.scoreAdjust?.at??null),'加分项、减分项刚被更新，请刷新核对后再保存',409);
 const items=normalizeAdjust(b.items);
 if(a.scoreAdjust)(a.scoreAdjustHistory||=[]).push(a.scoreAdjust);
 a.scoreAdjust={items,actorId:u.id,actorName:u.name,at};return a.id;
}
export const ADJUST_LABEL={plus:'加分',minus:'减分'};
export const adjustRows=x=>[['类别','分数','原因'],...(x?.items?.length?x.items.map(i=>[ADJUST_LABEL[i.kind],(i.kind==='plus'?'+':'-')+i.points,i.reason]):[['无','','']])];
