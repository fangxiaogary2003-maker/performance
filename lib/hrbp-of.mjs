// 一个员工可以有多位HRBP：hrbpId 为主责HRBP，coHrbpIds 为共同负责的HRBP。权限相同，任何一位都能设置、评分、确认发布；
// 每个员工只保存一份HRBP评分。
export const hrbpIdsOf=x=>[...new Set([x?.hrbpId,...(x?.coHrbpIds||[])].filter(Boolean))];
export const isHrbpOf=(u,x)=>!!u?.id&&hrbpIdsOf(x).includes(u.id);
export const hrbpKey=x=>JSON.stringify([x?.hrbpId||null,[...(x?.coHrbpIds||[])].sort()]);
export const hrbpNames=(people,x)=>hrbpIdsOf(x).map(id=>(people||[]).find(p=>p.id===id)?.name).filter(Boolean).join('、');
// 考评表维护：管理员可以代HRBP设置工作任务（不含本人），与代为提交确认一致。只能设置任务，不能填写或清除评分。
export const isFormStandIn=(u,a)=>!!a&&!!u?.roles?.includes('admin')&&a.employeeId!==u.id&&!isHrbpOf(u,a);
export function formSetProblem(u,a){
 if(isHrbpOf(u,a)&&a.employeeId!==u.id)return null;if(!isFormStandIn(u,a))return '不是你负责的员工';
 return a.hrbpOkrEvaluation||(a.workSheet?.rows||[]).some(r=>[r.managerTimeliness,r.managerQuality,r.managerScore].some(v=>v!=null))?'工作任务已有评分，请由该员工的HRBP修改':null;
}
