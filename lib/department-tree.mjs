// Group rows by 一级部门 → 二级部门 → 员工, from the department path ("一级 > 二级 > 三级").
// People who sit directly in a 一级部门 are listed first under it; a 三级部门 and below stays on the person (subPath).
const zh=(a,b)=>a.localeCompare(b,'zh-CN',{numeric:true});
const byPerson=(a,b)=>Number(a.published)-Number(b.published)||zh(a.name,b.name);
export function deptTree(rows){
 const top=new Map();
 for(const x of rows){
  const parts=String(x.departmentPath||x.department||'').split('>').map(p=>p.trim()).filter(Boolean),l1=parts[0]||'未设置部门',l2=parts[1]||'';
  if(!top.has(l1))top.set(l1,{direct:[],subs:new Map()});const node=top.get(l1);
  if(!l2)node.direct.push(x);else{if(!node.subs.has(l2))node.subs.set(l2,[]);node.subs.get(l2).push({...x,subPath:parts.slice(2).join(' > ')});}
 }
 return [...top].sort(([a],[b])=>zh(a,b)).map(([name,n])=>{const subs=[...n.subs].sort(([a],[b])=>zh(a,b)).map(([name,list])=>({name,list:list.sort(byPerson)}));return {name,direct:n.direct.sort(byPerson),subs,all:[...n.direct,...subs.flatMap(s=>s.list)]};});
}
