import {carryReviewers,reassignNeedsReason} from './carry-reviewers.mjs';
import {round2 as round,exactScores} from './rounding.mjs';
import {setupGate,gateText} from './form-setup-state.mjs';
import {isHrbpOf,formRule} from './hrbp-of.mjs';
import {isQuarter,isRegular,monthCycle} from './assess-kind.mjs';
import {quarterPreview,scoreTalent} from './quarter-review.mjs';
import {activeZero,adjustApplies,adjustTotals,zeroOrRedline,clampTotal,pendingSuggestions,pendingSuggestionText} from './score-adjust.mjs';
import {moduleEnabled,noCross,tasksOnly,formWeights,hasModuleExemptions,collaborationReady,collaborationContext} from './module-policy.mjs';
import {moduleParticipationPreview} from './module-preview.mjs';
import {effectiveOkr,externalOkrBlocker} from './external-okr.mjs';
import template from './form-template.json' with {type:'json'};
import {isRatingsOnly,isHrbpOkr,ratingsOnlyPreview} from './assessment-scope.mjs';
import {ensure} from './errors.mjs';
import {assessmentMonthNow} from './assessment-period.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete,saveQualitySelfReview} from './quality-self-review.mjs';
import {pilotSelfManagerAuthorized} from './pilot-self-review.mjs';
import {hrbpForPerson} from './hrbp-routing.mjs';
import {eligibleForAssessment,rosterExcluded} from './assessment-eligibility.mjs';
import {PERSON_ROLES} from './data-access.mjs';
import {isMonthlyCollaboration,monthlyReviewersOf,monthlyCollaborationResult,pilotCollaborationOverride} from './monthly-collaboration.mjs';
import {gradeBand,GRADING_POLICY_ID,gradingRuleFields,evaluateGrade,evaluateProbationGrade,evaluateProductionGrade} from './grade-policy.mjs';
import {employmentType,staffCategory,applyPersonType,PERSON_TYPES} from './employment-type.mjs';
import {personFingerprint} from './person-fingerprint.mjs';
import {applyAssessPlan,enrollForm,cycleKind} from './assess-setup.mjs';
export const FORM_TYPE='okr-form-v1';
export const FORM_TEMPLATE=template;
export const reviewersOf=t=>Array.from(new Set(t.reviewerIds?.length?t.reviewerIds:t.reviewerId?[t.reviewerId]:[]));
const stamp=()=>new Date().toISOString();
const id=()=>crypto.randomUUID();
const text=(v,max=3000)=>{ensure(typeof v==='string'&&v.trim()&&v.length<=max,'请填写完整说明');return v.trim();};
export const score10=v=>{ensure(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10,'各项分数须为 0—10 分');return v;};
const percent=v=>{ensure(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100,'权重须为 0—100');return v;};
const complete=(values,items)=>!!values&&items.every(i=>typeof values[i.key]==='number'&&Number.isFinite(values[i.key])&&values[i.key]>=0&&values[i.key]<=10);
const weighted=(values,items)=>complete(values,items)?items.reduce((v,i)=>v+values[i.key]*i.weight/100,0):null;
const fresh=(e,t)=>e&&(e.taskVersion??t.version)===t.version&&(e.submissionVersion??0)===(t.submissionVersion||0);
const freshScore=(t)=>fresh(t.managerEvaluation,t)?t.managerEvaluation:null;
export function formPreview(s,a,chosen){
 chosen=formRule(a,chosen);
 if(hasModuleExemptions(a))return moduleParticipationPreview(s,a,chosen);
 if(isRatingsOnly(a))return ratingsOnlyPreview(s,a,chosen);
 const rule=chosen?.type===FORM_TYPE?chosen:null;
 if(isQuarter(a))return quarterPreview(s,a,rule);
 const p=rule||{...template.referenceWeights,weights:template.referenceWeights,collaborationScorer:'reviewers',qualityScorer:'manager_hrbp',crossAggregation:'equal',noCross:'block',bonusEnabled:true,...gradingRuleFields()};
 const direct=isHrbpOkr(a),w=formWeights(a,p.weights),ts=direct?[]:s.tasks.filter(t=>t.assessmentId===a.id),missing=[];
 if(!rule)missing.push('尚未绑定经批准的评分规则');
 if(!direct&&!ts.length)missing.push('尚无工作目标');
 if(!direct&&Math.abs(ts.reduce((v,t)=>v+t.weight,0)-100)>0.001)missing.push('目标权重合计不是100%');
 if(!isMonthlyCollaboration(a)&&!a.employeeConfirmedAt)missing.push('员工尚未确认目标');
 const detail=ts.map(t=>{const e=freshScore(t),score=e?(e.timeliness+e.quality)/2:null;if(score===null&&w.work>0&&w.okr>0)missing.push(t.title+'：缺上级时效/质量评分');if(t.status!=='accepted')missing.push(t.title+(isMonthlyCollaboration(a)?'：尚未完成上级任务评分':'：尚未验收通过'));return {id:t.id,title:t.title,weight:t.weight,score,selfScore:t.selfEvaluation?(t.selfEvaluation.timeliness+t.selfEvaluation.quality)/2:null};});
 const okrValue=effectiveOkr(a),rawOkr=okrValue.score,okr=direct?(rawOkr===null?null:(okrValue.exact??rawOkr)/10):detail.length&&detail.every(t=>t.score!==null)?detail.reduce((v,t)=>v+t.score*t.weight/100,0):null;
 if(direct&&w.work>0&&w.okr>0&&externalOkrBlocker(a))missing.push(externalOkrBlocker(a));if(tasksOnly(a)){const gate=a.status==='active'&&setupGate(s,a);if(gate)missing.push(gateText(gate,a));}else if(direct&&a.monthlySubmission?.status!=='submitted'&&a.status==='active')missing.push('员工尚未提交综合素质自评');
 const cross=ts.filter(t=>t.cross).map(t=>{
  const expected=p.collaborationScorer==='manager'?['manager']:reviewersOf(t).map(x=>'reviewer:'+x);
  const vals=expected.map(key=>{const e=t.collaborationEvaluations?.[key];return fresh(e,t)?weighted(e.values,template.collaboration):null;});
  const value=expected.length&&vals.every(v=>v!==null)?vals.reduce((v,x)=>v+x,0)/vals.length:null;
  if(value===null&&w.work>0&&w.collaboration>0)missing.push(t.title+'：跨部门五项评价未齐');return {id:t.id,title:t.title,weight:t.weight,score:value,expected:expected.length};
 });
 let collaboration=null;
 if(cross.length&&cross.every(t=>t.score!==null)){const denom=p.crossAggregation==='task_weight'?cross.reduce((v,t)=>v+t.weight,0):cross.length;collaboration=denom?cross.reduce((v,t)=>v+t.score*(p.crossAggregation==='task_weight'?t.weight:1),0)/denom:null;}
 if(!isMonthlyCollaboration(a)&&!cross.length&&p.noCross==='block'&&w.work>0&&w.collaboration>0)missing.push('无跨部门任务的计分方式需HR处理');
 if(!isMonthlyCollaboration(a)&&!cross.length&&p.noCross==='okr_only'&&w.work>0&&okr===null)missing.push('无跨部门任务时需完成全部OKR上级评分');
 const monthly=noCross(a)||tasksOnly(a)?null:monthlyCollaborationResult(a,s.pilotWorkspace);if(isMonthlyCollaboration(a)&&monthly){collaboration=monthly.score;if(w.work>0&&w.collaboration>0){if(monthly.reviewerIds.length!==monthly.expected)missing.push('请HRBP按原表指定两位月度跨部门评分人');else if(monthly.score===null)missing.push('月度跨部门五项评分未齐（'+monthly.completed+'/'+monthly.expected+'人完成）');}}
 const work=!isMonthlyCollaboration(a)&&!cross.length&&p.noCross==='okr_only'?(okr===null?null:okr*10):(w.okr>0&&okr===null)||(w.collaboration>0&&collaboration===null)?null:((okr||0)*w.okr/100+(collaboration||0)*w.collaboration/100)*10;
 const managerQuality=weighted(a.qualityEvaluations?.manager?.values,template.quality),hrQuality=weighted(a.qualityEvaluations?.hrbp?.values,template.quality);
 const needManager=p.qualityScorer==='manager_only'||w.managerQuality>0,needHR=p.qualityScorer==='manager_hrbp'&&w.hrQuality>0;
 if(needManager&&managerQuality===null&&w.quality>0)missing.push('核心素质缺上级评分');
 if(needHR&&hrQuality===null&&w.quality>0)missing.push('核心素质缺HRBP评分');
 for(const item of template.quality)if(!qualitySelfReviewRequired(a)&&w.quality>0&&!a.qualityCases?.[item.key]?.trim())missing.push(item.name+'：缺当月典型事例');
 if(qualitySelfReviewRequired(a)&&!qualitySelfReviewComplete(a))missing.push('核心素质缺员工自评分或自评原因');
 const quality=(needManager&&managerQuality===null)||(needHR&&hrQuality===null)?null:p.qualityScorer==='manager_only'?managerQuality*10:((managerQuality||0)*w.managerQuality/100+(hrQuality||0)*w.hrQuality/100)*10;
 const bonus=a.bonus;let bonusScore=0;
 if(p.bonusEnabled&&bonus){if(bonus.status==='approved')bonusScore=bonus.points;else if(bonus.status!=='rejected'){bonusScore=null;missing.push('特殊加分尚未完成上级与HRD双审批');}}
 const referenceTotal=(w.work>0&&work===null)||(w.quality>0&&quality===null)||bonusScore===null?null:Math.min(100,round((work||0)*w.work/100+(quality||0)*w.quality/100+bonusScore));
 // 加分项、减分项（HRBP填写）：在总分基础上加减，不影响双门槛；没有填写时不改变总分。
 const adjust=adjustApplies(s,a)?adjustTotals(a.scoreAdjust?.items):null,adjusted=referenceTotal===null||!adjust||!(adjust.plus||adjust.minus)?referenceTotal:clampTotal((work||0)*w.work/100+(quality||0)*w.quality/100+bonusScore+adjust.plus-adjust.minus);
 if(adjust&&a.status==='active'&&pendingSuggestions(a).length)missing.push(pendingSuggestionText(pendingSuggestions(a).length));
 // 严重违规判0分：不再等待其他评分，只需绑定规则并处理完建议。
 const zero=activeZero(s,a),red=a.redline||zero;if(zero)missing.splice(0,missing.length,...missing.filter(x=>/加减分建议/.test(x)),...(rule?[]:['尚未绑定经批准的评分规则']));
 let grade=null,gradeReason='',gateStatus=null,finalScore=adjusted;
 if(!rule||rule.gradingPolicy===GRADING_POLICY_ID){if(red)finalScore=0;const result=tasksOnly(a)&&!red?tasksOnlyGrade(finalScore):evaluateGrade({total:finalScore,work,quality,redline:red});grade=result.grade;gradeReason=result.gradeReason;gateStatus=result.gateStatus;}
 else if(red){finalScore=0;grade=a.redline?'不合格（红线）':'不合格';}
 else if(finalScore!==null){const gateFailed=p.gateEnabled&&(work<75||quality<75);if(p.gradeOrder==='total_first'&&finalScore<70)grade='不合格';else if(gateFailed)grade=p.gateOutcome==='unqualified'?'不合格（双门槛）':'待改进（双门槛）';else grade=finalScore>=90?'优秀':finalScore>=75?'合格':finalScore>=70?'待改进':'不合格';}
 const base={grade,gradeReason,gateStatus};
 const employee=s.people.find(x=>x.id===a.employeeId),etype=isRegular(a)?'probation':employmentType(employee),category=staffCategory(employee);
 ({finalScore,grade,gradeReason,gateStatus}=typeGrade(s,a,{etype,category,finalScore,grade,gradeReason,gateStatus}));
 return {templateId:FORM_TYPE,...(isRegular(a)?{kind:'regular'}:{}),...(tasksOnly(a)?{tasksOnly:true}:noCross(a)?{noCross:true}:{}),employmentType:etype,staffCategory:category,baseGrade:base.grade,baseGradeReason:base.gradeReason,baseGateStatus:base.gateStatus,assessmentScope:a.assessmentScope||'full',workItemsEnabled:!direct,hrbpOkr:direct?(okr===null?null:rawOkr):null,ruleApproved:!!rule,ruleName:rule?.name||'原表参考口径（待确认）',weights:w,taskScores:detail,crossScores:isMonthlyCollaboration(a)?[]:cross,collaborationMode:isMonthlyCollaboration(a)?'monthly':'task',monthlyCollaboration:isMonthlyCollaboration(a)?monthly:null,okr:okr===null?null:round(okr),collaboration:collaboration===null?null:round(collaboration),managerQuality:managerQuality===null?null:round(managerQuality),hrQuality:hrQuality===null?null:round(hrQuality),work:work===null?null:round(work),quality:quality===null?null:round(quality),exact:exactScores({okr,collaboration,managerQuality,hrQuality,work,quality}),bonus:bonusScore,...(adjust?{adjust}:{}),referenceTotal,finalScore:rule?finalScore:null,grade:rule?grade:null,gradeReason,gateStatus,gradingPolicy:p.gradingPolicy||'legacy-v1',blockers:[...new Set(missing)],ready:!!rule&&finalScore!==null&&missing.length===0};
}
// 只考核工作任务的考核单没有核心素质，不执行双门槛，等级说明也不提核心素质。
const tasksOnlyGrade=total=>typeof total==='number'?{grade:gradeBand(total),gradeReason:'只考核工作任务，按总分五档标准判定等级。',gateStatus:'passed'}:evaluateGrade({total});
export function validateFormRule(b,u,{legacy=false}={}){
 ensure(b.confirmed===true,'评分制度需明确批准后才能生效');
 const w={};for(const k of ['work','quality','okr','collaboration','managerQuality','hrQuality'])w[k]=percent(b.weights?.[k]);
 for(const [x,y]of [['work','quality'],['okr','collaboration'],['managerQuality','hrQuality']])ensure(Math.abs(w[x]+w[y]-100)<0.001,'每组权重须合计100%');
 if(legacy)ensure(['reviewers','manager'].includes(b.collaborationScorer),'请确认跨部门数字评分主体');
 ensure(['manager_hrbp','manager_only'].includes(b.qualityScorer),'请确认核心素质评分主体');
 if(legacy)ensure(['equal','task_weight'].includes(b.crossAggregation),'请确认跨部门任务的汇总方式');
 if(legacy)ensure(['block','okr_only'].includes(b.noCross),'请确认无跨部门任务的处理方式');
 ensure(typeof b.bonusEnabled==='boolean','请确认是否采用特殊加分');
 ensure(w.work>0&&w.quality>0,'当前双门槛标准要求工作事项与核心素质权重均大于0');
 return {id:id(),type:FORM_TYPE,name:text(b.name,100),approvalReference:text(b.approvalReference),approvedBy:u.id,approvedAt:stamp(),weights:w,...(legacy?{collaborationScorer:b.collaborationScorer,crossAggregation:b.crossAggregation,noCross:b.noCross}:{collaborationMode:'monthly',collaborationScorer:'reviewers',collaborationReviewerCount:2,collaborationAggregation:'dimension_mean'}),qualityScorer:b.qualityScorer,bonusEnabled:b.bonusEnabled,...gradingRuleFields(),cap:100,redlineZero:true,templateSnapshot:structuredClone(template)};
}
export function newAssessment(p,cycleId,{collaborationMode='monthly',qualitySelfReviewVersion=0,assessmentScope='full'}={}){return {...(['ratings_only','hrbp_okr'].includes(assessmentScope)?{assessmentScope}:{}),...(qualitySelfReviewVersion===1?{qualitySelfReviewVersion:1}:{}),id:id(),cycleId,employeeId:p.id,employeeName:p.name,department:p.dept,departmentId:p.departmentId||null,departmentPathIds:[...(p.departmentPathIds||[])],departmentPath:p.departmentPath||p.dept,position:p.position||'',managerId:p.managerId,hrbpId:p.hrbpId,...(p.coHrbpIds?.length?{coHrbpIds:[...p.coHrbpIds]}:{}),hrdId:p.hrdId||null,...(p.hrbpSelf&&p.hrbpId===p.id?{hrbpSelf:true}:{}),hrbpSelfReviewAuthorized:p.hrbpId===p.id&&p.hrbpSelfReviewAuthorized===true,hrbpAssignmentSnapshot:{selfReviewAuthorized:p.hrbpId===p.id&&p.hrbpSelfReviewAuthorized===true,source:p.hrbpAssignmentSource||'manual',departmentId:p.hrbpRuleDepartmentId||null,departmentName:p.hrbpRuleDepartmentName||null,departmentPath:p.departmentPath||p.dept,hrbpId:p.hrbpId||null},collaborationMode,collaborationReviewerIds:[],collaborationAssignmentVersion:0,monthlyCollaborationEvaluations:{},status:'active',goalVersion:1,managerConfirmedAt:null,employeeConfirmedAt:null,components:{},redline:null,formVersion:FORM_TYPE,qualityCases:{},qualityEvaluations:{}};}
export function formMutate(s,u,action,b,ctx){
 const {a,t,ta,active,admin}=ctx,at=stamp();
 const asEmployee=x=>ensure(x.employeeId===u.id,'仅员工本人可填写',403);
 const manager=x=>ensure(x.managerId===u.id&&(x.employeeId!==u.id||pilotSelfManagerAuthorized(x,s.pilotWorkspace)),'仅直属上级可评分',403);
 const writeValues=(values,items)=>Object.fromEntries(items.map(i=>[i.key,score10(values?.[i.key])]));
 switch(action){
 case 'saveTaskSelf':active(ta);asEmployee(ta);if(isMonthlyCollaboration(ta))ensure(ta.monthlySubmission?.status!=='submitted','整月提交后须由上级退回再修改',409);ensure(['planned','returned'].includes(t.status),'提交后不能修改自评',409);t.selfEvaluation={timeliness:score10(b.timeliness),quality:score10(b.quality),at,actorId:u.id};t.result=text(b.result,10000);if(b.remark!=null){ensure(typeof b.remark==='string'&&b.remark.length<=2000,'备注不能超过2000字');t.remark=b.remark.trim();}ta.formVersion=FORM_TYPE;break;
 case 'scoreTask':active(ta);manager(ta);ensure(isMonthlyCollaboration(ta)?['submitted','accepted'].includes(t.status)&&ta.monthlySubmission?.status==='submitted':ta.employeeConfirmedAt&&t.status==='accepted',isMonthlyCollaboration(ta)?'请先由员工提交整月绩效':'请先完成签约与任务验收',409);t.managerEvaluation={timeliness:score10(b.timeliness),quality:score10(b.quality),comment:text(b.comment),actorId:u.id,at,taskVersion:t.version,submissionVersion:t.submissionVersion||0};ta.formVersion=FORM_TYPE;if(isMonthlyCollaboration(ta))t.status='accepted';break;
 case 'scoreCollaboration':{
  active(ta);ensure(!isMonthlyCollaboration(ta),'此考核采用独立的月度跨部门评分');ensure(t.cross&&t.status==='accepted','请先验收通过跨部门任务',409);
  const kind=b.kind==='manager'?'manager':'reviewer';ensure(kind==='manager'?ta.managerId===u.id:reviewersOf(t).includes(u.id),'不是该评价的指定评分人',403);
  t.collaborationEvaluations||={};t.collaborationEvaluations[kind==='manager'?'manager':'reviewer:'+u.id]={values:writeValues(b.values,template.collaboration),comment:text(b.comment),actorId:u.id,kind,at,taskVersion:t.version,submissionVersion:t.submissionVersion||0};ta.formVersion=FORM_TYPE;break;
 }
 // 一键带入上次考核的评分人：已有评分人的不动，上次评分人不能再用的留给HRBP手动指定。
 case 'carryMonthlyReviewers':{
  ensure(Array.isArray(b.assessmentIds)&&b.assessmentIds.length>0&&b.assessmentIds.length<=500,'请选择考核员工');const selected=b.assessmentIds.map(id=>s.assessments.find(a=>a.id===id));
  for(const as of selected){active(as);ensure(isHrbpOf(u,as)||u.roles.includes('admin'),'仅负责HRBP可指定评分人',403);ensure(as.employeeId!==u.id,'不能指定自己的跨部门评分人',403);}
  ensure(selected.filter(as=>carryReviewers(s,as,{by:u.id,at})).length,'没有可以带入的人员，请刷新后核对',409);break;
 }
 case 'assignMonthlyCollaboration':{
  ensure(Array.isArray(b.assessmentIds)&&b.assessmentIds.length>0&&b.assessmentIds.length<=200,'请选择考核员工');const ids=[...new Set(b.reviewerIds||[])];ensure(ids.length===2,'按原表请指定两位不同的跨部门评分人');const selected=b.assessmentIds.map(id=>s.assessments.find(a=>a.id===id));
  for(const as of selected){active(as);ensure(!tasksOnly(as),as.employeeName+'是产线员工，只考核工作任务，无需指定评分人',409);ensure(!noCross(as),as.employeeName+'不配置跨部门评分，无需指定评分人',409);ensure(moduleEnabled(as,'collaboration'),'本月跨部门评分已关闭',409);ensure(isMonthlyCollaboration(as),'请在月度跨部门评分中分派');ensure(isHrbpOf(u,as)||u.roles.includes('admin'),'仅负责HRBP可指定评分人',403);ensure(as.employeeId!==u.id||!!s.pilotWorkspace,'不能指定自己的跨部门评分人',403);for(const id of ids){const p=s.people.find(p=>p.id===id);ensure(p?.active,(p?.name?p.name+'：':'')+'评分人不存在或已停用，请移除后重新选择');ensure(p.id!==as.employeeId,'跨部门评分不能指定员工本人');ensure(p.dept&&p.dept!==as.department,'请选择员工所在部门之外的评分人');}if(reassignNeedsReason(as)&&JSON.stringify([...monthlyReviewersOf(as)].sort())!==JSON.stringify([...ids].sort()))text(b.reason);}
  for(const as of selected){if(JSON.stringify([...monthlyReviewersOf(as)].sort())===JSON.stringify([...ids].sort()))continue;if(monthlyReviewersOf(as).length)(as.collaborationAssignmentHistory||=[]).push({reviewerIds:monthlyReviewersOf(as),assignmentVersion:as.collaborationAssignmentVersion,evaluations:structuredClone(as.monthlyCollaborationEvaluations||{}),recommendationReview:structuredClone(as.collaborationRecommendationReview||null),reason:b.reason,actorId:u.id,at});delete as.pilotCollaborationOverride;delete as.collaborationRecommendationReview;delete as.collaborationCarriedFrom;
   // Replacing one reviewer keeps the other reviewer's valid score (re-stamped to the new round); only the new reviewer is asked to score.
   const oldIds=monthlyReviewersOf(as),oldVersion=as.collaborationAssignmentVersion,newVersion=(oldVersion||0)+1,prev=as.monthlyCollaborationEvaluations||{};
   as.monthlyCollaborationEvaluations=Object.fromEntries(ids.filter(id=>oldIds.includes(id)&&prev[id]).map(id=>[id,prev[id].assignmentVersion===oldVersion?{...prev[id],assignmentVersion:newVersion}:prev[id]]));
   const carry=as.collaborationCarry?.version===oldVersion?as.collaborationCarry.from||{}:{};as.collaborationCarry={version:newVersion,from:Object.fromEntries(ids.filter(id=>oldIds.includes(id)).map(id=>[id,carry[id]??oldVersion]))};
   as.collaborationReviewerIds=ids;as.collaborationAssignmentVersion=newVersion;as.collaborationAddedReviewerIds=ids.filter(id=>!oldIds.includes(id));as.collaborationAssignedBy=u.id;as.collaborationAssignedAt=at;}break;
 }
 case 'scoreMonthlyCollaboration':{
  active(a);ensure(moduleEnabled(a,'collaboration'),'本月跨部门评分已关闭',409);ensure(!a.moduleParticipationVersion||b.moduleVersion===a.moduleParticipationVersion,'考评项目已更新，请刷新后重新评分',409);ensure(isMonthlyCollaboration(a),'此考核不采用月度跨部门评分');ensure(monthlyReviewersOf(a).includes(u.id)&&(a.employeeId!==u.id||pilotCollaborationOverride(a,s.pilotWorkspace)),'不是本月指定的跨部门评分人',403);ensure(collaborationReady(a),a.monthlySubmission?.status==='returned'?'员工正在修改自评，重新提交后再评分':'请等待HRBP确认考评表',409);ensure(b.assignmentVersion===a.collaborationAssignmentVersion&&b.submissionId===collaborationContext(a),'评分轮次已变更，请刷新',409);a.monthlyCollaborationEvaluations||={};a.monthlyCollaborationEvaluations[u.id]={values:writeValues(b.values,template.collaboration),comment:text(b.comment),actorId:u.id,at,assignmentVersion:a.collaborationAssignmentVersion,submissionId:collaborationContext(a)};break;
 }
 case 'saveQualityCases':{
  ensure(moduleEnabled(a,'quality'),'本月核心素质已关闭',409);
  active(a);ensure(a.employeeId!==u.id||a.monthlySubmission?.status!=='submitted','整月已提交，请等待上级退回后再修改',409);ensure(a.employeeId===u.id||a.managerId===u.id||u.roles.includes('admin'),'无权填写典型事例',403);ensure(!setupGate(s,a),gateText(setupGate(s,a)),409);const cases=Object.fromEntries(template.quality.map(i=>{if(!qualitySelfReviewRequired(a))return [i.key,text(b.cases?.[i.key],4000)];const value=b.cases?.[i.key]??'';ensure(typeof value==='string'&&value.length<=4000,'事项说明须为文字，最多4000字');return [i.key,value.trim()];}));
  if(JSON.stringify(cases)!==JSON.stringify(a.qualityCases||{})){if(qualitySelfReviewRequired(a)&&Object.keys(a.qualityEvaluations||{}).length)(a.qualityEvaluationHistory||=[]).push({evaluations:structuredClone(a.qualityEvaluations),reason:'自评原因变更',actorId:u.id,at});if(a.qualitySelfEvaluation){(a.qualitySelfEvaluationHistory||=[]).push(structuredClone(a.qualitySelfEvaluation));a.qualitySelfEvaluation=null;}a.qualityScoringRound=(a.qualityScoringRound||0)+1;a.qualityEvaluations={};}a.qualityCases=cases;a.formVersion=FORM_TYPE;break;
 }
 case 'saveQualitySelfEvaluation':saveQualitySelfReview(s,u,a,b,at);a.formVersion=FORM_TYPE;break;
 case 'scoreQuality':{
  ensure(moduleEnabled(a,'quality'),'本月核心素质已关闭',409);
  if(a?.reassessmentHistory?.length)ensure(b.submissionId===a.monthlySubmission?.id&&b.qualityRound===(a.qualityScoringRound||0),'评分轮次已变更，请刷新后重新评分',409);
  if(qualitySelfReviewRequired(a)){ensure(a.monthlySubmission?.status==='submitted','请等待员工提交核心素质自评和原因',409);ensure(qualitySelfReviewComplete(a),'员工核心素质自评尚未完成',409);}
  active(a);ensure(['manager','hrbp'].includes(b.kind),'评价身份无效');ensure(b.kind==='manager'?a.managerId===u.id:isHrbpOf(u,a),'不是该模块的评分人',403);ensure(a.employeeId!==u.id||(b.kind==='hrbp'&&a.hrbpSelfReviewAuthorized===true)||(b.kind==='manager'&&pilotSelfManagerAuthorized(a,s.pilotWorkspace)),'HRBP本人兼任规则尚未明确，不能进行本人的正式评分',403);
  if(!qualitySelfReviewRequired(a))ensure(template.quality.every(i=>a.qualityCases?.[i.key]?.trim()),'请先补齐当月典型事例',409);a.qualityEvaluations||={};a.qualityEvaluations[b.kind]={values:writeValues(b.values,template.quality),comment:text(b.comment),at,actorId:u.id};a.formVersion=FORM_TYPE;break;
 }
 case 'scoreTalent':{
  active(a);ensure(a.monthlySubmission?.status==='submitted','请等待员工提交自评',409);scoreTalent(a,u,b,at);break;
 }
 case 'requestBonus':{
  active(a);asEmployee(a);ensure(typeof b.points==='number'&&b.points>0&&b.points<=10,'申请加分须大于0且不超过10');if(a.bonus)(a.bonusHistory||=[]).push(structuredClone(a.bonus));a.bonus={id:id(),points:b.points,reason:text(b.reason),status:'pending_manager',requestedAt:at,requestedBy:u.id,approvals:{}};a.formVersion=FORM_TYPE;break;
 }
 case 'approveBonus':{
  active(a);const bonus=a.bonus;ensure(bonus&&['pending_manager','pending_hrd'].includes(bonus.status),'没有待处理的加分申请',409);ensure(['approve','reject'].includes(b.decision),'审批结论无效');
  const kind=bonus.status==='pending_manager'?'manager':'hrd',expected=kind==='manager'?a.managerId:a.hrdId;ensure(expected&&expected===u.id,'不是当前加分审批人',403);ensure(a.managerId!==a.hrdId,'上级与HRD须由不同人员审批',409);
  bonus.approvals[kind]={actorId:u.id,decision:b.decision,comment:text(b.comment),at};bonus.status=b.decision==='reject'?'rejected':kind==='manager'?'pending_hrd':'approved';break;
 }
 case 'clearRedline':active(a);admin();text(b.reason);a.redline=null;break;
 case 'enrollCycle':{
  admin();const cycle=s.cycles.find(c=>c.id===b.cycleId);ensure(cycle,'考核月份不存在');ensure(s.assessments.filter(a=>a.cycleId===cycle.id).every(a=>a.status==='active'),'本月已有发布结果，不能扩大名单',409);delete cycle.partial;
  for(const p of s.people.filter(p=>eligibleForAssessment(s,p)&&!rosterExcluded(s,cycle.id,p.id)))if(!cycle.regular&&cycleKind(s,p,cycle)&&!s.assessments.some(a=>a.cycleId===cycle.id&&a.employeeId===p.id))enrollForm(s,p,cycle);break;
 }
 case 'createPerson':{
  admin();const personId=b.personId?.trim()||id();ensure(/^[A-Za-z0-9_-]{1,100}$/.test(personId),'员工编号只能使用字母、数字、下划线和短横线');ensure(!s.people.some(p=>p.id===personId),'员工编号已存在');
  s.people.push({id:personId,name:text(b.name,80),dept:text(b.dept,80),roles:[],active:true,managerId:null,hrbpId:null,hrdId:null});
  formMutate(s,u,'savePerson',{...b,personId},{...ctx});break;
 }
 case 'savePerson':{
  admin();const p=s.people.find(p=>p.id===b.personId);ensure(p,'人员不存在');
  // 打开编辑弹窗后如有人改过这个人员，不覆盖，请重新打开再改。
  if(typeof b.expected==='string')ensure(b.expected===personFingerprint(p),'该人员刚被其他人修改，请关闭弹窗后重新打开再保存',409);const roles=Array.isArray(b.roles)?b.roles:p.roles;ensure(roles.every(r=>PERSON_ROLES.includes(r)),'角色无效');ensure(p.id!==u.id||(roles.includes('admin')&&b.active!==false),'不能停用或移除自己的管理员权限');
  // People in the Feishu department tree get their HRBP from 架构管理 only; the form can set it only for people outside the tree.
  const inTree=!!(p.departmentId||p.departmentPathIds?.length);const managerId=b.managerId||null,hrbpId=inTree?p.hrbpId||null:b.hrbpId||null,hrdId=b.hrdId||null;ensure(managerId!==p.id,'不能将自己设为直属上级');for(const ref of [managerId,hrbpId,hrdId].filter(Boolean))ensure(s.people.some(x=>x.id===ref&&x.active),'关联人员不存在或已停用');
  if(hrbpId){ensure(hrbpId!==p.id||p.hrbpSelf===true||p.hrbpSelfReviewAuthorized===true||hrbpForPerson(s,p).selfReviewAuthorized===true,'HRBP本人兼任规则尚未明确');ensure(s.people.find(x=>x.id===hrbpId).roles.includes('hrbp'),'HRBP需要相应角色');}if(hrbpId!==p.hrbpId){delete p.hrbpSelf;p.hrbpSelfReviewAuthorized=hrbpId===p.id&&hrbpForPerson(s,p).selfReviewAuthorized===true;p.hrbpAssignmentSource='manual';p.hrbpIssue=null;p.hrbpRuleDepartmentId=null;p.hrbpRuleDepartmentName=null;}if(hrdId)ensure(s.people.find(x=>x.id===hrdId).roles.includes('hrd'),'HRD需要相应角色');
  if(typeof b.email==='string'){const email=b.email.trim().slice(0,200);ensure(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'邮箱格式不正确');p.email=email;}
  // 员工类型（正式员工 / 试用期员工 / 产线员工）在“人员与组织关系”的编辑弹窗中随人员一起维护。
  if(b.personType!==undefined){ensure(Object.hasOwn(PERSON_TYPES,b.personType),'请选择员工类型');applyPersonType(p,b.personType,u,at);regradePublishedForType(s,u,p.id,at,assessmentMonthNow(new Date(at)));}
  else if(b.staffCategory!==undefined){ensure(['staff','production'].includes(b.staffCategory),'请选择员工类别');if((p.staffCategory==='production'?'production':'staff')!==b.staffCategory){p.staffCategory=b.staffCategory;p.staffCategoryChangedAt=at;p.staffCategoryChangedBy=u.id;}}
  if(Array.isArray(b.coHrbpIds)&&!inTree){const co=[...new Set(b.coHrbpIds)].filter(x=>x&&x!==hrbpId&&x!==p.id);ensure(!co.length||hrbpId,'请先选择主责HRBP');for(const x of co)ensure(s.people.some(y=>y.id===x&&y.active&&y.roles.includes('hrbp')),'共同负责的HRBP不存在、已停用或没有HRBP角色');if(co.length)p.coHrbpIds=co;else delete p.coHrbpIds;}
  Object.assign(p,{name:text(b.name,80),dept:text(b.dept,80),position:typeof b.position==='string'?b.position.trim().slice(0,100):p.position||'',managerId,hrbpId,hrdId,roles,active:b.active!==false});if(b.assessPlan!==undefined)applyAssessPlan(s,u,p,b.assessPlan,at);break;
 }
 default:return false;
 }
 return true;
}

