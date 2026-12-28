// 一个员工可以有多位HRBP：hrbpId 为主责HRBP，coHrbpIds 为共同负责的HRBP。权限相同，任何一位都能设置、评分、确认发布；
// 每个员工只保存一份HRBP评分。
export const hrbpIdsOf=x=>[...new Set([x?.hrbpId,...(x?.coHrbpIds||[])].filter(Boolean))];
export const isHrbpOf=(u,x)=>!!u?.id&&hrbpIdsOf(x).includes(u.id);
export const hrbpKey=x=>JSON.stringify([x?.hrbpId||null,[...(x?.coHrbpIds||[])].sort()]);
export const hrbpNames=(people,x)=>hrbpIdsOf(x).map(id=>(people||[]).find(p=>p.id===id)?.name).filter(Boolean).join('、');
