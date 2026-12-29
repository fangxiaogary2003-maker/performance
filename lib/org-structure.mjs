import {ensure} from './errors.mjs';
import {isHrbpOf,hrbpIdsOf,hrbpKey,hrbpNames} from './hrbp-of.mjs';
import {applyHrbpRules} from './hrbp-routing.mjs';
import {syncActiveAssessments,syncOutOfDateAssessments} from './person-relations.mjs';
import {personDepartments,departmentHeadId,inHeadScope} from './department-path.mjs';
export {personDepartments,departmentHeadId,inHeadScope};
// Department structure follows the Feishu department tree carried on each person (departmentPathIds / departmentPath).
// Admins and a department's HRBP set the department head and HRBP. A head becomes the default direct manager of the
// department's members (nearest head up the tree); manual managers win. Department HRBPs are stored as HRBP rules.
const LEVELS=['一级部门','二级部门','三级部门'];
export const levelName=level=>LEVELS[level-1]||`${level}级部门`;
const isAdmin=u=>!!u?.roles?.includes('admin');
const settings=s=>s.departmentSettings||[];
export function departmentTree(s){
 const nodes=new Map();
 for(const p of s.people.filter(p=>p.active)){
  const chain=personDepartments(p);
  chain.forEach((d,i)=>{let n=nodes.get(d.id);if(!n){n={id:d.id,name:d.name,parentId:i?chain[i-1].id:null,level:i+1,directIds:[],memberIds:[]};nodes.set(d.id,n);}if(!n.name&&d.name)n.name=d.name;n.memberIds.push(p.id);if(i===chain.length-1)n.directIds.push(p.id);});
 }
 return nodes;
}
const ruleFor=(s,id)=>(s.hrbpRules||[]).find(r=>r.departmentId===id)||null;
// HRBP in effect for a department: its own rule or the nearest ancestor's.
export function effectiveDepartmentHrbp(s,nodes,id){
 for(let n=nodes.get(id);n;n=nodes.get(n.parentId)){const r=ruleFor(s,n.id);if(r)return {hrbpId:r.hrbpId,coHrbpIds:r.coHrbpIds||[],departmentId:n.id,inherited:n.id!==id};}
 return null;
}
export function canManageDepartment(s,u,nodes,id){
 if(s.pilotWorkspace||!nodes.has(id))return false;
 if(isAdmin(u))return true;
 if(!u.roles?.includes('hrbp'))return false;
 const eff=effectiveDepartmentHrbp(s,nodes,id);
 if(eff)return isHrbpOf(u,eff);
 // 没有部门HRBP规则时，须负责该部门（含下级部门）的全部在职人员。
 return nodes.get(id).memberIds.every(pid=>isHrbpOf(u,s.people.find(p=>p.id===pid)));
}
export const orgMaintainer=(s,u)=>!s.pilotWorkspace&&(isAdmin(u)||!!u.roles?.includes('hrbp'));
// Point every non-manual member's direct manager at the nearest department head; returns {personId:oldManagerId} of changes.
export function applyDepartmentHeads(s){
 const changed={};
 for(const p of s.people.filter(p=>p.active&&p.managerAssignmentSource!=='manual')){
  const old=p.managerId||null;let head=null;
  for(const d of personDepartments(p).reverse()){const h=departmentHeadId(s,d.id);if(h&&h!==p.id&&s.people.some(x=>x.id===h&&x.active)){head=h;break;}}
  if(head){p.managerId=head;p.managerAssignmentSource='department_head';const m=s.people.find(x=>x.id===head);if(!m.roles.includes('manager'))m.roles.push('manager');}
  else if(p.managerAssignmentSource==='department_head'){p.managerId=p.feishuManagerId!==undefined?p.feishuManagerId:p.managerId;delete p.managerAssignmentSource;}
  if((p.managerId||null)!==old)changed[p.id]=old;
 }
 return changed;
}
// HRBP的设置不能影响本人：不能把自己设为部门负责人，也不能改变本人的直属上级或HRBP。
const SELF_LIMIT='请由管理员设置';
function selfProblem(s,u,change){
 const copy={...s,people:structuredClone(s.people),departmentSettings:[...settings(s)],hrbpRules:[...(s.hrbpRules||[])]};change(copy);
 const was=s.people.find(p=>p.id===u.id),now=copy.people.find(p=>p.id===u.id);
 return (was?.managerId||null)!==(now?.managerId||null)?'这项设置会改变你本人的直属上级，'+SELF_LIMIT:hrbpKey(was)!==hrbpKey(now)?'这项设置会改变你本人的HRBP，'+SELF_LIMIT:'';
}
export function setDepartment(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不调整组织架构',403);
 const nodes=departmentTree(s),node=nodes.get(b.departmentId);ensure(node,'部门不存在或已无在职人员',404);
 ensure(canManageDepartment(s,u,nodes,node.id),'仅管理员或该部门的HRBP可以设置部门负责人和HRBP；部门没有设置HRBP时，须负责部门全部人员',403);
 const headId=typeof b.headId==='string'&&b.headId?b.headId:null,chosen=[...new Set((Array.isArray(b.hrbpIds)?b.hrbpIds:[b.hrbpId]).filter(x=>typeof x==='string'&&x))],hrbpId=chosen[0]||null,coHrbpIds=chosen.slice(1);ensure(chosen.length<=10,'一个部门最多设置10位HRBP');
 if(headId)ensure(s.people.some(p=>p.id===headId&&p.active),'部门负责人不存在或已停用');
 for(const id of chosen)ensure(s.people.some(p=>p.id===id&&p.active&&p.roles.includes('hrbp')),'所选HRBP不存在、已停用或没有HRBP角色');
 const note=typeof b.note==='string'?b.note.trim().slice(0,500):'';
 const oldRule=ruleFor(s,node.id),oldHead=departmentHeadId(s,node.id);
 ensure(headId!==oldHead||hrbpKey({hrbpId,coHrbpIds})!==hrbpKey(oldRule),'部门负责人和HRBP没有变化');
 const before=new Map(s.people.map(p=>[p.id,{oldManagerId:p.managerId||null,oldHrbpId:p.hrbpId||null}]));
 const change=s=>{
 s.departmentSettings=settings(s).filter(d=>d.departmentId!==node.id);
 if(headId)s.departmentSettings.push({departmentId:node.id,departmentName:node.name,headId,actorId:u.id,at});
 s.hrbpRules=(s.hrbpRules||[]).filter(r=>r.departmentId!==node.id);
 if(hrbpId)s.hrbpRules.push({departmentId:node.id,departmentName:node.name,hrbpId,...(coHrbpIds.length?{coHrbpIds}:{}),...(oldRule?.hrbpId===hrbpId&&oldRule.allowSelfReview?{allowSelfReview:true}:{}),source:'org_structure',actorId:u.id,at});
 applyDepartmentHeads(s);if(s.hrbpRules.length)applyHrbpRules(s);
 };
 if(!isAdmin(u)){ensure(headId!==u.id||headId===oldHead,'不能把自己设为部门负责人，'+SELF_LIMIT,403);const problem=selfProblem(s,u,change);ensure(!problem,problem,403);}
 change(s);
 (s.departmentHistory||=[]).push({departmentId:node.id,departmentName:node.name,oldHeadId:oldHead,newHeadId:headId,oldHrbpId:oldRule?.hrbpId||null,newHrbpId:hrbpId,...(coHrbpIds.length||oldRule?.coHrbpIds?.length?{oldHrbpIds:hrbpIdsOf(oldRule),newHrbpIds:chosen}:{}),note,actorId:u.id,actorName:u.name,at});
 const reason=note||`架构管理：${node.name} 设置部门负责人 / HRBP`,targets=[node.id];
 for(const p of s.people){const prior=before.get(p.id);if(prior&&((p.managerId||null)!==prior.oldManagerId||(p.hrbpId||null)!==prior.oldHrbpId))targets.push(...syncActiveAssessments(s,u,p,prior,reason,at));}
 // Also repair forms in this department that still point at an earlier 直属上级 / HRBP.
 targets.push(...syncOutOfDateAssessments(s,u,reason,at,'org_structure',s.people.filter(p=>p.departmentId===node.id||(p.departmentPathIds||[]).includes(node.id))));
 return {target:[...new Set(targets)].join(',')};
}
export function orgMutate(s,u,action,b,at){return action==='setDepartment'?setDepartment(s,u,b,at):null;}
export function orgView(s,u){
 if(!orgMaintainer(s,u))return null;
 const nodes=departmentTree(s),name=id=>s.people.find(p=>p.id===id)?.name||null;
 const departments=[...nodes.values()].map(n=>{const rule=ruleFor(s,n.id),eff=effectiveDepartmentHrbp(s,nodes,n.id),head=departmentHeadId(s,n.id);
  return {id:n.id,name:n.name,parentId:n.parentId,level:n.level,levelName:levelName(n.level),memberCount:n.memberIds.length,directCount:n.directIds.length,
   headId:head,headName:name(head),hrbpId:rule?.hrbpId||null,hrbpIds:hrbpIdsOf(rule),hrbpName:hrbpNames(s.people,rule)||null,effectiveHrbpId:eff?.hrbpId||null,effectiveHrbpName:hrbpNames(s.people,eff)||null,hrbpInherited:!!eff?.inherited,canManage:canManageDepartment(s,u,nodes,n.id)};});
 const brief=p=>({id:p.id,name:p.name,dept:p.dept});
 return {departments,candidates:{heads:s.people.filter(p=>p.active).map(brief),hrbps:s.people.filter(p=>p.active&&p.roles.includes('hrbp')).map(brief)}};
}
