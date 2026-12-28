// 下属绩效考评：上级在一张表里完成一个下属的全部考评——工作任务、综合素质、加减分建议，以及季度末月份的季度考核。
// 各部分沿用原有的单项保存规则；任何一部分不通过，整次都不保存。
import {ensure} from './errors.mjs';
import {monthlyFormSource} from './monthly-form.mjs';
import {hrbpReviewForm} from './hrbp-review.mjs';
import {quarterMonths} from './quarter-review.mjs';
export const managerReviewForm=hrbpReviewForm;
export const managerReviewSource=(s,a)=>monthlyFormSource(s,a,'manager');
// 季度考核放在该季度最后一个月的考评表里（如第四季度放在12月）；其他情况仍在“季度考核”页面评分。
export function quarterForForm(data,a){
 if(!managerReviewForm(a))return null;const month=data.cycles.find(c=>c.id===a.cycleId)?.month;
 return (data.quarter?.reviews||[]).find(r=>!r.own&&r.employeeId===a.employeeId&&quarterMonths(r.quarter).at(-1)===month&&(r.canScore||r.status==='published'))||null;
}
export function submitManagerReview(s,u,b,mutate){
 const a=s.assessments.find(a=>a.id===b.id);ensure(a,'考核单不存在',404);ensure(a.managerId===u.id,'仅该员工的直属上级可以填写绩效考评',403);ensure(managerReviewForm(a),'本单请按保留的考评项目逐项填写',409);
 const suggestions=b.suggestions||[],q=b.quarter;ensure(Array.isArray(suggestions)&&suggestions.length<=10&&(!q?.suggestions||(Array.isArray(q.suggestions)&&q.suggestions.length<=10)),'加减分建议一次最多10条');
 ensure(b.rating||suggestions.length||q?.scores||q?.suggestions?.length,'没有需要提交的内容');
 if(q){const r=(s.quarterReviews||[]).find(r=>r.id===q.id),month=s.cycles.find(c=>c.id===a.cycleId)?.month;ensure(r&&r.employeeId===a.employeeId&&quarterMonths(r.quarter).at(-1)===month,'季度考核单与当前员工或月份不一致',409);}
 const next=structuredClone(s),actor=next.people.find(p=>p.id===u.id);
 if(b.rating){ensure(b.source===managerReviewSource(s,a),'这张考评表的内容已更新，请保留输入并刷新核对',409);mutate(next,actor,'submitMonthlyForm',{id:a.id,kind:'manager',source:b.source,form:{tasks:[],values:b.rating.values,comment:b.rating.comment,...(b.rating.work?{work:b.rating.work}:{})}});}
 for(const item of suggestions)mutate(next,actor,'suggestScoreAdjust',{id:a.id,item});
 if(q?.scores)mutate(next,actor,'scoreQuarterManager',{id:q.id,scores:q.scores,notes:q.notes,expected:q.expected});
 for(const item of q?.suggestions||[])mutate(next,actor,'suggestQuarterAdjust',{id:q.id,item});
 Object.assign(s,next);return a.id;
}
