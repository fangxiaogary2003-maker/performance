import {ensure} from './errors.mjs';
import {hrbpIdsOf,hrbpKey} from './hrbp-of.mjs';
export function departmentLineage(id,departments){
 const byId=new Map(departments.map(d=>[d.open_department_id||d.id,d])),ids=[],names=[],seen=new Set();
 while(id&&id!=='0'){ensure(!seen.has(id),'部门组织树存在循环',409);seen.add(id);ids.push(id);const d=byId.get(id);if(!d)break;names.push(d.name);id=d.parent_department_id||d.parent||null;}
 return {ids,path:names.reverse().join(' > ')};
}
export function hrbpForPerson(s,p){
 const rules=s.hrbpRules||[],path=p.departmentPathIds?.length?p.departmentPathIds:p.departmentId?[p.departmentId]:[];
 for(const departmentId of path){const matches=rules.filter(r=>r.departmentId===departmentId);ensure(new Set(matches.map(hrbpKey)).size<=1,'同一部门存在不同HRBP规则，请管理员核对',409);
  if(matches.length){
   // 一个部门可设多位HRBP：第一位有效的为主责，其余共同负责。HRBP本人的考核由其他HRBP负责。
   const valid=hrbpIdsOf(matches[0]).map(id=>s.people.find(x=>x.id===id&&x.active&&x.roles.includes('hrbp'))).filter(Boolean),usable=valid.filter(x=>x.id!==p.id||(x.id===matches[0].hrbpId&&matches[0].allowSelfReview===true)),target=usable[0];
   if(!valid.length)return {hrbpId:null,issue:'负责HRBP不存在、停用或缺少角色'};
   if(!target)return {hrbpId:null,issue:'HRBP本人兼任规则尚未明确'};
   const co=usable.slice(1).map(x=>x.id);
   return {hrbpId:target.id,...(co.length?{coHrbpIds:co}:{}),ruleDepartmentId:departmentId,ruleDepartmentName:matches[0].departmentName||null,selfReviewAuthorized:target.id===p.id&&matches[0].allowSelfReview===true};
  }
 }
 return {hrbpId:null,issue:'所属部门尚未配置HRBP规则'};
}
export function applyHrbpRules(s,{force=false}={}){
 const counts={},pending=[],setCo=(p,ids)=>{if(ids?.length)p.coHrbpIds=ids;else delete p.coHrbpIds;},count=p=>{for(const id of hrbpIdsOf(p))counts[id]=(counts[id]||0)+1;};
 for(const p of s.people.filter(p=>p.active)){
  const manual=p.hrbpAssignmentSource==='manual'||(!p.hrbpAssignmentSource&&p.hrbpId);
  if(manual&&!force){const live=id=>s.people.find(x=>x.id===id&&x.active&&x.roles.includes('hrbp')),co=(p.coHrbpIds||[]).filter(id=>id!==p.id&&live(id));let target=live(p.hrbpId);if(!target&&co.length){p.hrbpId=co.shift();target=live(p.hrbpId);}setCo(p,co);if(target&&(target.id!==p.id||p.hrbpSelfReviewAuthorized===true)){count(p);p.hrbpIssue=null;continue;}p.hrbpId=null;setCo(p,null);p.hrbpSelfReviewAuthorized=false;p.hrbpIssue='员工例外HRBP已失效，请核对';pending.push({id:p.id,issue:p.hrbpIssue});continue;}
  const resolved=hrbpForPerson(s,p);p.hrbpId=resolved.hrbpId;setCo(p,resolved.coHrbpIds);p.hrbpAssignmentSource='department_rule';p.hrbpIssue=resolved.issue||null;p.hrbpRuleDepartmentId=resolved.ruleDepartmentId||null;p.hrbpRuleDepartmentName=resolved.ruleDepartmentName||null;p.hrbpSelfReviewAuthorized=resolved.selfReviewAuthorized===true;
  if(p.hrbpId)count(p);else pending.push({id:p.id,issue:p.hrbpIssue});
 }
 return {counts,pending};
}
