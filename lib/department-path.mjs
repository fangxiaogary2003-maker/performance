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
// Department heads read results of their department and every department below it.
export function inHeadScope(s,u,target){
 const heads=(s.departmentSettings||[]).filter(d=>d.headId===u.id).map(d=>d.departmentId);if(!heads.length||!target)return false;
 const person=s.people.find(p=>p.id===(target.employeeId||target.id));
 const ids=personDepartments(target.departmentPathIds?.length?target:person||target).map(d=>d.id);
 return heads.some(id=>ids.includes(id));
}
