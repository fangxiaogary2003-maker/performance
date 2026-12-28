import {isHrbpOf} from './hrbp-of.mjs';
// 归属人员绩效考评：HRBP在一张表里填写工作任务得分、综合素质评分和加减分，一次保存。
// 各部分沿用原有的单项保存规则；任何一部分不通过，整次都不保存。
import {ensure} from './errors.mjs';
import {monthlyFormSource} from './monthly-form.mjs';
import {hrbpOkrSource} from './hrbp-okr-source.mjs';
import {isHrbpOkr} from './assessment-scope.mjs';
import {hasModuleExemptions,moduleEnabled} from './module-policy.mjs';
// 有关闭项目的月份仍按保留的项目逐项填写。
export const hrbpReviewForm=a=>a?.collaborationMode==='monthly'&&isHrbpOkr(a)&&!hasModuleExemptions(a)&&moduleEnabled(a,'quality');
export const hrbpReviewSource=(s,a)=>JSON.stringify([monthlyFormSource(s,a,'hrbp'),hrbpOkrSource(s,a),a.employeeId===a.hrbpId?null:a.scoreAdjust?.at||null,...(a.kind?[a.kind]:[])]);
// 建议的变化不影响已填写的分数，单独比较，避免别人提建议时要求HRBP重填。
export function submitHrbpReview(s,u,b,mutate){
 const a=s.assessments.find(a=>a.id===b.id);ensure(a,'考核单不存在',404);ensure(isHrbpOf(u,a),'仅负责该员工的HRBP可以填写绩效考评',403);ensure(hrbpReviewForm(a),'本单请按保留的考评项目逐项填写',409);
 ensure(a.status==='active','考核已发布或归档，不能修改',409);ensure(b.source===hrbpReviewSource(s,a),'这张考评表的内容已更新，请保留输入并刷新核对',409);
 ensure(b.okr||b.quality||b.adjust,'没有需要保存的内容');
 const next=structuredClone(s),actor=next.people.find(p=>p.id===u.id),target=next.assessments.find(x=>x.id===a.id);
 if(b.okr)mutate(next,actor,'saveHrbpOkr',{id:a.id,source:hrbpOkrSource(next,target),score:b.okr.score,comment:b.okr.comment||''});
 if(b.quality)mutate(next,actor,'submitMonthlyForm',{id:a.id,kind:'hrbp',source:monthlyFormSource(next,target,'hrbp'),form:{tasks:[],values:b.quality.values,comment:b.quality.comment}});
 if(b.adjust)mutate(next,actor,'saveScoreAdjust',{id:a.id,expected:next.assessments.find(x=>x.id===a.id).scoreAdjust?.at??null,items:b.adjust.items,decisions:b.adjust.decisions});
 Object.assign(s,next);return a.id;
}
// 考评表维护中直接填写任务分：原来用考核表的，先移除考核表（内容留在历史中）再录分，一次完成。
export function setDirectScore(s,u,b,mutate){
 const a=s.assessments.find(a=>a.id===b.id);ensure(a,'考核单不存在',404);ensure(isHrbpOf(u,a)&&a.employeeId!==u.id,'不是你负责的员工',403);
 const next=structuredClone(s),actor=next.people.find(p=>p.id===u.id),target=()=>next.assessments.find(x=>x.id===a.id);
 ensure(b.source===hrbpOkrSource(s,a),'工作任务得分的来源刚被更新，请核对后再保存',409);
 if(a.workSheet&&!a.externalOkr)mutate(next,actor,'removeWorkSheet',{id:a.id,version:a.workSheet.version});
 mutate(next,actor,'saveHrbpOkr',{id:a.id,source:hrbpOkrSource(next,target()),score:b.score,comment:b.comment||''});
 Object.assign(s,next);return a.id;
}
