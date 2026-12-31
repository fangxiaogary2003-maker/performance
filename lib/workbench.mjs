import {isHrbpOf} from './hrbp-of.mjs';
import {zeroCause as zeroOf,adjustTotals,pendingSuggestions,reviewableSuggestions} from './score-adjust.mjs';
import {assessmentWorkflowEnabled} from './assessment-eligibility.mjs';
import {effectiveOkr} from './external-okr.mjs';
import {isHrbpOkr} from './assessment-scope.mjs';
import {collaborationReady,moduleEnabled,noCross,tasksOnly} from './module-policy.mjs';
import {isMonthlyCollaboration,monthlyReviewersOf,requiredMonthlyReviewers,monthlyAssessmentsToRate} from './monthly-collaboration.mjs';
import {employeeTodo} from './employee-todos.mjs';
import {monthlyFormRoles} from './monthly-form.mjs';
import {talentPending} from './quarter-items.mjs';
import {managerSheetPending} from './work-sheet.mjs';
// Performance workbench: one place listing what this person must score, assign or fill in for a cycle.
// Built only from the state the server already projected for this user, so it never widens access.
const round=n=>typeof n==='number'&&Number.isFinite(n)?Math.round((n+Number.EPSILON)*100)/100:null;
const submitted=a=>a.monthlySubmission?.status==='submitted';
const active=a=>a.status==='active';
// Work-task score: currently entered directly by the form's HRBP (0—100).
export function taskScore(a){
 if(!isHrbpOkr(a))return {state:'na',label:'不适用',score:null};
 if(!moduleEnabled(a,'okr'))return {state:'closed',label:'本月关闭',score:null};
 const value=effectiveOkr(a),score=value.score;if(value.external)return {state:value.confirmed?'done':'waiting',label:score===null?'待来源评分':score+' 分 · '+(value.confirmed?'管理员已确认':'待管理员确认'),score};
 if(value.sheet&&score===null)return {state:'waiting',label:tasksOnly(a)&&a.setupGate?'考评表待确认':value.filled?'考核表待上级评分':a.setupGate?'考评表待确认':'考核表待员工填写',score:null};
 return typeof score==='number'?{state:'done',label:score+' 分'+(value.sheet?' · 考核表':''),score}:{state:'pending',label:!a.workSheetAccess||a.directScore?'待HRBP录入':'未录入任务',score:null};
}
// Quality score for one scorer kind ('manager' | 'hrbp'), plus the combined module score when available.
export function qualityScore(a,kind){
 if(kind==='manager'&&managerSheetPending(a)){const own=!moduleEnabled(a,'quality')||!!a.qualityEvaluations?.manager;return {state:'pending',label:own?'待评工作任务':'待评分（工作任务和综合素质）',score:null,combined:round(a.preview?.quality)};}
 if(!moduleEnabled(a,'quality'))return {state:'closed',label:tasksOnly(a)?'不考核':'本月关闭',score:null,combined:null};
 if(kind==='hrbp'&&a.preview?.weights?.hrQuality===0)return {state:'na',label:'本方案不需HRBP评分',score:null,combined:round(a.preview?.quality)};
 if(a.qualityEvaluations?.[kind]&&talentPending(a,kind))return {state:'pending',label:'待评人才建设',score:null,combined:round(a.preview?.quality)};
 const own=a.qualityEvaluations?.[kind],combined=round(a.preview?.quality);
 if(own)return {state:'done',label:combined!=null?'已评分 · 综合 '+combined+' 分':'已评分',score:combined,combined};
 if(!submitted(a))return {state:'waiting',label:a.setupGate?'待HRBP确认考评表':a.monthlySubmission?.status==='returned'?'已退回员工补充':'待员工提交自评',score:null,combined};
 return {state:'pending',label:'待评分',score:null,combined};
}
export function collaborationScore(a,pilot=null){
 if(!isMonthlyCollaboration(a))return {state:'na',label:'不适用',score:null};
 if(!moduleEnabled(a,'collaboration'))return {state:'closed',label:tasksOnly(a)?'不考核':noCross(a)?'不配置':'本月关闭',score:null};
 const assigned=monthlyReviewersOf(a).length,expected=requiredMonthlyReviewers(a,pilot),value=a.preview?.collaboration,score=typeof value==='number'?round(value*10):null;
 if(assigned!==expected)return {state:'unassigned',label:'待指定评分人（'+assigned+'/'+expected+'）',score:null,assigned,expected};
 if(score!=null)return {state:'done',label:score+' 分',score,assigned,expected};
 const completed=a.preview?.monthlyCollaboration?.completed??0;
 return {state:'pending',label:collaborationReady(a)?'评分中（'+completed+'/'+expected+'）':a.setupGate?'考评表确认后评分':'待员工提交后评分',score:null,assigned,expected,completed};
}
// 加减分：上级评分完成后，建议由HRBP审批；没有加减分不算待办。
export function adjustScore(a){
 if(!a.scoreAdjustAccess)return {state:'na',label:'不适用'};
 const waiting=pendingSuggestions(a).length,{plus,minus,zero}=adjustTotals(a.scoreAdjust?.items),net=zero?'违规判0分':[plus&&'+'+plus,minus&&'−'+minus].filter(Boolean).join(' / ');
 if(waiting&&a.status==='active'){const ready=reviewableSuggestions(a,a.preview?.weights).length;return {state:ready?'pending':'waiting',label:(ready||waiting)+(ready?' 条建议待审批':' 条建议，上级评完后审批')+(net?' · 已计 '+net:'')};}
 return net?{state:'done',label:zero?'违规判0分':net+' 分'}:{state:'na',label:'无'};
}
// 有关闭项目、不合成总分的考核单不适用加减分，也就不按判0分处理。
const zeroCause=a=>a.scoreAdjustAccess?zeroOf(a):null;
const byName=(x,y)=>(x.department||'').localeCompare(y.department||'','zh-CN')||(x.employeeName||'').localeCompare(y.employeeName||'','zh-CN');
// 已授权直接打分的下属：上级这边是确认，不是从头评分。
const selfScoredLabel=(a,v)=>!a.selfScoring?v:v.state==='pending'&&!a.qualityEvaluations?.manager?{...v,label:'下属已打分，待确认'}:v.state==='waiting'&&!a.setupGate&&a.monthlySubmission?.status!=='returned'?{...v,label:'待下属打分'}:v;
export function workbench(data,u,cycleId){
 const sameCycle=data.assessments.filter(a=>a.cycleId===cycleId&&!a.reviewOnly),inCycle=sameCycle.filter(a=>assessmentWorkflowEnabled(data,a)).sort(byName);
 const subordinates=inCycle.filter(a=>a.managerId===u.id&&a.employeeId!==u.id).map(a=>({a,task:taskScore(a),quality:selfScoredLabel(a,qualityScore(a,'manager')),adjust:adjustScore(a),collaboration:collaborationScore(a,data.pilot)}));
 const hrbpPeople=inCycle.filter(a=>isHrbpOf(u,a)).map(a=>({a,task:taskScore(a),quality:qualityScore(a,'hrbp'),adjust:adjustScore(a),collaboration:collaborationScore(a,data.pilot)}));
 const pending=(rows,key)=>rows.filter(r=>active(r.a)&&!zeroCause(r.a)&&r[key].state==='pending');
 const managerPending=pending(subordinates,'quality'),hrbpPending=hrbpPeople.filter(r=>active(r.a)&&(zeroCause(r.a)?['adjust']:['task','quality','adjust']).some(k=>r[k].state==='pending'));
 const own=sameCycle.find(a=>a.employeeId===u.id)||null;
 return {
  subordinates,hrbpPeople,
  managerQualityPending:pending(subordinates,'quality'),
  managerPending,
  // 待我考评：下属和归属人员合在一起，同一个人只列一次，标明以什么身份评。
  reviewPending:[...new Map([...managerPending,...hrbpPending].map(r=>[r.a.id,r.a])).values()].map(a=>({a,as:[managerPending.some(r=>r.a.id===a.id)&&'下属',hrbpPending.some(r=>r.a.id===a.id)&&'归属人员'].filter(Boolean)})),
  taskEntryRows:hrbpPeople.filter(r=>r.task.state!=='na'),taskEntryPending:pending(hrbpPeople,'task'),
  assignRows:hrbpPeople.filter(r=>r.collaboration.state!=='na'&&r.collaboration.state!=='closed'),assignPending:hrbpPeople.filter(r=>active(r.a)&&!zeroCause(r.a)&&r.collaboration.state==='unassigned'),
  hrbpQualityPending:pending(hrbpPeople,'quality'),
  // 归属人员绩效考评：工作任务得分、综合素质、加减分建议任意一项待处理。
  hrbpPending,
  crossReviews:monthlyAssessmentsToRate(data,u,cycleId),
  own,ownTodo:employeeTodo(own,own?data.tasks.filter(t=>t.assessmentId===own.id):[],u),
  isManager:subordinates.length>0||u.roles.includes('manager'),isHrbp:hrbpPeople.some(r=>r.a.employeeId!==u.id)||u.roles.includes('hrbp')
 };
}

// 团队评分名单不列本人；只有经授权给自己评分的（本人兼任HRBP、测试单本人试评）才保留。
export const withoutSelf=(rows,u,pilot=null)=>rows.filter(a=>a.employeeId!==u.id||(a.formRoles||monthlyFormRoles(a,u,pilot)).some(r=>r!=='employee'));
// A deliberate history link may open a published result without adding that
// disabled employee back to the default current-work picker. Never substitute
// another employee when a previously selected record is no longer actionable.
export function selectedTeamAssessment(data,cycleId,selectedId,currentTeam){
 if(!selectedId)return currentTeam[0]||null;
 const a=data.assessments.find(a=>a.id===selectedId&&a.cycleId===cycleId&&!a.reviewOnly);
 if(!a)return null;
 return currentTeam.some(x=>x.id===a.id)&&assessmentWorkflowEnabled(data,a)||['published','archived'].includes(a.status)?a:null;
}
