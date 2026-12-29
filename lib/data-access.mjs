import {isHrbpOf} from './hrbp-of.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {inHeadScope,superiorsOf,reportsTo} from './department-path.mjs';
// Read scopes never grant permission to score, assign, return or publish.
const admin=u=>u.roles?.includes('admin');
// CEO and HR heads hold this read-only role; it never grants scoring, assignment or publishing.
export const ALL_RESULTS_ROLE='viewer';
export const PERSON_ROLES=['admin','hrbp','manager','hrd',ALL_RESULTS_ROLE];
export const canReadAllResults=u=>admin(u)||!!u?.roles?.includes(ALL_RESULTS_ROLE);
const segments=p=>typeof p==='string'?p.split(' > ').map(x=>x.trim()).filter(Boolean):[];
const manager=(s,u)=>u.roles?.includes('manager')||s.assessments.some(a=>a.managerId===u.id&&a.employeeId!==u.id);
export function inDepartmentScope(s,u,target){
 if(!manager(s,u)||!u.dept||!target)return false;
 const dept=target.department||target.dept,person=target.employeeId?s.people.find(p=>p.id===target.employeeId):target;
 const frozenPath=target.departmentPath||target.hrbpAssignmentSnapshot?.departmentPath;
 // Legacy records may use current lineage only while their frozen department still matches.
 const currentMatches=person?.dept===dept&&(!person.departmentPath||segments(person.departmentPath).at(-1)===dept)&&(!frozenPath||!person.departmentPath||frozenPath===person.departmentPath);
 const targetId=target.departmentId||(currentMatches?person?.departmentId:null);
 const targetIds=target.departmentPathIds?.length?target.departmentPathIds:currentMatches?person?.departmentPathIds:[];
 const validOwnPath=!u.departmentPath||segments(u.departmentPath).at(-1)===u.dept;
 if(validOwnPath&&u.departmentId&&targetId)return u.departmentId===targetId||(targetIds||[]).includes(u.departmentId);
 const own=segments(validOwnPath?(u.departmentPath||u.dept):u.dept),other=segments(frozenPath||(currentMatches?person?.departmentPath:null)||dept);
 return own.length>0&&other.length>=own.length&&own.every((p,i)=>p===other[i]);
}
// 同一部门内只能看自己管辖的人：直接下属、下属的下属（现在的或考核当时的直属上级归自己管），以及本人负责的部门；看不到自己的上级和平级同事。
const inCharge=(s,u,x)=>{const id=x.employeeId||x.id;return inDepartmentScope(s,u,x)&&!superiorsOf(s,u).has(id)&&(reportsTo(s,u,id)||!!x.managerId&&id!==u.id&&(x.managerId===u.id||reportsTo(s,u,x.managerId)))||inHeadScope(s,u,x);};
export const canReadFull=(s,u,a)=>!!a&&(canReadAllResults(u)||a.managerId===u.id||isHrbpOf(u,a)||inCharge(s,u,a));
// 管辖范围：直接下属、下属的下属，以及本人担任负责人的部门（含下级部门）。不含本人和本人的上级；同部门的平级同事不算。
export function managedPeople(s,u){
 const reports=new Map();for(const p of s.people)if(p.managerId&&p.managerId!==p.id){if(!reports.has(p.managerId))reports.set(p.managerId,[]);reports.get(p.managerId).push(p.id);}
 const byId=new Map(s.people.map(p=>[p.id,p])),above=new Set([u.id]);for(let id=byId.get(u.id)?.managerId;id&&!above.has(id);id=byId.get(id)?.managerId)above.add(id);
 const ids=new Set(),queue=[u.id];while(queue.length)for(const id of reports.get(queue.shift())||[])if(!above.has(id)&&!ids.has(id)){ids.add(id);queue.push(id);}
 if((s.departmentSettings||[]).some(d=>d.headId===u.id))for(const p of s.people)if(!above.has(p.id)&&inHeadScope(s,u,p))ids.add(p.id);
 return ids;
}
export const canReadArchive=(s,u,ar)=>!!ar&&(ar.employeeId===u.id||canReadFull(s,u,ar.snapshot?.assessment||ar));
export const canReturnForReassessment=(u,a)=>!!a&&a.status==='active'&&a.collaborationMode==='monthly'&&(moduleEnabled(a,'quality')?a.monthlySubmission?.status==='submitted':!!a.workSheet?.scoredBy)&&(admin(u)||isHrbpOf(u,a));
export function scopedPeople(s,u,visible,demo=false){
 const full=new Set(s.people.filter(p=>canReadAllResults(u)||p.id===u.id||isHrbpOf(u,p)||p.managerId===u.id||inCharge(s,u,p)).map(p=>p.id));
 const references=new Set([u.id,...visible.flatMap(a=>a.reviewOnly?[a.employeeId]:[a.employeeId,a.managerId,a.hrbpId,...(a.coHrbpIds||[]),a.hrdId,...(a.collaborationReviewerIds||[])])]);
 return s.people.filter(p=>full.has(p.id)||references.has(p.id)||demo).map(({feishuOpenId,...p})=>full.has(p.id)||demo?p:{id:p.id,name:p.name,dept:p.dept,active:p.active});
}
export function reviewerCandidates(s,u){
 return admin(u)||s.assessments.some(a=>a.status==='active'&&isHrbpOf(u,a))?s.people.filter(p=>p.active).map(p=>({id:p.id,name:p.name,dept:p.dept,active:true})):[];
}
