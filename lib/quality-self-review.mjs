import {setupGate,gateText} from './form-setup-state.mjs';
import {assessmentWorkflowReason} from './assessment-eligibility.mjs';
import {moduleEnabled} from './module-policy.mjs';
import template from './form-template.json' with {type:'json'};
import {ensure} from './errors.mjs';
const score=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=10;
export const QUALITY_SELF_REASON_POLICY='7.5分至不足9分说明选填；9分及以上列出支撑事项，低于7.5分说明具体事项及低分原因。';
export const qualitySelfReasonKind=value=>!score(value)?null:value>=9?'high':value<7.5?'low':null;
export const qualitySelfItemComplete=(value,reason)=>score(value)&&typeof reason==='string'&&reason.length<=4000&&(!qualitySelfReasonKind(value)||!!reason.trim());
export const qualitySelfReviewRequired=a=>a?.collaborationMode==='monthly'&&a.qualitySelfReviewVersion===1&&moduleEnabled(a,'quality');
export function qualitySelfReviewComplete(a){if(!moduleEnabled(a,'quality'))return true;const e=a?.qualitySelfEvaluation;return !!(e&&e.actorId===a.employeeId&&template.quality.every(i=>qualitySelfItemComplete(e.values?.[i.key],a.qualityCases?.[i.key])&&e.reasons?.[i.key]===a.qualityCases[i.key]));}
export function saveQualitySelfReview(s,u,a,b,at){
 const workflowIssue=assessmentWorkflowReason(s,a);ensure(!workflowIssue,workflowIssue,409);
 ensure(a&&a.status==='active'&&qualitySelfReviewRequired(a),'本单尚未启用核心素质自评或已关闭',409);ensure(a.employeeId===u.id&&!u.assessmentPaused,'仅员工本人可填写核心素质自评',403);ensure(a.monthlySubmission?.status!=='submitted','整月已提交，请由上级退回后修改自评',409);
 ensure(!setupGate(s,a),gateText(setupGate(s,a)),409);
 const values={},reasons={};for(const i of template.quality){const value=b.values?.[i.key],reason=b.cases?.[i.key]??'';ensure(score(value),i.name+'：自评分须为0—10分');ensure(typeof reason==='string'&&reason.length<=4000,i.name+'：事项说明须为文字，最多4000字');const kind=qualitySelfReasonKind(value);ensure(qualitySelfItemComplete(value,reason),i.name+(kind==='high'?'：9分及以上，必须列出支撑事项':'：低于7.5分，必须说明具体事项及低分原因'));values[i.key]=value;reasons[i.key]=reason.trim();}
 if(JSON.stringify(values)===JSON.stringify(a.qualitySelfEvaluation?.values)&&JSON.stringify(reasons)===JSON.stringify(a.qualityCases)&&qualitySelfReviewComplete(a))return;
 if(a.qualitySelfEvaluation)(a.qualitySelfEvaluationHistory||=[]).push(structuredClone(a.qualitySelfEvaluation));
 if(Object.keys(a.qualityEvaluations||{}).length)(a.qualityEvaluationHistory||=[]).push({evaluations:structuredClone(a.qualityEvaluations),reason:'员工更新核心素质自评',actorId:u.id,at});
 a.qualityCases=reasons;a.qualitySelfEvaluation={values,reasons:structuredClone(reasons),actorId:u.id,at};a.qualityScoringRound=(a.qualityScoringRound||0)+1;a.qualityEvaluations={};
}
// Existing submitted/published records stay intact; unfinished forms retain their drafts.
export function enableQualitySelfReview(s,sourceFor=null){
 let changed=s.qualitySelfReviewEnabled!==true;s.qualitySelfReviewEnabled=true;
 for(const a of s.assessments){if(a.status!=='active'||a.collaborationMode!=='monthly'||a.monthlySubmission?.status==='submitted'||a.qualitySelfReviewVersion===1)continue;const oldSource=sourceFor?.(s,a,'employee');a.qualitySelfReviewVersion=1;const draft=a.monthlyFormDrafts?.employee;if(sourceFor&&draft?.source===oldSource)draft.source=sourceFor(s,a,'employee');changed=true;}
 return changed;
}
