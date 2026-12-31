import {isMonthlyCollaboration,monthlyReviewersOf} from './monthly-collaboration.mjs';
import {moduleEnabled,noCross,tasksOnly} from './module-policy.mjs';
import {isHrbpOkr} from './assessment-scope.mjs';
import {isHrbpOf} from './hrbp-of.mjs';
import {KIND_FROM} from './assess-kind.mjs';
// 跨部门评分人优先带入该员工上次考核的评分人。
// 新一期生成考评表时，两位都还能用就自动带入；已开启的月份由HRBP一键带入。带入后都可以修改。
const monthOf=(s,a)=>s.cycles.find(c=>c.id===a.cycleId)?.month||'';
const crossed=(s,a)=>!s.pilotWorkspace&&a?.status==='active'&&monthOf(s,a)>=KIND_FROM&&isHrbpOkr(a)&&isMonthlyCollaboration(a)&&moduleEnabled(a,'collaboration')&&!noCross(a)&&!tasksOnly(a);
// 上次考核的评分人：停用、与员工同部门的不再带入。
export function lastReviewers(s,a){
 const month=monthOf(s,a),prev=s.assessments.filter(x=>x.employeeId===a.employeeId&&x.id!==a.id&&monthlyReviewersOf(x).length&&monthOf(s,x)<=month).sort((x,y)=>monthOf(s,y).localeCompare(monthOf(s,x)))[0];if(!prev)return null;
 const ids=monthlyReviewersOf(prev).filter(id=>{const p=s.people.find(p=>p.id===id);return p?.active&&p.id!==a.employeeId&&p.dept&&p.dept!==a.department;});
 return ids.length?{ids,month:monthOf(s,prev),dropped:monthlyReviewersOf(prev).length-ids.length}:null;
}
export function carryReviewers(s,a,{by=null,at=null}={}){
 if(!crossed(s,a)||monthlyReviewersOf(a).length)return false;const last=lastReviewers(s,a);if(last?.ids.length!==2)return false;
 a.collaborationReviewerIds=[...last.ids];a.collaborationAssignmentVersion=(a.collaborationAssignmentVersion||0)+1;a.collaborationAddedReviewerIds=[...last.ids];a.collaborationCarriedFrom=last.month;
 if(by)Object.assign(a,{collaborationAssignedBy:by,collaborationAssignedAt:at});return true;
}
// 更换评分人要写原因；自动带入、还没有人评过分的，直接改就行。
export const reassignNeedsReason=a=>monthlyReviewersOf(a).length>0&&!(a.collaborationCarriedFrom&&!Object.keys(a.monthlyCollaborationEvaluations||{}).length);
// 页面用：还没有评分人的考评表，上次的评分人是谁。只给负责的HRBP和管理员，本人的不返回。
export function lastReviewersView(s,u){
 const admin=u.roles.includes('admin');if(!admin&&!u.roles.includes('hrbp'))return {};
 return Object.fromEntries(s.assessments.filter(a=>a.employeeId!==u.id&&(admin||isHrbpOf(u,a))&&crossed(s,a)&&!monthlyReviewersOf(a).length).map(a=>[a.id,lastReviewers(s,a)]).filter(([,x])=>x));
}
