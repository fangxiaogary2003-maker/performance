import template from './form-template.json' with {type:'json'};
import {round2} from './rounding.mjs';
import {effectiveOkr,externalOkrBlocker} from './external-okr.mjs';
import {moduleEnabled,availableModules,MODULE_LABELS,allModulesDisabled} from './module-policy.mjs';
import {monthlyCollaborationResult} from './monthly-collaboration.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete} from './quality-self-review.mjs';
const round=n=>n==null?null:round2(n);
const weighted=v=>template.quality.every(i=>typeof v?.[i.key]==='number'&&Number.isFinite(v[i.key])&&v[i.key]>=0&&v[i.key]<=10)?template.quality.reduce((n,i)=>n+v[i.key]*i.weight/100,0):null;
export function moduleParticipationPreview(s,a,chosen){
 const rule=chosen?.type==='okr-form-v1'?chosen:null,w=rule?.weights||template.referenceWeights,missing=[],enabled=availableModules(a).filter(k=>moduleEnabled(a,k)),disabled=availableModules(a).filter(k=>!moduleEnabled(a,k));
 if(!rule)missing.push('尚未绑定经批准的评分规则');
 let quality=null,managerQuality=null,hrQuality=null,okr=null,collaboration=null,monthly=null;
 if(enabled.includes('quality')){
  if(qualitySelfReviewRequired(a)){if(!qualitySelfReviewComplete(a))missing.push('核心素质缺员工自评或必填事项说明');}else if(!template.quality.every(i=>a.qualityCases?.[i.key]?.trim()))missing.push('核心素质缺典型事例');
  if(a.status==='active'&&a.monthlySubmission?.status!=='submitted')missing.push('员工尚未提交核心素质自评');
  const managerOnly=rule?.qualityScorer==='manager_only',needManager=managerOnly||w.managerQuality>0,needHR=!managerOnly&&w.hrQuality>0;
  managerQuality=weighted(a.qualityEvaluations?.manager?.values);hrQuality=weighted(a.qualityEvaluations?.hrbp?.values);
  if(needManager&&managerQuality===null)missing.push('核心素质缺上级评分');if(needHR&&hrQuality===null)missing.push('核心素质缺HRBP评分');
  if((!needManager||managerQuality!==null)&&(!needHR||hrQuality!==null))quality=managerOnly?managerQuality*10:((managerQuality||0)*w.managerQuality+(hrQuality||0)*w.hrQuality)/10;
 }
 if(enabled.includes('collaboration')){monthly=monthlyCollaborationResult(a,s.pilotWorkspace);collaboration=monthly.score;if(monthly.reviewerIds.length!==monthly.expected)missing.push('请HRBP指定两位跨部门评分人');else if(collaboration===null)missing.push('跨部门评分尚未完成');}
 if(enabled.includes('okr')){const value=effectiveOkr(a);okr=value.score===null?null:value.score/10;const blocker=externalOkrBlocker(a);if(blocker)missing.push(blocker);}
 const moduleScores={quality:round(quality),collaboration:round(collaboration===null?null:collaboration*10),okr:round(okr===null?null:okr*10)};
 return {templateId:'okr-form-v1',assessmentScope:a.assessmentScope,scoringMode:'selected_modules',disabledModules:disabled,enabledModules:enabled,moduleScores,ruleApproved:!!rule,ruleName:rule?.name||'规则待确认',weights:w,workItemsEnabled:false,taskScores:[],crossScores:[],collaborationMode:'monthly',monthlyCollaboration:monthly,quality:moduleScores.quality,managerQuality:round(managerQuality),hrQuality:round(hrQuality),okr:round(okr),hrbpOkr:moduleScores.okr,collaboration:round(collaboration),work:null,bonus:null,referenceTotal:null,finalScore:null,grade:null,gradeReason:allModulesDisabled(a)?'本月全部考评项目已关闭，免考':disabled.map(k=>MODULE_LABELS[k]).join('、')+'本月关闭，保留项分别展示，不合成总分',gradingPolicy:'selected-modules-v1',blockers:missing,ready:!!rule&&!missing.length};
}
