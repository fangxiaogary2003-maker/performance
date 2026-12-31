// The employee must never learn who their cross-department reviewers are. Before the employee's own form, tasks or
// archive leave the server, every reviewer id/name is replaced by a stable alias "跨部门评分人1/2…" (scores and comments stay).
import {publicItems} from './score-adjust.mjs';
import {reviewersOf} from './form-engine.mjs';
export const REVIEWER_ALIAS='跨部门评分人';
export const isReviewerAlias=id=>typeof id==='string'&&id.startsWith(REVIEWER_ALIAS);
export const reviewerLabel=(people,id,fallback='指定评分人')=>isReviewerAlias(id)?id:(people||[]).find(p=>p.id===id)?.name||fallback;

// Reviewer ids in a stable order: current assignment first, then anyone who scored or was returned earlier.
export function reviewerIdsOf(a,tasks=[]){
 const ids=[...(a?.collaborationReviewerIds||[]),...Object.keys(a?.monthlyCollaborationEvaluations||{}),...(a?.collaborationEvaluationHistory||[]).map(h=>h.reviewerId),...(a?.collaborationAssignmentHistory||[]).flatMap(h=>[...(h.reviewerIds||[]),...(h.previousReviewerIds||[])]),...(a?.calculationSnapshot?.monthlyCollaboration?.reviewerIds||[]),...(a?.scoreReturns||[]).filter(r=>r.target==='collab').map(r=>r.recipientId)];
 for(const t of tasks)ids.push(...reviewersOf(t),...Object.keys(t.collaborationEvaluations||{}).filter(k=>k.startsWith('reviewer:')).map(k=>k.slice(9)));
 return [...new Set(ids.filter(id=>typeof id==='string'&&id&&!isReviewerAlias(id)))].filter(id=>id!==a?.employeeId);
}
export function reviewerMasker(people,a,tasks=[]){
 const ids=reviewerIdsOf(a,tasks),alias=new Map(ids.map((id,i)=>[id,REVIEWER_ALIAS+(i+1)]));
 const names=new Map(ids.map(id=>[(people||[]).find(p=>p.id===id)?.name,alias.get(id)]).filter(([n])=>n));
 const key=k=>alias.get(k)||(k.startsWith('reviewer:')&&alias.has(k.slice(9))?'reviewer:'+alias.get(k.slice(9)):k);
 const mask=v=>{if(typeof v==='string')return alias.get(v)||names.get(v)||v;if(Array.isArray(v))return v.map(mask);if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[key(k),mask(x)]));return v;};
 return {ids,alias,mask};
}
// Fields of an assessment that can carry reviewer identities. Other fields (managerId, hrbpId, …) are left as they are.
// 只有这些操作会暴露谁是跨部门评分人；同一个人以HRBP身份发布等操作仍显示本名，避免两者对应起来。
const CROSS_AUDIT=['scoreCollaboration','scoreMonthlyCollaboration','saveMonthlyFormDraft','submitMonthlyForm'];
const FIELDS=['collaborationReviewerIds','monthlyCollaborationEvaluations','calculationSnapshot','preview','scoreReturns','finalBreakdown'];
export function maskAssessmentForEmployee(m,x){
 // 重评记录、推荐复核、退回他人重评的原因里可能写有评分人和旧评分，本人只看退回自己的时间和原因。
 if(x)x={...x,collaborationRecommendationReview:undefined,qualityEvaluationHistory:undefined,...(x.scoreReturns?{scoreReturns:x.scoreReturns.map(({reason,...r})=>r)}:{}),...(x.reassessmentHistory?{reassessmentHistory:x.reassessmentHistory.map(({id,at,actorName,reason})=>({id,at,actorName,reason}))}:{})};
 if(x)x={...x,scoreAdjustHistory:undefined,adjustSuggestions:undefined,...(x.scoreAdjust?{scoreAdjust:{...x.scoreAdjust,items:publicItems(x.scoreAdjust.items)}}:{})};
 if(!x||!m.ids.length)return x&&{...x,collaborationEvaluationHistory:undefined,collaborationAssignmentHistory:undefined,collaborationAddedReviewerIds:undefined,collaborationCarry:undefined};
 const out={...x,collaborationEvaluationHistory:undefined,collaborationAssignmentHistory:undefined,collaborationAddedReviewerIds:undefined,collaborationCarry:undefined};
 for(const f of FIELDS)if(out[f]!==undefined)out[f]=m.mask(out[f]);
 if(out.access?.returnTargets)out.access={...out.access,returnTargets:out.access.returnTargets.filter(t=>!String(t.target).startsWith('collab:'))};
 return out;
}
export const maskTaskForEmployee=(m,t)=>m.ids.length?m.mask(t):t;
// 操作明细可能带有同一批其他员工的分数：除操作人自己外一律不带。
const publicAudit=(list,readerId)=>(list||[]).map(({details,...e})=>readerId&&e.actorId===readerId?{...e,details}:e);
export const archiveForReader=(ar,readerId)=>ar?.snapshot?.audit?{...ar,snapshot:{...ar.snapshot,audit:publicAudit(ar.snapshot.audit,readerId)}}:ar;
const HIDDEN_AUDIT=['suggestScoreAdjust','withdrawScoreSuggestion','saveScoreAdjust','assign','assignMonthlyCollaboration','carryMonthlyReviewers','clearScores'];
// Archive snapshot as the employee may read it.
export function maskArchiveForEmployee(ar){
 let sn=ar?.snapshot;if(!sn?.assessment)return ar;
 sn={...sn,audit:sn.audit&&publicAudit(sn.audit.filter(e=>!HIDDEN_AUDIT.includes(e.action)&&!(e.action==='returnToScorer'&&e.details?.target!=='employee')))};
 const m=reviewerMasker(sn.people,sn.assessment,sn.tasks||[]);
 // The snapshot's people list carries the reviewers' own records and its audit names them: drop / mask both.
 const keep=new Set([sn.assessment.employeeId,sn.assessment.managerId,sn.assessment.hrbpId,sn.assessment.hrdId]);
 return {...ar,snapshot:{...sn,assessment:maskAssessmentForEmployee(m,sn.assessment),tasks:(sn.tasks||[]).map(t=>maskTaskForEmployee(m,t)),people:(sn.people||[]).filter(p=>keep.has(p.id)||!m.ids.includes(p.id)),audit:m.ids.length?(sn.audit||[]).map(e=>CROSS_AUDIT.includes(e.action)?m.mask(e):{...m.mask(e),actorId:e.actorId,actorName:e.actorName}):sn.audit}};
}
