// 一个员工可以有多位HRBP：hrbpId 为主责HRBP，coHrbpIds 为共同负责的HRBP。权限相同，任何一位都能设置、评分、确认发布；
// 每个员工只保存一份HRBP评分。
// hrbpSelf：HR负责人的HRBP就是本人，只用于显示归属。本人不能给自己设置、评分或发布，所以不算作可处理的HRBP；
// 综合素质、人才建设全部由直属上级评分，设置、指定评分人、发布由其他管理员代办。
const rawIds=x=>[...new Set([x?.hrbpId,...(x?.coHrbpIds||[])].filter(Boolean))];
export const hrbpIdsOf=x=>x?.hrbpSelf?[]:rawIds(x);
// 本单不需要HRBP评分时，评分规则按“全部由直属上级评分”计算。
export const formRule=(a,rule)=>a?.hrbpSelf&&rule?.weights?{...rule,qualityScorer:'manager_only',weights:{...rule.weights,managerQuality:100,hrQuality:0}}:rule;
export const isHrbpOf=(u,x)=>!!u?.id&&hrbpIdsOf(x).includes(u.id);
export const hrbpKey=x=>JSON.stringify([x?.hrbpId||null,[...(x?.coHrbpIds||[])].sort(),...(x?.hrbpSelf?['self']:[])]);
export const hrbpNames=(people,x)=>rawIds(x).map(id=>(people||[]).find(p=>p.id===id)?.name).filter(Boolean).join('、');
// 考评表维护：管理员可以代HRBP设置工作任务（不含本人），与代为提交确认一致。只能设置任务，不能填写或清除评分。
export const isFormStandIn=(u,a)=>!!a&&!!u?.roles?.includes('admin')&&a.employeeId!==u.id&&!isHrbpOf(u,a);
export function formSetProblem(u,a){
 if(isHrbpOf(u,a)&&a.employeeId!==u.id)return null;if(!isFormStandIn(u,a))return '不是你负责的员工';
 return a.hrbpOkrEvaluation||(a.workSheet?.rows||[]).some(r=>[r.managerTimeliness,r.managerQuality,r.managerScore].some(v=>v!=null))?'工作任务已有评分，请由该员工的HRBP修改':null;
}
