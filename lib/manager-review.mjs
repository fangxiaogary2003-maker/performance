// 下属绩效考评：上级在一张表里完成一个下属的全部考评——工作任务、综合素质、加减分建议，季度考核再加人才建设。
// 各部分沿用原有的单项保存规则；任何一部分不通过，整次都不保存。
import {ensure} from './errors.mjs';
import {monthlyFormSource} from './monthly-form.mjs';
import {hrbpReviewForm} from './hrbp-review.mjs';
import {isQuarter} from './assess-kind.mjs';
import {recordSelfScoreConfirm} from './self-scoring.mjs';
export const managerReviewForm=hrbpReviewForm;
export const managerReviewSource=(s,a)=>monthlyFormSource(s,a,'manager');
export function submitManagerReview(s,u,b,mutate){
 const a=s.assessments.find(a=>a.id===b.id);ensure(a,'考核单不存在',404);ensure(a.managerId===u.id,'仅该员工的直属上级可以填写绩效考评',403);ensure(managerReviewForm(a),'本单请按保留的考评项目逐项填写',409);
 const suggestions=b.suggestions||[];ensure(Array.isArray(suggestions)&&suggestions.length<=10,'加减分建议一次最多10条');
 ensure(b.rating||b.talent||suggestions.length,'没有需要提交的内容');ensure(!b.talent||isQuarter(a),'这张考评表不是季度考核，请刷新后重新填写',409);
 if(b.rating||b.talent)ensure(b.source===managerReviewSource(s,a),'这张考评表的内容已更新，请保留输入并刷新核对',409);
 const next=structuredClone(s),actor=next.people.find(p=>p.id===u.id);
 if(b.rating)mutate(next,actor,'submitMonthlyForm',{id:a.id,kind:'manager',source:b.source,form:{tasks:[],values:b.rating.values,comment:b.rating.comment,...(b.rating.work?{work:b.rating.work}:{})}});
 if(b.rating)recordSelfScoreConfirm(next,next.assessments.find(x=>x.id===a.id),actor,new Date().toISOString());
 if(b.talent)mutate(next,actor,'scoreTalent',{id:a.id,kind:'manager',values:b.talent.values,comment:b.talent.comment});
 for(const item of suggestions)mutate(next,actor,'suggestScoreAdjust',{id:a.id,item});
 Object.assign(s,next);return a.id;
}
