import {isHrbpOf} from './hrbp-of.mjs';
import {assessmentWorkflowEnabled,currentAssessment} from './assessment-eligibility.mjs';
import {canReadFull,canReadArchive,ALL_RESULTS_ROLE} from './data-access.mjs';
import {workInputsDisabled} from './assessment-scope.mjs';
import {isMonthlyCollaboration,monthlyReviewersOf,monthlyAssessmentsToRate} from './monthly-collaboration.mjs';
import {reviewersOf} from './form-engine.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {rosterMaintainer} from './cycle-roster.mjs';
import {reportViewer} from './performance-report.mjs';
import {orgMaintainer} from './org-structure.mjs';
import {resultPublisher} from './result-publishing.mjs';
const adminPages=['overview','mine','review','team','report','history','org','assign','publish','launch','roster','forms','archives','people','reports','guide','settings'];
export function workspaceAccess(s,u){
 if(u.roles.includes('admin'))return {mode:'admin',pages:s.pilotWorkspace?adminPages.filter(p=>!['people','settings','org','history','launch','roster','forms'].includes(p)):adminPages,defaultPage:s.pilotWorkspace?'mine':'overview'};
 const team=s.assessments.filter(a=>a.employeeId!==u.id&&(a.status!=='active'||assessmentWorkflowEnabled(s,a))&&canReadFull(s,u,a));
 const bonusPending=s.assessments.some(a=>!workInputsDisabled(a)&&currentAssessment(s,a)&&((a.bonus?.status==='pending_manager'&&a.managerId===u.id)||(a.bonus?.status==='pending_hrd'&&a.hrdId===u.id)));
 const professional=u.roles.some(r=>['manager','hrbp','hrd',ALL_RESULTS_ROLE].includes(r))||s.assessments.some(a=>a.managerId===u.id||isHrbpOf(u,a))||bonusPending;
 if(!professional){
  // 普通员工被指定为跨部门评分人期间，多一个“绩效考核工作台”入口处理评分；“我的绩效”只放本人的事项。
  const rater=s.assessments.filter(a=>isMonthlyCollaboration(a)&&moduleEnabled(a,'collaboration')&&currentAssessment(s,a)&&monthlyReviewersOf(a).includes(u.id));
  if(!rater.length)return {mode:'employee',pages:['mine'],defaultPage:'mine'};
  const pending=rater.some(a=>monthlyAssessmentsToRate(s,u,a.cycleId).length);
  return {mode:'professional',raterOnly:true,pages:pending?['overview','mine','review']:['overview','mine'],defaultPage:pending?'overview':'mine'};
 }
 // The performance workbench gathers this person's scoring, assignment and self-review work.
 // review / team / mine stay reachable from the workbench, but are no longer listed in the side navigation.
 const pages=['overview','mine'];if(team.length)pages.push('team');
 if(s.assessments.some(a=>isMonthlyCollaboration(a)&&monthlyAssessmentsToRate(s,u,a.cycleId).length)||s.tasks.some(t=>{const a=s.assessments.find(a=>a.id===t.assessmentId);return currentAssessment(s,a)&&!isMonthlyCollaboration(a)&&t.status==='submitted'&&(reviewersOf(t).includes(u.id)||(!t.cross&&a.managerId===u.id));}))pages.push('review');
 if(s.assessments.some(a=>isMonthlyCollaboration(a)&&moduleEnabled(a,'collaboration')&&currentAssessment(s,a)&&isHrbpOf(u,a))||s.tasks.some(t=>t.cross&&t.status!=='accepted'&&s.assessments.some(a=>a.id===t.assessmentId&&currentAssessment(s,a)&&isHrbpOf(u,a))))pages.push('assign');
 if(resultPublisher(s,u))pages.push('publish');
 if(rosterMaintainer(s,u))pages.push('launch','roster','forms');
 if(reportViewer(s,u))pages.push('report');
 if(u.roles.includes('hrbp')&&!s.pilotWorkspace)pages.push('history');
 if(u.roles.includes('hrbp')&&s.assessments.some(a=>isHrbpOf(u,a)))pages.push('reports');
 if(orgMaintainer(s,u))pages.push('org');
 if(s.archives.some(a=>canReadArchive(s,u,a)))pages.push('archives');
 pages.push('guide');
 return {mode:'professional',pages,defaultPage:'overview'};
}
// 原“人员管理”链接：HRBP现在从“考核人员维护”进入。
export function workspaceEntry(access,requested){if(requested==='quarter')requested='forms';if(requested==='bonus')requested='overview';if(requested==='schemes')requested='guide';if(requested==='people'&&!access.pages.includes('people')&&access.pages.includes('roster'))return 'roster';return access.pages.includes(requested)?requested:access.defaultPage;}
