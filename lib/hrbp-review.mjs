import {isHrbpOf,formSetProblem} from './hrbp-of.mjs';
import {isQuarter} from './assess-kind.mjs';
// 归属人员绩效考评：HRBP在一张表里填写工作任务得分、综合素质评分和加减分（季度考核再加人才建设），一次保存。
// 各部分沿用原有的单项保存规则；任何一部分不通过，整次都不保存。
import {ensure} from './errors.mjs';
import {monthlyFormSource} from './monthly-form.mjs';
import {hrbpOkrSource} from './hrbp-okr-source.mjs';
import {isHrbpOkr} from './assessment-scope.mjs';
import {assessmentWorkflowReason} from './assessment-eligibility.mjs';
import {hasModuleExemptions,moduleEnabled} from './module-policy.mjs';
// 有关闭项目的月份仍按保留的项目逐项填写。
export const hrbpReviewForm=a=>a?.collaborationMode==='monthly'&&isHrbpOkr(a)&&!hasModuleExemptions(a)&&moduleEnabled(a,'quality');
export const hrbpReviewSource=(s,a)=>JSON.stringify([monthlyFormSource(s,a,'hrbp'),hrbpOkrSource(s,a),a.employeeId===a.hrbpId?null:a.scoreAdjust?.at||null,...(a.kind?[a.kind]:[])]);
// 建议的变化不影响已填写的分数，单独比较，避免别人提建议时要求HRBP重填。
export function submitHrbpReview(s,u,b,mutate){
 const a=s.assessments.find(a=>a.id===b.id);ensure(a,'考核单不存在',404);ensure(isHrbpOf(u,a),'仅负责该员工的HRBP可以填写绩效考评',403);ensure(hrbpReviewForm(a),'本单请按保留的考评项目逐项填写',409);
 ensure(a.status==='active','考核已发布或归档，不能修改',409);ensure(b.source===hrbpReviewSource(s,a),'这张考评表的内容已更新，请保留输入并刷新核对',409);
 ensure(b.okr||b.quality||b.talent||b.adjust,'没有需要保存的内容');ensure(!b.talent||isQuarter(a),'这张考评表不是季度考核，请刷新后重新填写',409);
 const next=structuredClone(s),actor=next.people.find(p=>p.id===u.id),target=next.assessments.find(x=>x.id===a.id);
 if(b.okr)mutate(next,actor,'saveHrbpOkr',{id:a.id,source:hrbpOkrSource(next,target),score:b.okr.score,comment:b.okr.comment||''});
 if(b.quality)mutate(next,actor,'submitMonthlyForm',{id:a.id,kind:'hrbp',source:monthlyFormSource(next,target,'hrbp'),form:{tasks:[],values:b.quality.values,comment:b.quality.comment}});
 if(b.talent)mutate(next,actor,'scoreTalent',{id:a.id,kind:'hrbp',values:b.talent.values,comment:b.talent.comment});
 if(b.adjust)mutate(next,actor,'saveScoreAdjust',{id:a.id,expected:next.assessments.find(x=>x.id===a.id).scoreAdjust?.at??null,items:b.adjust.items,decisions:b.adjust.decisions});
 Object.assign(s,next);return a.id;
}
// 考评表维护中选择“直接填写任务分”：只定方式，分数在考评任务中填写（也可以同时带上分数）。
// 原来用考核表的，先移除考核表（内容留在历史中）；off 取消选择，员工、上级又可以录入任务。
export const DIRECT_SELF='该员工的HRBP是本人，不能由HRBP直接填分，请录入工作任务，由直属上级评分';
export function setDirectScore(s,u,b,mutate,at=new Date().toISOString()){
 // 批量选择：只处理还没有设置来源的员工，不动已有考核表和分数。
 if(Array.isArray(b.ids)){
  ensure(b.ids.length>0&&b.ids.length<=500&&new Set(b.ids).size===b.ids.length,'请选择员工');const all=structuredClone(s);
  for(const id of b.ids){const x=all.assessments.find(x=>x.id===id);ensure(x&&!x.workSheet&&!x.hrbpOkrEvaluation,(x?.employeeName||'所选员工')+'已设置工作任务，请刷新后逐个修改',409);setDirectScore(all,u,{id,source:hrbpOkrSource(all,x)},mutate,at);}
  Object.assign(s,all);return b.ids.join(',');
 }
 const a=s.assessments.find(a=>a.id===b.id);ensure(a,'考核单不存在',404);const problem=formSetProblem(u,a);ensure(!problem,problem,problem==='不是你负责的员工'?403:409);ensure(!a.hrbpSelf,DIRECT_SELF,409);
 const next=structuredClone(s),actor=next.people.find(p=>p.id===u.id),target=()=>next.assessments.find(x=>x.id===a.id);
 ensure(b.source===hrbpOkrSource(s,a),'工作任务得分的来源刚被更新，请核对后再保存',409);
 const score=b.score??null;
 if(score===null){
  ensure(a.status==='active','考核已发布或归档，不能修改',409);const issue=assessmentWorkflowReason(s,a);ensure(!issue,issue,409);
  ensure(isHrbpOkr(a)&&moduleEnabled(a,'okr'),'本期工作任务考评已关闭',409);ensure(!a.externalOkr,'工作任务得分已由多维表格同步',409);
 }
 if(b.off){ensure(score===null&&a.directScore&&!a.hrbpOkrEvaluation,'已填写任务分，请改用考核表或修改分数',409);delete target().directScore;delete target().formConfirm;Object.assign(s,next);return a.id;}
 if(a.workSheet&&!a.externalOkr)mutate(next,actor,'removeWorkSheet',{id:a.id,version:a.workSheet.version});
 target().directScore={by:u.id,byName:u.name,at};
 if(score===null){const e=target().hrbpOkrEvaluation;if(e)delete e.linkId;}
 else mutate(next,actor,'saveHrbpOkr',{id:a.id,source:hrbpOkrSource(next,target()),score:b.score,comment:b.comment||''});
 Object.assign(s,next);return a.id;
}
