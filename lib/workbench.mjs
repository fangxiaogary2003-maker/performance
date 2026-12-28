import {adjustTotals,pendingSuggestions} from './score-adjust.mjs';
import {assessmentWorkflowEnabled} from './assessment-eligibility.mjs';
import {effectiveOkr} from './external-okr.mjs';
import {isHrbpOkr} from './assessment-scope.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {isMonthlyCollaboration,monthlyReviewersOf,requiredMonthlyReviewers,monthlyAssessmentsToRate} from './monthly-collaboration.mjs';
import {employeeTodo} from './employee-todos.mjs';
import {quarterForForm} from './manager-review.mjs';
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
 if(value.sheet&&score===null)return {state:'waiting',label:'考核表待上级评分',score:null};
 return typeof score==='number'?{state:'done',label:score+' 分'+(value.sheet?' · 考核表':''),score}:{state:'pending',label:'待HRBP录入',score:null};
}
// Quality score for one scorer kind ('manager' | 'hrbp'), plus the combined module score when available.
export function qualityScore(a,kind){
 if(kind==='manager'&&managerSheetPending(a)){const own=!moduleEnabled(a,'quality')||!!a.qualityEvaluations?.manager;return {state:'pending',label:own?'待评工作任务':'待评分（工作任务和综合素质）',score:null,combined:round(a.preview?.quality)};}
 if(!moduleEnabled(a,'quality'))return {state:'closed',label:'本月关闭',score:null,combined:null};
 if(kind==='hrbp'&&a.preview?.weights?.hrQuality===0)return {state:'na',label:'本方案不需HRBP评分',score:null,combined:round(a.preview?.quality)};
 const own=a.qualityEvaluations?.[kind],combined=round(a.preview?.quality);
 if(own)return {state:'done',label:combined!=null?'已评分 · 综合 '+combined+' 分':'已评分',score:combined,combined};
 if(!submitted(a))return {state:'waiting',label:a.monthlySubmission?.status==='returned'?'已退回员工补充':'待员工提交自评',score:null,combined};
 return {state:'pending',label:'待评分',score:null,combined};
}
export function collaborationScore(a,pilot=null){
 if(!isMonthlyCollaboration(a))return {state:'na',label:'不适用',score:null};
 if(!moduleEnabled(a,'collaboration'))return {state:'closed',label:'本月关闭',score:null};
 const assigned=monthlyReviewersOf(a).length,expected=requiredMonthlyReviewers(a,pilot),value=a.preview?.collaboration,score=typeof value==='number'?round(value*10):null;
 if(assigned!==expected)return {state:'unassigned',label:'待指定评分人（'+assigned+'/'+expected+'）',score:null,assigned,expected};
 if(score!=null)return {state:'done',label:score+' 分',score,assigned,expected};
 const completed=a.preview?.monthlyCollaboration?.completed??0;
 return {state:'pending',label:submitted(a)?'评分中（'+completed+'/'+expected+'）':'待员工提交后评分',score:null,assigned,expected,completed};
}
// 加减分：有待审核的建议时由HRBP处理；没有加减分不算待办。
export function adjustScore(a){
 if(!a.scoreAdjustAccess)return {state:'na',label:'不适用'};
 const waiting=pendingSuggestions(a).length,{plus,minus}=adjustTotals(a.scoreAdjust?.items),net=[plus&&'+'+plus,minus&&'−'+minus].filter(Boolean).join(' / ');
 if(waiting&&a.status==='active')return {state:'pending',label:waiting+' 条建议待审核'+(net?' · 已计 '+net:'')};
 return net?{state:'done',label:net+' 分'}:{state:'na',label:'无'};
}
// 季度末月份：该下属的季度考核和月度考评一起完成。
export function quarterScore(data,a){
 const r=quarterForForm(data,a);if(!r)return {state:'na',label:'—'};
 return r.status==='published'?{state:'done',label:'已发布'}:r.manager?{state:'done',label:'已评分'}:{state:'pending',label:'待评分'};
}
const byName=(x,y)=>(x.department||'').localeCompare(y.department||'','zh-CN')||(x.employeeName||'').localeCompare(y.employeeName||'','zh-CN');
export function workbench(data,u,cycleId){
 const sameCycle=data.assessments.filter(a=>a.cycleId===cycleId&&!a.reviewOnly),inCycle=sameCycle.filter(a=>assessmentWorkflowEnabled(data,a)).sort(byName);
 const subordinates=inCycle.filter(a=>a.managerId===u.id&&a.employeeId!==u.id).map(a=>({a,task:taskScore(a),quality:qualityScore(a,'manager'),adjust:adjustScore(a),quarter:quarterScore(data,a),collaboration:collaborationScore(a,data.pilot)}));
 const hrbpPeople=inCycle.filter(a=>a.hrbpId===u.id).map(a=>({a,task:taskScore(a),quality:qualityScore(a,'hrbp'),adjust:adjustScore(a),collaboration:collaborationScore(a,data.pilot)}));
 const pending=(rows,key)=>rows.filter(r=>active(r.a)&&r[key].state==='pending');
 const own=sameCycle.find(a=>a.employeeId===u.id)||null;
 return {
  subordinates,hrbpPeople,
  managerQualityPending:pending(subordinates,'quality'),
  // 下属绩效考评：月度评分或季度考核任意一项待处理。
  managerPending:subordinates.filter(r=>(active(r.a)&&r.quality.state==='pending')||r.quarter.state==='pending'),
  taskEntryRows:hrbpPeople.filter(r=>r.task.state!=='na'),taskEntryPending:pending(hrbpPeople,'task'),
  assignRows:hrbpPeople.filter(r=>r.collaboration.state!=='na'&&r.collaboration.state!=='closed'),assignPending:hrbpPeople.filter(r=>active(r.a)&&r.collaboration.state==='unassigned'),
  hrbpQualityPending:pending(hrbpPeople,'quality'),
  // 归属人员绩效考评：工作任务得分、综合素质、加减分建议任意一项待处理。
  hrbpPending:hrbpPeople.filter(r=>active(r.a)&&['task','quality','adjust'].some(k=>r[k].state==='pending')),
  crossReviews:monthlyAssessmentsToRate(data,u,cycleId),
  own,ownTodo:employeeTodo(own,own?data.tasks.filter(t=>t.assessmentId===own.id):[],u),
  isManager:subordinates.length>0||u.roles.includes('manager'),isHrbp:hrbpPeople.some(r=>r.a.employeeId!==u.id)||u.roles.includes('hrbp')
 };
}

// A deliberate history link may open a published result without adding that
// disabled employee back to the default current-work picker. Never substitute
// another employee when a previously selected record is no longer actionable.
export function selectedTeamAssessment(data,cycleId,selectedId,currentTeam){
 if(!selectedId)return currentTeam[0]||null;
 const a=data.assessments.find(a=>a.id===selectedId&&a.cycleId===cycleId&&!a.reviewOnly);
 if(!a)return null;
 return currentTeam.some(x=>x.id===a.id)&&assessmentWorkflowEnabled(data,a)||['published','archived'].includes(a.status)?a:null;
}