// 按员工类型定级：产线员工按产线标准（优先），试用期员工只看当月总分；正式员工沿用评分规则的等级（base）。
// 试用期员工：上月试用期结果用于连续两个月的复核提示。
export function typeGrade(s,a,{etype,category,finalScore,grade,gradeReason,gateStatus}){
 if(category==='production'){const red=zeroOrRedline(s,a);if(red)finalScore=0;const result=evaluateProductionGrade({total:finalScore,redline:red});return {finalScore,...pickGrade(result)};}
 if(etype==='probation'){const month=s.cycles.find(c=>c.id===a.cycleId)?.month||'',pm=month?new Date(month+'-01T00:00:00Z'):null;if(pm)pm.setUTCMonth(pm.getUTCMonth()-1);const prevCycle=pm&&!isRegular(a)&&monthCycle(s,pm.toISOString().slice(0,7)),prev=prevCycle&&s.assessments.find(x=>x.cycleId===prevCycle.id&&x.employeeId===a.employeeId&&x.status!=='active'&&x.calculationSnapshot?.employmentType==='probation');
  const red=zeroOrRedline(s,a);if(red)finalScore=0;const result=evaluateProbationGrade({total:finalScore,redline:red,previousTotal:prev?.finalScore??null});return {finalScore,...pickGrade(result)};}
 return {finalScore,grade,gradeReason,gateStatus};
}
const pickGrade=r=>({grade:r.grade,gradeReason:r.gradeReason,gateStatus:r.gateStatus});
const TYPE_NAME=(etype,category)=>category==='production'?'产线员工':etype==='probation'?'试用期员工':'正式员工';
// 已发布未归档的结果，发布时的员工类型与人员当前类型不一致时，给出按当前类型重新定级的结果；一致则返回 null。
function typeGradePlan(s,p,a){
 if(isQuarter(a)||isRegular(a))return null;
 const snap=a.calculationSnapshot,etype=employmentType(p),category=staffCategory(p),oldE=snap.employmentType==='probation'?'probation':'regular',oldC=snap.staffCategory==='production'?'production':'staff';
 if(oldE===etype&&oldC===category)return null;
 // 正式员工口径的等级：发布时已记录则直接用；发布时本就是正式员工则就是当时的等级；否则按评分规则重算。
 const base=snap.baseGrade!==undefined?{grade:snap.baseGrade,gradeReason:snap.baseGradeReason,gateStatus:snap.baseGateStatus}
  :oldE==='regular'&&oldC==='staff'?{grade:snap.grade,gradeReason:snap.gradeReason,gateStatus:snap.gateStatus}
  :snap.gradingPolicy===GRADING_POLICY_ID?pickGrade(evaluateGrade({total:a.finalScore,work:snap.work,quality:snap.quality,redline:zeroOrRedline(s,a)})):{grade:snap.grade,gradeReason:snap.gradeReason,gateStatus:snap.gateStatus};
 // 本月有关闭的项目、没有总分时不定级，只更新类型。
 const graded=typeof a.finalScore==='number';
 return {etype,category,base,graded,fromType:TYPE_NAME(oldE,oldC),toType:TYPE_NAME(etype,category),result:graded?typeGrade(s,a,{etype,category,finalScore:a.finalScore,...base}):null};
}
const publishedInMonth=(s,month,ok)=>{const cycle=monthCycle(s,month);return cycle?s.assessments.filter(x=>x.cycleId===cycle.id&&ok(x)&&x.status==='published'&&x.formVersion===FORM_TYPE&&x.calculationSnapshot):[];};
// 等级仍按旧员工类型的已发布结果（例如发布时还没有试用期定级），供管理员核对后一次更新。
export function typeGradeMismatches(s,month){
 return publishedInMonth(s,month,()=>true).flatMap(a=>{const p=s.people.find(x=>x.id===a.employeeId),plan=p&&typeGradePlan(s,p,a);
  return plan?.graded?[{id:a.id,month,name:a.employeeName,department:p.departmentPath||a.department||'',finalScore:a.finalScore,fromType:plan.fromType,toType:plan.toType,fromGrade:a.grade,toGrade:plan.result.grade}]:[];});
}
// 修改员工类型后：正在考核的月份里，已发布但未归档的结果按新类型重新定级（总分不变，只改等级）。
// 更早的月份、已归档的结果不变。返回重新定级的记录，便于提示。
export function regradePublishedForType(s,u,personId,at,month){
 const p=s.people.find(x=>x.id===personId);if(!p)return [];
 const done=[];
 for(const a of publishedInMonth(s,month,x=>x.employeeId===p.id)){
  const plan=typeGradePlan(s,p,a);if(!plan)continue;
  const snap=a.calculationSnapshot;Object.assign(snap,{employmentType:plan.etype,staffCategory:plan.category});
  if(!plan.graded)continue;
  const {base,result:r}=plan,entry={at,by:u.id,byName:u.name,month,fromType:plan.fromType,toType:plan.toType,fromGrade:a.grade,toGrade:r.grade,finalScore:a.finalScore};
  Object.assign(snap,{baseGrade:base.grade,baseGradeReason:base.gradeReason,baseGateStatus:base.gateStatus,grade:r.grade,gradeReason:r.gradeReason,gateStatus:r.gateStatus});
  a.grade=r.grade;a.gradeReason=r.gradeReason;(a.typeRegrades||=[]).push(entry);a.typeRegrade=entry;done.push({id:a.id,name:a.employeeName,...entry});
 }
 return done;
}
