import {assessmentWorkflowEnabled,currentAssessment} from './assessment-eligibility.mjs';
import {canReadFull,canReadArchive,ALL_RESULTS_ROLE} from './data-access.mjs';
import {workInputsDisabled} from './assessment-scope.mjs';
import {isMonthlyCollaboration,monthlyAssessmentsToRate} from './monthly-collaboration.mjs';
import {reviewersOf} from './form-engine.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {rosterMaintainer} from './cycle-roster.mjs';
import {reportViewer} from './performance-report.mjs';
import {orgMaintainer} from './org-structure.mjs';
import {resultPublisher} from './result-publishing.mjs';
import {quarterView} from './quarter-review.mjs';
const adminPages=['overview','mine','review','team','report','history','org','assign','publish','quarter','archives','people','bonus','reports','schemes','settings'];
export function workspaceAccess(s,u){
 if(u.roles.includes('admin'))return {mode:'admin',pages:s.pilotWorkspace?adminPages.filter(p=>!['people','settings','org','history','quarter'].includes(p)):adminPages,defaultPage:s.pilotWorkspace?'mine':'overview'};
 const team=s.assessments.filter(a=>a.employeeId!==u.id&&(a.status!=='active'||assessmentWorkflowEnabled(s,a))&&canReadFull(s,u,a));
 const bonusPending=s.assessments.some(a=>!workInputsDisabled(a)&&currentAssessment(s,a)&&((a.bonus?.status==='pending_manager'&&a.managerId===u.id)||(a.bonus?.status==='pending_hrd'&&a.hrdId===u.id)));
 const professional=u.roles.some(r=>['manager','hrbp','hrd',ALL_RESULTS_ROLE].includes(r))||s.assessments.some(a=>a.managerId===u.id||a.hrbpId===u.id)||bonusPending;
 if(!professional)return {mode:'employee',pages:['mine'],defaultPage:'mine'};
 // The performance workbench gathers this person's scoring, assignment and self-review work.
 // review / team / mine stay reachable from the workbench, but are no longer listed in the side navigation.
 const pages=['overview','mine'];if(team.length)pages.push('team');
 if(s.assessments.some(a=>isMonthlyCollaboration(a)&&monthlyAssessmentsToRate(s,u,a.cycleId).length)||s.tasks.some(t=>{const a=s.assessments.find(a=>a.id===t.assessmentId);return currentAssessment(s,a)&&!isMonthlyCollaboration(a)&&t.status==='submitted'&&(reviewersOf(t).includes(u.id)||(!t.cross&&a.managerId===u.id));}))pages.push('review');
 if(s.assessments.some(a=>isMonthlyCollaboration(a)&&moduleEnabled(a,'collaboration')&&currentAssessment(s,a)&&a.hrbpId===u.id)||s.tasks.some(t=>t.cross&&t.status!=='accepted'&&s.assessments.some(a=>a.id===t.assessmentId&&currentAssessment(s,a)&&a.hrbpId===u.id)))pages.push('assign');
 if(resultPublisher(s,u))pages.push('publish');
 if((s.quarter||quarterView(s,u))?.relevant)pages.push('quarter');
 if(rosterMaintainer(s,u))pages.push('people');
 if(reportViewer(s,u))pages.push('report');
 if(u.roles.includes('hrbp')&&!s.pilotWorkspace)pages.push('history');
 if(u.roles.includes('hrbp')&&s.assessments.some(a=>a.hrbpId===u.id))pages.push('reports');
 if(orgMaintainer(s,u))pages.push('org');
 if(s.archives.some(a=>canReadArchive(s,u,a)))pages.push('archives');
 if(bonusPending)pages.push('bonus');
 return {mode:'professional',pages,defaultPage:'overview'};
}
export function workspaceEntry(access,requested){return access.pages.includes(requested)?requested:access.defaultPage;}
