// Dependency-free department helpers shared by read scopes and the org structure module.
// Departments of a person from the top level down to their own department.
export function personDepartments(p){
 const names=typeof p?.departmentPath==='string'?p.departmentPath.split(' > ').map(x=>x.trim()).filter(Boolean):[];
 const ids=Array.isArray(p?.departmentPathIds)?[...p.departmentPathIds].reverse():[];
 if(ids.length){const offset=Math.max(0,ids.length-names.length);return ids.map((id,i)=>({id,name:names[i-offset]||(i===ids.length-1?p.dept:'')||id}));}
 const chain=names.length?names:(p?.dept?[p.dept]:[]);
 return chain.map((name,i)=>({id:'path:'+chain.slice(0,i+1).join(' > '),name}));
}
export const departmentHeadId=(s,id)=>(s.departmentSettings||[]).find(d=>d.departmentId===id)?.headId||null;
// 本人的上级、上级的上级……（按当前人员资料）。部门范围内的权限都不包括这些人。
export function superiorsOf(s,u){
 const ids=new Set(),boss=id=>s.people.find(p=>p.id===id)?.managerId;for(let id=boss(u.id);id&&id!==u.id&&!ids.has(id);id=boss(id))ids.add(id);return ids;
}
// 某人是否在 u 之下：直接下属，或下属的下属。
export function reportsTo(s,u,id){const superiors=superiorsOf(s,{id});return id!==u.id&&superiors.has(u.id)&&!superiorsOf(s,u).has(id);}
// Department heads read results of their department and every department below it, except their own superiors.
export function inHeadScope(s,u,target){
 const heads=(s.departmentSettings||[]).filter(d=>d.headId===u.id).map(d=>d.departmentId);if(!heads.length||!target)return false;
 const person=s.people.find(p=>p.id===(target.employeeId||target.id));
 const ids=personDepartments(target.departmentPathIds?.length?target:person||target).map(d=>d.id);
 return heads.some(id=>ids.includes(id))&&!superiorsOf(s,u).has(target.employeeId||target.id);
}
