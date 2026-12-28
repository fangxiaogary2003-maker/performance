import {isHrbpOf} from './hrbp-of.mjs';
// 考核表最后的加分项、减分项：由负责该员工的HRBP填写，在绩效总分基础上直接加减。
// 部门负责人（直属上级，或员工所在部门及上级部门的负责人）可以提出建议，HRBP采纳后才计入总分。
// 加分合计、减分合计各不超过10分，总分限制在0—100分；不改变双门槛和红线的判断。
import {ensure} from './errors.mjs';
import {workSheetMonth} from './work-sheet.mjs';
import {hasModuleExemptions} from './module-policy.mjs';
import {assessmentWorkflowReason} from './assessment-eligibility.mjs';
import {inHeadScope} from './department-path.mjs';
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
 if(!isHrbpOf(u,a)||a.employeeId===u.id)return '仅负责该员工的HRBP可以填写加分项、减分项';
 if(a.status!=='active')return '考核已发布或归档，不能修改加分项、减分项';
 return assessmentWorkflowReason(s,a)||null;
}
// 建议：holder 为月度考核单或季度考核单，两者规则相同。
export const pendingSuggestions=h=>(h?.adjustSuggestions||[]).filter(x=>x.status==='pending');
export function suggestProblem(s,u,a){
 if(!adjustApplies(s,a))return adjustProblem(s,u,a);
 if(a.employeeId===u.id||isHrbpOf(u,a)||!(a.managerId===u.id||inHeadScope(s,u,a)))return '仅该员工的直属上级或部门负责人可以建议加减分';
 if(a.status!=='active')return '考核已发布或归档，不能再建议加减分';
 return assessmentWorkflowReason(s,a)||null;
}
export function addSuggestion(h,u,b,at){
 const [item]=normalizeAdjust([b.item]);ensure(pendingSuggestions(h).length<10,'待审核的建议已有10条，请等HRBP审核后再提',409);
 (h.adjustSuggestions||=[]).push({id:crypto.randomUUID(),...item,status:'pending',actorId:u.id,actorName:u.name,at});
}
export function withdrawSuggestion(h,u,b,at){
 const x=(h.adjustSuggestions||[]).find(x=>x.id===b.suggestionId);ensure(x,'建议不存在',404);ensure(x.actorId===u.id,'只能撤回自己提出的建议',403);ensure(x.status==='pending','这条建议已处理，不能撤回',409);
 x.status='withdrawn';x.decidedAt=at;
}
// HRBP保存：items为计入总分的全部条目（采纳的建议带suggestionId，分数可以调整），decisions为本次审核结果。
export function reviewedAdjust(h,u,b,at){
 const decisions=b.decisions??[];ensure(Array.isArray(decisions)&&decisions.length<=20,'审核内容无效');const clean=normalizeAdjust(b.items),list=h.adjustSuggestions||[],seen=new Set(),updates=[];
 for(const d of decisions){
  const x=list.find(x=>x.id===d?.id);ensure(x&&!seen.has(x.id),'建议不存在或重复',404);seen.add(x.id);ensure(x.status==='pending','“'+x.actorName+'”的建议已撤回或已处理，请刷新核对',409);
  const note=typeof d.note==='string'?d.note.trim():'';ensure(note.length<=1000,'审核说明最多1000字');ensure(typeof d.approve==='boolean','请选择采纳或不采纳');ensure(d.approve||note,'不采纳“'+x.actorName+'”的建议时，请填写原因');
  ensure(!d.approve||b.items.some(i=>i.suggestionId===x.id),'采纳的建议须计入加减分',409);updates.push([x,d.approve,note]);
 }
 const used=new Set(),items=clean.map((item,n)=>{const id=b.items[n].suggestionId;if(!id)return item;
  const x=list.find(x=>x.id===id),ok=x&&(x.status==='approved'||updates.some(([y,approve])=>y===x&&approve));ensure(ok&&!used.has(id),'加减分引用的建议未采纳或重复',409);ensure(item.kind===x.kind,'采纳建议时不能把加分改成减分，或把减分改成加分');used.add(id);return {...item,suggestionId:id,suggestedBy:x.actorName};});
 for(const [x,approve,note] of updates)Object.assign(x,{status:approve?'approved':'rejected',note,decidedBy:u.id,decidedByName:u.name,decidedAt:at});
 return {items,actorId:u.id,actorName:u.name,at};
}
export const publicItems=items=>(items||[]).map(({kind,points,reason})=>({kind,points,reason}));
const formOf=(s,b)=>{const a=s.assessments.find(a=>a.id===b.id);ensure(a,'考核单不存在',404);return a;};
export function suggestScoreAdjust(s,u,b,at){const a=formOf(s,b),problem=suggestProblem(s,u,a);ensure(!problem,problem,/^仅/.test(problem||'')?403:409);addSuggestion(a,u,b,at);return a.id;}
export function withdrawScoreSuggestion(s,u,b,at){const a=formOf(s,b);ensure(a.status==='active','考核已发布或归档，不能修改',409);withdrawSuggestion(a,u,b,at);return a.id;}
export function saveScoreAdjust(s,u,b,at){
 const a=formOf(s,b),problem=adjustProblem(s,u,a);ensure(!problem,problem,/^仅负责/.test(problem||'')?403:409);
 ensure((b.expected??null)===(a.scoreAdjust?.at??null),'加分项、减分项刚被更新，请刷新核对后再保存',409);
 const next=reviewedAdjust(a,u,b,at);if(a.scoreAdjust)(a.scoreAdjustHistory||=[]).push(a.scoreAdjust);a.scoreAdjust=next;return a.id;
}
export const pendingSuggestionText=n=>'有'+n+'条加减分建议待HRBP审核';
export const ADJUST_LABEL={plus:'加分',minus:'减分'};
export const adjustRows=x=>[['类别','分数','原因'],...(x?.items?.length?x.items.map(i=>[ADJUST_LABEL[i.kind],(i.kind==='plus'?'+':'-')+i.points,i.reason]):[['无','','']])];
