import {isHrbpOf,isFormStandIn} from './hrbp-of.mjs';
import {activeZero,adjustRulesMutate,adjustRulesView,adjustApplies,adjustProblem,saveScoreAdjust,saveExtraRules,suggestProblem,suggestScoreAdjust,withdrawScoreSuggestion} from './score-adjust.mjs';
import {submitHrbpReview,setDirectScore} from './hrbp-review.mjs';
import {noteTaskLink,removeTaskLink,taskLinksView,taskLinksOf,applyTaskLink} from './task-links.mjs';
import {saveFormSetup} from './form-setup.mjs';
import {setFormPlan,confirmForms} from './form-confirm.mjs';
import {setupGate} from './form-setup-state.mjs';
import {submitManagerReview} from './manager-review.mjs';
import {scopedSubmissionActions,validateSubmissionRevision} from './submission-concurrency.mjs';
import {canPublishResult,publishingView,resultMailContent,resultPublisher,testMailContent} from './result-publishing.mjs';
import {moduleEnabled,allModulesDisabled,collaborationReady,collaborationContext} from './module-policy.mjs';
import {setAssessmentModules} from './module-control.mjs';
import {ACCOUNT_DISABLED_MESSAGE,ACCOUNT_BINDING_CONFLICT_MESSAGE,feishuPersonBinding} from './person-identity.mjs';
// Shared business engine: Cloudflare D1 and self-hosted SQLite use the same CAS store.
import {canReadFull,canReadArchive,canReturnForReassessment,scopedPeople,reviewerCandidates,PERSON_ROLES} from './data-access.mjs';
import {returnForReassessment,returnToScorer,scorerReturnTargets} from './reassessment.mjs';
import {confirmExternalOkr,reopenExternalOkr,resetExternalOkr} from './external-okr.mjs';
import {hrbpOkrSource} from './hrbp-okr-source.mjs';
import {importHrbpOkr} from './hrbp-okr-import.mjs';
import {reviewerMasker,maskAssessmentForEmployee,maskTaskForEmployee,maskArchiveForEmployee,archiveForReader} from './reviewer-privacy.mjs';
import {pilotCollaborationBinding} from './pilot-collaboration.mjs';
import {isRatingsOnly,isHrbpOkr,workInputsDisabled} from './assessment-scope.mjs';
import {authorizePilot,pilotPublic,pilotEntriesFor} from './pilot-workspace.mjs';
import {fifthWorkday,defaultCycleId,assessmentMonthNow} from './assessment-period.mjs';
export {fifthWorkday} from './assessment-period.mjs';
import {schemeMutate,ruleAvailable} from './scheme-management.mjs';
import {bindMissingRules} from './cycle-rule.mjs';
import {syncProductionForms} from './assess-setup.mjs';
import {AppError} from './errors.mjs';
import {assessmentWorkflowEnabled,assessmentWorkflowReason,currentAssessment} from './assessment-eligibility.mjs';
import {rosterMutate,rosterView,relationCandidates} from './cycle-roster.mjs';
import {employmentMutate} from './employment-type.mjs';
import {workSheetMutate,workSheetMonth,workSheetProblem,sheetTasksLocked,maskSheetForEmployee,clearSheetScores,sheetHasManagerScores,managerSheetPending} from './work-sheet.mjs';
import {quarterMutate,quarterView,clearTalent} from './quarter-review.mjs';
import {assessmentSheet} from './assessment-sheet.mjs';
import {singleSheetWorkbookBytes} from './single-sheet-xlsx.mjs';
import {isQuarter,isRegular,monthCycle} from './assess-kind.mjs';
import {setupMutate,enrollWaiting,launchView,openCyclePreview,nextOpenMonth} from './assess-setup.mjs';
import {hrbpIdsOf} from './hrbp-of.mjs';
import {relationsMutate,syncOutOfDateAssessments} from './person-relations.mjs';
import {disabledContacts,enablePeople} from './enable-people.mjs';
import {historyMutate,historyView} from './history-import.mjs';
import {resultHistory} from './result-history.mjs';
import {orgMutate,orgView} from './org-structure.mjs';
import {performanceReports} from './performance-report.mjs';
import {workspaceAccess} from './workspace-access.mjs';
import {monthlyFormMutate,monthlyFormCandidate,monthlyFormRoles,ownMonthlyDrafts,monthlyFormSource} from './monthly-form.mjs';
import {cycleProgress,cycleReportSheets,scopedProgress} from './cycle-progress.mjs';
import {sheetsWorkbookBytes} from './exports.mjs';
import {isMonthlyCollaboration,monthlyReviewersOf} from './monthly-collaboration.mjs';
import {GRADING_POLICY_ID,GRADE_BANDS} from './grade-policy.mjs';
export {AppError} from './errors.mjs';
import {FORM_TYPE,FORM_TEMPLATE,reviewersOf,formPreview,formMutate,newAssessment,score10,validateFormRule,regradePublishedForType,typeGradeMismatches} from './form-engine.mjs';
import {checkAttach,addSheetFile,removeSheetFile,findSheetFile,FILE_BYTES} from './sheet-files.mjs';
import {addMessageEvent,eventCurrent,afterMessageAction,returnMonthly,validateMonthlySubmission} from './app-events.mjs';
const fail=(ok,msg,status=400)=>{if(!ok)throw new AppError(msg,status);};
export const uid=()=>crypto.randomUUID();
export const now=()=>new Date().toISOString();
export const monthNow=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit'}).format(new Date());
const clean=(v,max=2000)=>{fail(typeof v==='string'&&v.trim().length>0&&v.length<=max,'请填写完整内容，且不要超过长度限制');return v.trim();};
const date=(v)=>{fail(/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'日期无效');return v;};
const month=(v)=>{fail(/^\d{4}-(0[1-9]|1[0-2])$/.test(v),'月份无效');return v;};
const finite=(v,min,max)=>{fail(typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max,`数值须在 ${min}—${max} 之间`);return v;};
export function emptyState(){return {people:[],cycles:[],assessments:[],tasks:[],calendar:{},rules:[],audit:[],archives:[]};}
export function demoState({legacy=false}={}){
 const s=emptyState(); s.people=[
 {id:'lin',name:'林悦',dept:'产品设计部',managerId:'zhou',hrbpId:'chen',roles:[],active:true},
 {id:'zhou',name:'周宁',dept:'产品设计部',managerId:null,hrbpId:'chen',roles:['manager'],active:true},
 {id:'chen',name:'陈嘉',dept:'人力资源部',managerId:null,hrbpId:null,roles:['hrbp','admin'],active:true},
 {id:'xu',name:'许航',dept:'研发工程部',managerId:null,hrbpId:'chen',roles:[],active:true},
 {id:'he',name:'何澄',dept:'品牌市场部',managerId:'zhou',hrbpId:'chen',roles:[],active:true}];
 const current=monthNow(),d=new Date(current+'-01');d.setUTCMonth(d.getUTCMonth()-1);const previous=d.toISOString().slice(0,7);
 for(const m of [previous,current]){const c={id:'c-'+m,month:m,due:fifthWorkday(m),calendarConfirmed:false,openedAt:now(),ruleId:null};s.cycles.push(c);for(const person of s.people.filter(p=>['lin','he'].includes(p.id)))s.assessments.push({id:'a-'+m+'-'+person.id,cycleId:c.id,employeeId:person.id,employeeName:person.name,department:person.dept,managerId:person.managerId,hrbpId:person.hrbpId,status:'active',goalVersion:1,managerConfirmedAt:now(),employeeConfirmedAt:m===previous?now():null,components:{},redline:null});}
 const last=s.assessments.find(a=>a.employeeId==='lin'),cur=s.assessments.find(a=>a.employeeId==='lin'&&a.cycleId==='c-'+current);
 const add=(a,title,standard,weight,cross,status,reviewerId=null,result='')=>{s.tasks.push({id:uid(),assessmentId:a.id,title,standard,due:a===cur?current+'-25':previous+'-28',weight,cross,status,reviewerId,result,attachments:[],versions:[],reviews:[],version:1,createdAt:now()});};
 add(cur,'T2 新品结构方案设计','交付完整三维模型、关键尺寸图和结构评审纪要；通过研发可制造性评审。',50,true,'planned','xu');
 add(cur,'包装与说明书设计优化','完成包装信息检查、说明书改版与物料签样，归档确认记录。',30,true,'planned');
 add(cur,'设计规范知识库更新','补充 3 个项目案例，整理可复用的结构设计检查项。',20,false,'planned');
 add(last,'T2 结构样机交付','样机装配完成，提交测试报告并通过研发验收。',60,true,'submitted','xu','已完成样机装配及首轮测试，关键尺寸与图纸一致，请验收。');
 add(last,'产品视觉物料交付','交付主视觉与详情页源文件，经品牌部门确认。',40,true,'returned','he','首版设计已提交，待补充移动端适配图。');
 s.tasks.at(-1).reviews.push({actorId:'he',name:'何澄',decision:'returned',comment:'请补充移动端适配图和最终源文件。',at:now()});
 const h=s.assessments.find(a=>a.employeeId==='he'&&a.cycleId==='c-'+current);add(h,'11 月品牌活动视觉','完成全渠道活动视觉素材并按期上线。',100,true,'planned','lin');
 s.audit.push({id:uid(),at:now(),actorId:'system',actorName:'系统',action:'初始化虚构试点数据',target:'试点工作区'});if(!legacy){for(const a of s.assessments){a.collaborationMode='monthly';a.collaborationReviewerIds=a.employeeId==='lin'?['xu','he']:['xu','lin'];a.collaborationAssignmentVersion=1;a.monthlyCollaborationEvaluations={};}for(const t of s.tasks){t.cross=false;t.reviewerId=null;t.reviewerIds=[];}}return s;
}
export const isAdmin=u=>u.roles.includes('admin');
export const canManage=(u,a)=>isAdmin(u)||a.managerId===u.id||isHrbpOf(u,a);
export const canSee=(u,a,s)=>u.id===a.employeeId||canReadFull(s,u,a)||(isMonthlyCollaboration(a)?collaborationReady(a)&&monthlyReviewersOf(a).includes(u.id):s.tasks.some(t=>t.assessmentId===a.id&&reviewersOf(t).includes(u.id)));
export const taskVisible=(u,t,a,s)=>u.id===a.employeeId||(s?canReadFull(s,u,a):canManage(u,a))||(isMonthlyCollaboration(a)?collaborationReady(a)&&monthlyReviewersOf(a).includes(u.id):reviewersOf(t).includes(u.id));
export function actorFor(s,id){const u=s.people.find(p=>p.id===id);fail(u,'人员未导入或账号未获授权',403);fail(u.active,ACCOUNT_DISABLED_MESSAGE,403);return u;}
export function view(s,u,demo){
 const visible=s.assessments.filter(a=>(a.status!=='active'||s.people.some(p=>p.id===a.employeeId&&p.active===true))&&canSee(u,a,s));
 const assessments=visible.map(a=>{
  if(a.employeeId!==u.id&&!canReadFull(s,u,a)&&isMonthlyCollaboration(a)&&collaborationReady(a)&&monthlyReviewersOf(a).includes(u.id))return {id:a.id,cycleId:a.cycleId,employeeId:a.employeeId,employeeName:a.employeeName,department:a.department,position:a.position,status:a.status,kind:a.kind,quarter:a.quarter,reviewOnly:true,assessmentScope:a.assessmentScope,collaborationMode:'monthly',moduleParticipation:a.moduleParticipation,moduleParticipationVersion:a.moduleParticipationVersion,moduleWorkflowId:a.moduleWorkflowId,collaborationStartedByExemption:a.collaborationStartedByExemption,crossStartedAt:a.crossStartedAt,collaborationReviewerIds:[u.id],collaborationAssignmentVersion:a.collaborationAssignmentVersion,monthlySubmission:a.monthlySubmission?{id:a.monthlySubmission.id,status:a.monthlySubmission.status}:null,monthlyCollaborationEvaluations:a.monthlyCollaborationEvaluations?.[u.id]?{[u.id]:a.monthlyCollaborationEvaluations[u.id]}:{}};
  if(a.employeeId!==u.id&&!canReadFull(s,u,a))return {id:a.id,cycleId:a.cycleId,employeeId:a.employeeId,employeeName:a.employeeName,department:a.department,status:a.status,reviewOnly:true};
  const cycleMonth=s.cycles.find(c=>c.id===a.cycleId)?.month;const previous=cycleMonth?new Date(cycleMonth+'-01T00:00:00Z'):null;if(previous)previous.setUTCMonth(previous.getUTCMonth()-1);
  const previousCycle=isRegular(a)?null:monthCycle(s,previous?.toISOString().slice(0,7));const previousScore=s.assessments.find(x=>x.cycleId===previousCycle?.id&&x.employeeId===a.employeeId&&x.status!=='active')?.finalScore??null;
  const chosen=s.rules.find(r=>r.id===s.cycles.find(c=>c.id===a.cycleId)?.ruleId),preview=formPreview(s,a,chosen);
  const sheetKind=a.employeeId===u.id?'employee':isHrbpOf(u,a)?'hrbp':null,sheet={workSheet:a.employeeId===u.id?maskSheetForEmployee(a,a.workSheet):a.workSheet,workSheetHistory:undefined,workSheetAccess:workSheetMonth(s,a)?{kind:sheetKind,problem:sheetKind?workSheetProblem(s,u,a,sheetKind):null,...(sheetKind==='employee'?{locked:sheetTasksLocked(s,a)}:{}),...(isFormStandIn(u,a)?{standIn:workSheetProblem(s,u,a,'hrbp')}:{}),...(a.managerId===u.id&&a.employeeId!==u.id?{managerProblem:workSheetProblem(s,u,a,'manager')}:{})}:null,scoreAdjust:a.employeeId===u.id&&a.status==='active'?undefined:a.scoreAdjust,scoreAdjustHistory:undefined,extraAdjustRules:a.employeeId===u.id&&a.status==='active'?undefined:a.extraAdjustRules,extraAdjustRulesHistory:undefined,formConfirm:undefined,setupGate:setupGate(s,a),scoreAdjustAccess:adjustApplies(s,a)?{canEdit:adjustProblem(s,u,a)===null,canSuggest:suggestProblem(s,u,a)===null}:null};
  // 本人看不到加减分建议，也不提示有建议待审核。
  if(a.employeeId===u.id&&preview.blockers)preview.blockers=preview.blockers.filter(x=>!/^有\d+条加减分建议/.test(x));
  // 被考核的上级、部门负责人对本人的考核单没有查看权限之外的特权：发布前同样看不到自己的评分。
  const ownForm=a.employeeId===u.id&&!isAdmin(u)&&!isHrbpOf(u,a);
  if((canReadFull(s,u,a)&&!ownForm)||a.status!=='active')return {...a,...sheet,pausedWorkDrafts:undefined,reassessmentDraftHistory:undefined,kindHistory:undefined,access:{canReadFull:canReadFull(s,u,a),readOnly:!canManage(u,a),canReturnForReassessment:canReturnForReassessment(u,a),returnTargets:canReturnForReassessment(u,a)?scorerReturnTargets(s,a).filter(t=>t.recipientId!==u.id||t.target==='employee'):[]},formRoles:monthlyFormRoles(a,u,s.pilotWorkspace),monthlyFormDrafts:ownMonthlyDrafts(a,u,s.pilotWorkspace),preview,position:a.position||'',previousScore};
  return {...a,...sheet,pausedWorkDrafts:undefined,reassessmentDraftHistory:undefined,kindHistory:undefined,reassessmentHistory:(a.reassessmentHistory||[]).map(({id,at,actorName,reason})=>({id,at,actorName,reason})),formRoles:monthlyFormRoles(a,u,s.pilotWorkspace),monthlyFormDrafts:ownMonthlyDrafts(a,u,s.pilotWorkspace),hrbpOkrEvaluation:undefined,hrbpOkrHistory:undefined,externalOkr:undefined,externalOkrHistory:undefined,talentEvaluations:undefined,talentHistory:undefined,components:{},qualityEvaluations:{},qualityEvaluationHistory:undefined,monthlyCollaborationEvaluations:{},collaborationAssignmentHistory:undefined,previousScore,preview:{ruleApproved:preview.ruleApproved,ruleName:preview.ruleName,blockers:preview.blockers,ready:false}};
 });
 // The employee never sees who their cross-department reviewers are (own form, tasks and archive).
 const maskers=new Map(),maskerFor=a=>{if(!maskers.has(a.id))maskers.set(a.id,reviewerMasker(s.people,a,s.tasks.filter(t=>t.assessmentId===a.id)));return maskers.get(a.id);};
 for(const [i,x] of assessments.entries()){const a=s.assessments.find(a=>a.id===x.id);if(a?.employeeId===u.id&&!x.reviewOnly)assessments[i]=maskAssessmentForEmployee(maskerFor(a),x);}
 const tasks=s.tasks.filter(t=>{const a=s.assessments.find(a=>a.id===t.assessmentId);return a&&visible.some(v=>v.id===a.id)&&!workInputsDisabled(a)&&taskVisible(u,t,a,s);}).map(t=>{
  const a=s.assessments.find(a=>a.id===t.assessmentId);if(canReadFull(s,u,a)||(a.employeeId===u.id&&a.status!=='active'))return t;
  const own=a.employeeId===u.id;
  const trim=v=>({...v,managerEvaluation:undefined,collaborationEvaluations:own?{}:Object.fromEntries(Object.entries(v.collaborationEvaluations||{}).filter(([key])=>key==='reviewer:'+u.id)),evaluationHistory:undefined,selfEvaluation:own?v.selfEvaluation:undefined});
  return {...trim(t),versions:t.versions.map(trim)};
 });
 for(const [i,t] of tasks.entries()){const a=s.assessments.find(a=>a.id===t.assessmentId);if(a?.employeeId===u.id)tasks[i]=maskTaskForEmployee(maskerFor(a),t);}
 const audit=s.audit.filter(e=>{
  if(isAdmin(u))return true;
  const targets=e.targets||[e.target];
  return targets.length&&targets.every(id=>{
   const as=s.assessments.find(a=>a.id===id)||s.assessments.find(a=>s.tasks.some(t=>t.id===id&&t.assessmentId===a.id));
   if(!as)return false;
   // 先看是不是本人的考核单：上级、HRBP看自己的动态时同样不能看到谁评了分。
   if(as.employeeId===u.id)return e.actorId===u.id||!(e.action==='returnToScorer'&&e.details?.target!=='employee')&&!['assign','assignMonthlyCollaboration','clearScores','score','scoreTask','scoreQuality','scoreTalent','scoreCollaboration','scoreMonthlyCollaboration','saveMonthlyFormDraft','submitMonthlyForm','saveHrbpOkr','importHrbpOkr','setDirectScore','saveScoreAdjust','saveExtraRules','suggestScoreAdjust','withdrawScoreSuggestion','submitHrbpReview','submitManagerReview','scoreWorkSheet','importWorkSheets','removeWorkSheet','syncExternalOkr','confirmExternalOkr','reopenExternalOkr','recordCandidateOkr','withdrawCandidateOkr'].includes(e.action);
   if(canReadFull(s,u,as))return true;
   return e.actorId===u.id&&canSee(u,as,s);
  });
 }).slice(-100).reverse().map(e=>isAdmin(u)||e.actorId===u.id?e:{...e,details:undefined});
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
 const bonusInbox=s.assessments.filter(a=>!workInputsDisabled(a)&&currentAssessment(s,a)&&a.bonus&&(a.managerId===u.id||a.hrdId===u.id||isAdmin(u))).map(a=>({assessmentId:a.id,cycleId:a.cycleId,employeeName:a.employeeName,department:a.department,managerId:a.managerId,hrdId:a.hrdId,bonus:a.bonus}));
 return {user:{...u,feishuOpenId:undefined},demo,workspace:workspaceAccess(s,u),assessmentScope:s.assessmentScope||'full',version:'0.64.2',results:resultHistory(s,u),org:orgView(s,u),reports:performanceReports(s,u),history:historyView(s,u),roster:rosterView(s,u),quarter:quarterView(s,u),adjustRules:adjustRulesView(s,u),launch:launchView(s,u),taskLinks:taskLinksView(s,u),openPreview:isAdmin(u)&&!s.pilotWorkspace?openCyclePreview(s,nextOpenMonth(s)):undefined,publishing:publishingView(s,u,{blockers:publishBlockers,preview:publishPreview,typeMismatches:()=>typeGradeMismatches(s,assessmentMonthNow())}),relationCandidates:relationCandidates(s,u),pilot:pilotPublic(s),defaultCycleId:defaultCycleId(s.cycles),assessmentWorkMonth:assessmentMonthNow(),gradingPolicy:{id:GRADING_POLICY_ID,bands:GRADE_BANDS,confirmation:s.gradingPolicyConfirmation||null},catalog:FORM_TEMPLATE,people:scopedPeople(s,u,assessments,demo),reviewerCandidates:reviewerCandidates(s,u),cycles:s.cycles.map(({launches,...c})=>c),assessments,tasks,calendar:isAdmin(u)?s.calendar:undefined,rules:s.rules,archives:s.archives.filter(a=>canReadArchive(s,u,a)).map(({snapshot,...a})=>a),audit,bonusInbox,overdueTaskIds:tasks.filter(t=>t.due<today&&t.status!=='accepted'&&currentAssessment(s,s.assessments.find(a=>a.id===t.assessmentId))).map(t=>t.id)};
}
// Why an active form cannot be published yet (empty = ready). Mirrors the checks of the publish action.
export function publishBlockers(s,a){
 const workflowIssue=assessmentWorkflowReason(s,a);if(workflowIssue)return [workflowIssue];
 const c=s.cycles.find(c=>c.id===a.cycleId),r=c&&s.rules.find(r=>r.id===c.ruleId),tasksOf=x=>s.tasks.filter(t=>t.assessmentId===x.id);
 if(!r)return ['本月还没有评分规则，暂不能发布，请联系系统管理员'];
 if(!activeZero(s,a)&&!((isMonthlyCollaboration(a)?(!moduleEnabled(a,'quality')||a.monthlySubmission?.status==='submitted'):a.employeeConfirmedAt)&&(workInputsDisabled(a)||(tasksOf(a).length&&tasksOf(a).every(t=>t.status==='accepted')))))return ['尚未提交整月绩效或上级任务评分未齐'];
 if(r.type===FORM_TYPE){const preview=formPreview(s,a,r);return (workInputsDisabled(a)?preview.ready:a.redline||preview.ready)?[]:(preview.blockers?.length?preview.blockers:['评分未齐']);}
 if(a.formVersion===FORM_TYPE)return ['本考核须绑定原表明细评分规则'];
 return a.redline||r.components.every(c=>a.components[c.key]?.score!=null)?[]:['存在未评分模块，不能按 0 分发布'];
}
const publishPreview=(s,a)=>{const c=s.cycles.find(c=>c.id===a.cycleId),r=c&&s.rules.find(r=>r.id===c.ruleId);if(r?.type!==FORM_TYPE)return null;return formPreview(s,a,r);};
export function mutate(s,u,action,b={}){
 const at=now();let fileName='',target=b.id||b.assessmentId||b.assessmentIds?.join(',')||b.cycleId||action;
 const a=s.assessments.find(a=>a.id===(b.assessmentId||b.id));
 const t=s.tasks.find(t=>t.id===b.id); const ta=t&&s.assessments.find(a=>a.id===t.assessmentId);
 if(['createTask','changeTask','saveTaskSelf','scoreTask','scoreCollaboration','submit','review','requestGoalConfirmation','approveGoals','confirmGoals','requestBonus','approveBonus','assign'].includes(action))fail(!workInputsDisabled(a||ta)&&!(Array.isArray(b.ids)?b.ids:[]).some(id=>{const task=s.tasks.find(t=>t.id===id);return task&&workInputsDisabled(s.assessments.find(a=>a.id===task.assessmentId));}),'员工工作事项及任务评分通道已暂停；OKR由本单HRBP直接录入',409);
 const workflowWrites=new Set(['createTask','changeTask','requestGoalConfirmation','approveGoals','confirmGoals','assign','submit','review','score','clearScores','redline','clearRedline','publish','saveHrbpOkr','saveWorkSheet','scoreWorkSheet','removeWorkSheet','submitAssessment','hrbpReturnAssessment','returnToScorer','returnAssessment','saveTaskSelf','scoreTask','scoreCollaboration','assignMonthlyCollaboration','scoreMonthlyCollaboration','saveQualityCases','saveQualitySelfEvaluation','scoreQuality','scoreTalent','requestBonus','approveBonus','saveMonthlyFormDraft','submitMonthlyForm']);
 if(workflowWrites.has(action)){
  const targets=[a,ta,...(Array.isArray(b.assessmentIds)?b.assessmentIds.map(id=>s.assessments.find(a=>a.id===id)):[]),...(Array.isArray(b.ids)?b.ids.map(id=>{const task=s.tasks.find(t=>t.id===id);return task&&s.assessments.find(a=>a.id===task.assessmentId);}):[])].filter(Boolean);
  for(const target of targets){const issue=assessmentWorkflowReason(s,target);fail(!issue,issue,409);}
 }
 const oldCases=a?JSON.stringify(a.qualityCases||{}):null;
 const active=x=>{fail(x,'记录不存在',404);fail(x.status==='active','考核已经发布或归档，不能修改',409);const issue=assessmentWorkflowReason(s,x);fail(!issue,issue,409);};
 const admin=()=>fail(isAdmin(u),'需要绩效管理员权限',403);
 const invalidate=x=>{x.managerConfirmedAt=null;x.employeeConfirmedAt=null;x.goalVersion++;x.components={};};
 const tasksOf=x=>s.tasks.filter(t=>t.assessmentId===x.id);
 const weights=x=>{const ts=tasksOf(x);fail(ts.length&&Math.abs(ts.reduce((v,t)=>v+t.weight,0)-100)<0.001,'目标权重合计必须等于 100%');};
 const log=()=>{const details=action==='removeSheetFile'?{file:fileName}:action==='saveMonthlyFormDraft'?{kind:b.kind}:action==='importHistoryScores'?{count:b.items?.length||0,months:[...new Set((b.items||[]).map(i=>i?.month))].sort(),personIds:[...new Set((b.items||[]).map(i=>i?.personId))]}:['saveWorkSheet','scoreWorkSheet'].includes(action)?{id:b.id,kind:b.kind,count:b.rows?.length||0}:action==='importWorkSheets'?{ids:(b.items||[]).map(i=>i?.id),count:b.items?.length||0,...(b.from==='bitable'?{from:'bitable',link:String(b.link||'').slice(0,500),...(b.auto?{auto:true}:{})}:{})}:structuredClone(b);delete details.editSource;delete details.evaluationSource;s.audit.push({id:uid(),at,actorId:u.id,actorName:u.name,action,target,targets:String(target).split(','),reason:b.reason||null,details});};
 switch(action){
 case 'confirmExternalOkr':confirmExternalOkr(s,u,a,b,at);return s;
 case 'reopenExternalOkr':reopenExternalOkr(s,u,a,b,at);return s;
 case 'setAssessmentModules':{if(!setAssessmentModules(s,u,a,b,{at,sourceFor:monthlyFormSource}))return s;break;}
 case 'submitManagerReview':submitManagerReview(s,u,b,mutate);return s;
 case 'saveFormSetup':saveFormSetup(s,u,b,mutate);return s;
 case 'setFormPlan':target=setFormPlan(s,u,b);break;
 case 'confirmForms':target=confirmForms(s,u,b,at);break;
 case 'submitHrbpReview':submitHrbpReview(s,u,b,mutate);return s;
 case 'setDirectScore':target=setDirectScore(s,u,b,mutate,at);if(b.score!=null)return s;break;
 case 'removeTaskLink':target=removeTaskLink(s,u,b).target;break;
 case 'suggestScoreAdjust':{target=suggestScoreAdjust(s,u,b,at);break;}
 case 'withdrawScoreSuggestion':{target=withdrawScoreSuggestion(s,u,b,at);break;}
 case 'saveExtraRules':{target=saveExtraRules(s,u,b,at);break;}
 case 'saveScoreAdjust':{target=saveScoreAdjust(s,u,b,at);break;}
 case 'importHrbpOkr':{importHrbpOkr(s,u,b,at);noteTaskLink(s,u,action,b,at);target=b.items.map(i=>i.id).join(',');break;}
 case 'saveHrbpOkr':{active(a);fail(!a.externalOkr,'本单OKR已接入多维表格，请由管理员核对确认来源分数',409);fail(moduleEnabled(a,'okr'),'本月OKR考评已关闭',409);fail(isHrbpOkr(a),'本单未启用HRBP直接录入OKR',409);fail(isHrbpOf(u,a),'仅本单HRBP可以录入OKR分数',403);fail(a.hrbpOkrEvaluation?.source!=='candidate_review','本单OKR已由候选打分录入，请在候选打分中修改',409);fail(!a.workSheet,'本单已有工作任务考核表，按考核表计分；如需直接录入，请先移除考核表',409);fail(!moduleEnabled(a,'quality')||!a.reassessmentHistory?.length||a.monthlySubmission?.status==='submitted','退回重评中，请等待员工补充后重新提交',409);fail(typeof b.score==='number'&&Number.isFinite(b.score)&&b.score>=0&&b.score<=100,'OKR分数须为0—100分');fail(typeof b.source==='string','页面版本已更新，请刷新页面后重新录入OKR',409);fail(b.source===hrbpOkrSource(s,a),'当前OKR记录或评分对象已更新，请保留输入并刷新核对',409);fail(b.comment==null||(typeof b.comment==='string'&&b.comment.length<=3000),'评分说明最多3000字');if(a.hrbpOkrEvaluation)(a.hrbpOkrHistory||=[]).push(structuredClone(a.hrbpOkrEvaluation));a.hrbpOkrEvaluation={score:b.score,comment:(b.comment||'').trim(),actorId:u.id,at};break;}
 case 'submitAssessment':{
 fail(moduleEnabled(a,'quality'),'本月核心素质已关闭，无需员工自评提交',409);
 validateMonthlySubmission(s,u,a);fail(a.managerId,'请先核对直属上级',409);if(isMonthlyCollaboration(a)){a.employeeConfirmedAt=at;a.confirmedBy=u.id;a.employeeConfirmationSource='monthly_submission';}if(isMonthlyCollaboration(a)&&!workInputsDisabled(a))for(const task of tasksOf(a))if(['planned','returned'].includes(task.status)){task.status='submitted';task.submissionVersion=(task.submissionVersion||0)+1;task.submittedAt=at;task.managerEvaluation=null;task.collaborationEvaluations={};}a.submissionSequence=(a.submissionSequence||0)+1;const eventId='manager:'+a.id+':'+a.submissionSequence;
 const hadSubmission=!!a.monthlySubmission;if(a.monthlySubmission)(a.submissionHistory||=[]).push(structuredClone(a.monthlySubmission));if(isMonthlyCollaboration(a)&&moduleEnabled(a,'collaboration')&&hadSubmission&&Object.keys(a.monthlyCollaborationEvaluations||{}).length){(a.collaborationAssignmentHistory||=[]).push({reviewerIds:monthlyReviewersOf(a),assignmentVersion:a.collaborationAssignmentVersion,evaluations:structuredClone(a.monthlyCollaborationEvaluations),reason:'员工重新提交整月绩效，保留上一轮评分',at});a.monthlyCollaborationEvaluations={};}a.monthlySubmission={id:uid(),eventId,status:'submitted',at,managerId:a.managerId,managerSource:a.managerSource||'configured'};if(a.moduleWorkflowId&&hadSubmission)a.moduleWorkflowId=a.monthlySubmission.id;addMessageEvent(s,{id:eventId,kind:'manager_submission',assessmentId:a.id,recipientId:a.managerId,extra:{submissionId:a.monthlySubmission.id,moduleVersion:a.moduleParticipationVersion||0}});break;}
 case 'hrbpReturnAssessment':{returnForReassessment(s,u,a,b,at);break;}
 case 'returnToScorer':{returnToScorer(s,u,a,b,at);break;}
 case 'returnAssessment':{active(a);fail(moduleEnabled(a,'quality'),'本月核心素质已关闭，无需退回员工填报',409);fail(a.managerId===u.id||isAdmin(u),'仅直属上级或管理员可退回',403);fail(a.monthlySubmission?.status==='submitted','尚无整月提交',409);returnMonthly(a,clean(b.reason));if(isMonthlyCollaboration(a)&&s.qualitySelfReviewEnabled===true)a.qualitySelfReviewVersion=1;if(isMonthlyCollaboration(a)){clearTalent(a,u,b.reason,at);if(Object.keys(a.qualityEvaluations||{}).length)(a.qualityEvaluationHistory||=[]).push({evaluations:structuredClone(a.qualityEvaluations),reason:b.reason,actorId:u.id,at});a.qualityEvaluations={};if(moduleEnabled(a,'okr'))clearSheetScores(a,b.reason,u,at);if(!workInputsDisabled(a))for(const task of tasksOf(a)){if(task.managerEvaluation)(task.evaluationHistory||=[]).push({managerEvaluation:structuredClone(task.managerEvaluation),taskVersion:task.version,submissionVersion:task.submissionVersion||0,reason:b.reason,actorId:u.id,at});task.managerEvaluation=null;task.status='returned';}}addMessageEvent(s,{id:'return:'+a.id+':'+a.monthlySubmission.id,kind:'assessment_returned',assessmentId:a.id,recipientId:a.employeeId});break;}
 case 'openCycle':{
 admin();month(b.month);const old=monthCycle(s,b.month);fail(!old||old.partial,'该月份已开启',409);if(old){delete old.partial;enrollWaiting(s,old);target=old.id;break;}const c={id:uid(),month:b.month,remindersEnabled:b.remindersEnabled!==false,due:fifthWorkday(b.month,s.calendar),calendarConfirmed:false,openedAt:at,ruleId:null};s.cycles.push(c);target=c.id;
 enrollWaiting(s,c);break;}
 case 'setCycleReminders':{admin();const c=s.cycles.find(c=>c.id===b.cycleId);fail(c,'月份不存在');fail(typeof b.enabled==='boolean','提醒开关无效');c.remindersEnabled=b.enabled;c.remindersUpdatedAt=at;c.remindersUpdatedBy=u.id;break;}
 case 'createTask':{
 active(a);fail(!isMonthlyCollaboration(a)||!b.cross,'已取消跨部门任务分类，请刷新后创建普通OKR任务',409);fail(a.managerId===u.id||a.employeeId===u.id||isAdmin(u),'无权建立目标',403);fail(isMonthlyCollaboration(a)?a.monthlySubmission?.status!=='submitted':!a.employeeConfirmedAt,'整月绩效已提交，请先由上级退回再修改工作事项',409);const task={id:uid(),assessmentId:a.id,title:clean(b.title,160),objective:clean(b.objective,100),description:clean(b.description),formVersion:FORM_TYPE,standard:clean(b.standard),due:date(b.due),weight:finite(b.weight,0.01,100),cross:!!b.cross,status:'planned',reviewerId:null,result:'',attachments:[],versions:[],reviews:[],version:1,createdAt:at};s.tasks.push(task);a.formVersion=FORM_TYPE;invalidate(a);target=task.id;break;}
 case 'changeTask':{
 active(ta);const draftEdit=isMonthlyCollaboration(ta)&&ta.monthlySubmission?.status!=='submitted';if(isMonthlyCollaboration(ta)&&ta.employeeId===u.id)fail(draftEdit,'整月绩效已提交，须由上级退回后修改',409);fail((draftEdit&&ta.employeeId===u.id)||ta.managerId===u.id||isAdmin(u),'无权修改工作事项',403);if(draftEdit){const fields={title:clean(b.title,160),objective:clean(b.objective,100),description:clean(b.description),standard:clean(b.standard),due:date(b.due),weight:finite(b.weight,0.01,100)};const {versions,...previous}=t;t.versions.push({...structuredClone(previous),employeeConfirmedAt:ta.employeeConfirmedAt,reason:typeof b.reason==='string'&&b.reason.trim()?b.reason:'填写期间调整工作事项',changedBy:u.id,at});Object.assign(t,fields,{version:t.version+1,managerEvaluation:null,collaborationEvaluations:{}});invalidate(ta);break;}fail(!ta.components||!Object.values(ta.components).some(c=>c.score!=null),'已有评分，请先撤回评分',409);clean(b.reason);t.versions.push({version:t.version,title:t.title,objective:t.objective,description:t.description,selfEvaluation:structuredClone(t.selfEvaluation||null),managerEvaluation:structuredClone(t.managerEvaluation||null),collaborationEvaluations:structuredClone(t.collaborationEvaluations||{}),reviewerIds:reviewersOf(t),standard:t.standard,due:t.due,weight:t.weight,result:t.result,remark:t.remark||'',attachments:structuredClone(t.attachments),reviews:structuredClone(t.reviews),managerConfirmedAt:ta.managerConfirmedAt,employeeConfirmedAt:ta.employeeConfirmedAt,goalVersion:ta.goalVersion,reason:b.reason,changedBy:u.id,at});Object.assign(t,{title:clean(b.title,160),objective:b.objective?clean(b.objective,100):t.objective||'',description:b.description?clean(b.description):t.description||t.title,selfEvaluation:null,managerEvaluation:null,collaborationEvaluations:{},standard:clean(b.standard),due:date(b.due),weight:finite(b.weight,0.01,100),version:t.version+1,status:'planned',result:'',attachments:[],reviews:[]});invalidate(ta);break;}
 case 'requestGoalConfirmation':active(a);fail(!isMonthlyCollaboration(a),'已取消目标确认，请直接填写并提交整月绩效',409);fail(a.employeeId===u.id,'仅员工本人可发起确认',403);weights(a);fail(a.managerId&&!a.employeeConfirmedAt&&!a.managerConfirmedAt,'目标已确认或上级未配置',409);a.goalReviewRequest={goalVersion:a.goalVersion,at,actorId:u.id};break;
 case 'approveGoals':active(a);fail(!isMonthlyCollaboration(a),'已取消目标确认，请直接填写并提交整月绩效',409);fail(a.employeeId!==u.id,'本人不能代替直属上级确认自己的工作事项',403);fail(a.managerId===u.id||isAdmin(u),'仅直属上级可确认目标方案',403);weights(a);fail(!a.employeeConfirmedAt,'该版本已确认',409);a.managerConfirmedAt=at;break;
 case 'confirmGoals':active(a);fail(!isMonthlyCollaboration(a),'已取消目标确认，请直接填写并提交整月绩效',409);fail(a.employeeId===u.id,'仅员工本人可确认目标',403);weights(a);fail(a.managerConfirmedAt,'请等待主管确认方案',409);fail(!a.employeeConfirmedAt,'已经确认',409);a.employeeConfirmedAt=at;a.confirmedBy=u.id;break;
 case 'assign':{
 fail(Array.isArray(b.ids)&&b.ids.length>0&&b.ids.length<=200,'请选择任务');const reviewerIds=Array.from(new Set(b.reviewerIds?.length?b.reviewerIds:[b.reviewerId]));fail(reviewerIds.length&&reviewerIds.length<=10,'请选择1—10名验收人');reviewerIds.forEach(id=>actorFor(s,id));
 for(const id of b.ids){const task=s.tasks.find(t=>t.id===id),as=task&&s.assessments.find(a=>a.id===task.assessmentId);active(as);fail(!isMonthlyCollaboration(as),'请按员工分派月度跨部门评分人');fail(isHrbpOf(u,as)||isAdmin(u),'仅负责 HRBP 可分派',403);fail(task.cross,'仅跨部门任务需要分派');fail(!reviewerIds.includes(as.employeeId),'不能分派给任务提交人');fail(task.status!=='accepted','已验收任务不能改派',409);const old=reviewersOf(task);if(old.length&&JSON.stringify(old)!==JSON.stringify(reviewerIds)){clean(b.reason);task.submissionVersion=(task.submissionVersion||0)+1;task.collaborationEvaluations={};}task.reviewerIds=reviewerIds;task.reviewerId=reviewerIds[0];}target=b.ids.join(',');break;}
 case 'submit':{
 active(ta);fail(!isMonthlyCollaboration(ta),'逐项成果提交已取消，请刷新后保存员工总结与自评，再提交整月绩效',409);fail(ta.employeeId===u.id,'仅员工本人可提交成果',403);fail(ta.employeeConfirmedAt,'请先完成目标签约',409);fail(['planned','returned'].includes(t.status),'当前状态不能提交',409);fail(!t.cross||reviewersOf(t).length,'等待 HRBP 指定验收人',409);
 if(t.formVersion===FORM_TYPE||b.selfTimeliness!=null||b.selfQuality!=null)t.selfEvaluation={timeliness:score10(b.selfTimeliness),quality:score10(b.selfQuality),at,actorId:u.id};
 t.result=clean(b.result,10000);if(b.remark!=null){fail(typeof b.remark==='string'&&b.remark.length<=2000,'备注不能超过2000字');t.remark=b.remark.trim();}t.status='submitted';t.submissionVersion=(t.submissionVersion||0)+1;t.managerEvaluation=null;t.collaborationEvaluations={};t.submittedAt=at;ta.components={};break;}
 case 'review':{
 active(ta);fail(!isMonthlyCollaboration(ta),'本月采用直接上级评分，无需单独任务验收');fail(t.cross?reviewersOf(t).includes(u.id):ta.managerId===u.id,'不是该任务的验收人',403);fail(t.status==='submitted','任务不在待验收状态',409);fail(['accepted','returned'].includes(b.decision),'验收结论无效');const round=t.submissionVersion||0;
 fail(!t.reviews.some(r=>r.actorId===u.id&&(r.round||0)===round),'本轮已提交验收',409);t.reviews.push({actorId:u.id,name:u.name,decision:b.decision,comment:clean(b.comment),round,at});
 t.status=b.decision==='returned'?'returned':(t.cross?reviewersOf(t):[ta.managerId]).every(id=>t.reviews.some(r=>r.actorId===id&&(r.round||0)===round&&r.decision==='accepted'))?'accepted':'submitted';ta.components={};break;}
 case 'saveRule':{
 admin();fail(b.confirmed===true,'需确认制度已经批准');clean(b.approvalReference);fail(Array.isArray(b.components)&&b.components.length>0&&b.components.length<=8,'至少配置一个模块');const cs=b.components.map((c,i)=>({key:'m'+i,name:clean(c.name,80),weight:finite(c.weight,0.01,100),scorer:c.scorer}));fail(cs.every(c=>['manager','hrbp'].includes(c.scorer)),'评分主体无效');fail(Math.abs(cs.reduce((v,c)=>v+c.weight,0)-100)<0.001,'模块权重须合计 100%');const r={id:uid(),name:clean(b.name,80),components:cs,approvedBy:u.id,approvalReference:b.approvalReference,approvedAt:at,cap:100,redlineZero:true};s.rules.push(r);target=r.id;break;}
 case 'bindRule':{admin();const c=s.cycles.find(c=>c.id===b.cycleId);fail(c,'月份不存在');fail(s.rules.some(r=>r.id===b.ruleId),'规则不存在');const chosen=s.rules.find(r=>r.id===b.ruleId);fail(c.ruleId===chosen.id||ruleAvailable(chosen),'方案已停用或删除，请选择可用方案',409);if(chosen.type===FORM_TYPE)fail(s.assessments.filter(a=>a.cycleId===c.id).every(a=>isMonthlyCollaboration(a)===(chosen.collaborationMode==='monthly')),'评分方案与当月考核结构不一致，请使用月度跨部门评分方案',409);fail(s.assessments.filter(a=>a.cycleId===c.id).every(a=>a.status==='active'&&Object.keys(a.components).length===0),'已评分或已发布的月份不能更换规则',409);fail(!c.ruleId||c.ruleId===b.ruleId||s.assessments.filter(a=>a.cycleId===c.id).every(a=>!a.externalOkr&&!a.hrbpOkrEvaluation&&!sheetHasManagerScores(a.workSheet)&&!Object.keys(a.qualityEvaluations||{}).length&&!Object.keys(a.monthlyCollaborationEvaluations||{}).length&&tasksOf(a).every(t=>!t.managerEvaluation&&!Object.keys(t.collaborationEvaluations||{}).length)),'已有明细评分，请先撤回评分再更换规则',409);c.ruleId=b.ruleId;break;}
 case 'score':{active(a);const c=s.cycles.find(c=>c.id===a.cycleId),r=s.rules.find(r=>r.id===c.ruleId);fail(r,'评分制度尚未配置，不能计分',409);fail(a.employeeConfirmedAt&&tasksOf(a).every(t=>t.status==='accepted'),'目标签约和逐项验收须全部完成',409);fail(Array.isArray(r.components),'此规则采用原表明细评分',409);const component=r.components.find(c=>c.key===b.key);fail(component,'评分模块不存在');fail(component.scorer==='manager'?a.managerId===u.id:isHrbpOf(u,a),'不是该模块的评分人',403);a.components[b.key]={score:finite(b.score,0,100),comment:clean(b.comment),actorId:u.id,at};break;}
 case 'clearScores':active(a);fail(a.managerId===u.id||isAdmin(u),'无权限',403);clean(b.reason);resetExternalOkr(a,u,b.reason,at);if(isHrbpOkr(a)&&moduleEnabled(a,'okr')&&a.hrbpOkrEvaluation){(a.hrbpOkrHistory||=[]).push({...structuredClone(a.hrbpOkrEvaluation),clearedBy:u.id,clearReason:b.reason,clearedAt:at});delete a.hrbpOkrEvaluation;}if(moduleEnabled(a,'okr'))clearSheetScores(a,b.reason,u,at);if(moduleEnabled(a,'quality')){a.qualityScoringRound=(a.qualityScoringRound||0)+1;a.qualityEvaluations={};}clearTalent(a,u,b.reason,at);a.components={};if(isMonthlyCollaboration(a)&&moduleEnabled(a,'collaboration')&&Object.keys(a.monthlyCollaborationEvaluations||{}).length){(a.collaborationAssignmentHistory||=[]).push({reviewerIds:monthlyReviewersOf(a),assignmentVersion:a.collaborationAssignmentVersion,evaluations:structuredClone(a.monthlyCollaborationEvaluations),reason:b.reason,actorId:u.id,at});a.monthlyCollaborationEvaluations={};a.collaborationAssignmentVersion++;}if(!workInputsDisabled(a))for(const task of tasksOf(a)){task.managerEvaluation=null;task.collaborationEvaluations={};}break;
 case 'redline':active(a);admin();a.redline={reason:clean(b.reason),actorId:u.id,at};break;
 case 'publish':{
 active(a);fail(canPublishResult(s,u,a),'仅负责该员工的HRBP或管理员可以确认并发布考核结果',403);const blockers=publishBlockers(s,a);fail(!blockers.length,blockers.join('；'),409);const c=s.cycles.find(c=>c.id===a.cycleId),r=s.rules.find(r=>r.id===c.ruleId);if(r.type===FORM_TYPE){const preview=formPreview(s,a,r);a.finalScore=preview.finalScore;a.grade=preview.grade;a.gradeReason=preview.gradeReason;a.calculationSnapshot=structuredClone(preview);a.formVersion=FORM_TYPE;}else{a.finalScore=a.redline?0:Math.min(100,Math.round(r.components.reduce((v,c)=>v+a.components[c.key].score*c.weight/100,0)*100)/100);}const pm=new Date(c.month+'-01T00:00:00Z');pm.setUTCMonth(pm.getUTCMonth()-1);const pc=isRegular(a)?null:monthCycle(s,pm.toISOString().slice(0,7));a.previousScore=s.assessments.find(x=>x.cycleId===pc?.id&&x.employeeId===a.employeeId&&x.status!=='active')?.finalScore??null;a.publishedAt=at;a.publishedBy=u.id;a.resultViewedAt=null;a.status='published';a.ruleSnapshot=structuredClone(r);addMessageEvent(s,{id:`result_published:${a.id}:${at}`,kind:'result_published',assessmentId:a.id,recipientId:a.employeeId});break;}
 // 已发布结果按人员当前的员工类型更新等级：只处理管理员核对过、且等级变化与页面显示一致的人员。
 case 'syncTypeGrades':{admin();fail(!s.pilotWorkspace,'独立测试中不调整员工类型',403);const month=assessmentMonthNow(new Date(at)),now=new Map(typeGradeMismatches(s,month).map(x=>[x.id,x])),items=Array.isArray(b.items)?b.items:[];fail(items.length&&items.length<=1000,'没有需要更新的考核结果');
  fail(items.every(i=>now.has(i?.id)&&now.get(i.id).toGrade===i.toGrade&&now.get(i.id).toType===i.toType),'名单已有变化，请刷新后重新核对',409);
  for(const i of items)regradePublishedForType(s,u,s.assessments.find(x=>x.id===i.id).employeeId,at,month);target=items.map(i=>i.id).join(',');break;}
 case 'removeSheetFile':{const x=removeSheetFile(s,u,b);target=x.target;fileName=x.name;break;}
 case 'ackResult':{fail(a&&a.employeeId===u.id&&a.status!=='active','只能确认本人已发布的结果',403);a.resultViewedAt=at;break;}
 case 'archive':{
 fail(a,'记录不存在',404);admin();fail(a.status==='published','仅已发布结果可以正式归档',409);a.status='archived';a.archivedAt=at;const snapshot={pilot:pilotPublic(s),assessment:{...structuredClone(a),monthlyFormDrafts:undefined,pausedWorkDrafts:undefined,reassessmentDraftHistory:undefined},tasks:structuredClone(tasksOf(a)),cycle:structuredClone(s.cycles.find(c=>c.id===a.cycleId)),people:structuredClone(s.people.filter(p=>[a.employeeId,a.managerId,...hrbpIdsOf(a),a.hrdId,...monthlyReviewersOf(a),...tasksOf(a).flatMap(reviewersOf)].includes(p.id)).map(({feishuOpenId,...p})=>p)),audit:structuredClone(s.audit.filter(e=>(e.targets||[e.target]).some(id=>[a.id,...tasksOf(a).map(t=>t.id)].includes(id))))};s.archives.push({id:uid(),testOnly:!!s.pilotWorkspace,employeeId:a.employeeId,managerId:a.managerId,hrbpId:a.hrbpId,...(a.coHrbpIds?.length?{coHrbpIds:[...a.coHrbpIds]}:{}),...(a.kind?{kind:a.kind,quarter:a.quarter||null}:{}),name:a.employeeName,month:snapshot.cycle.month,assessmentScope:a.assessmentScope,moduleParticipation:a.moduleParticipation,scoringMode:a.calculationSnapshot?.scoringMode,disabledModules:a.calculationSnapshot?.disabledModules||[],moduleScores:a.calculationSnapshot?.moduleScores||null,score:a.finalScore,at,snapshot});break;}
 case 'calendar':{admin();date(b.date);fail(typeof b.workday==='boolean','请选择工作日或休息日');s.calendar[b.date]=b.workday;for(const c of s.cycles){if(s.assessments.filter(a=>a.cycleId===c.id).every(a=>a.status==='active')){c.due=fifthWorkday(c.month,s.calendar);}}break;}
 // v0.16.5: calendar confirmation no longer gates publishing and has no UI; kept only so older clients and records stay valid.
 case 'confirmCalendar':{admin();const c=s.cycles.find(c=>c.id===b.cycleId);fail(c,'月份不存在');c.calendarConfirmed=true;c.calendarConfirmedBy=u.id;c.calendarConfirmedAt=at;break;}
 case 'importPeople':{admin();
 // 名单里没有的资料（邮箱、飞书直属上级等）保留原值；部门相关资料换部门时不保留，在下面按部门处理。
 const DEPT_KEYS=['departmentId','departmentPathIds','departmentPath','assessmentPaused','assessmentPauseSource','assessmentPauseReason','hrbpAssignmentSource','hrbpRuleDepartmentId','hrbpRuleDepartmentName','hrbpSelfReviewAuthorized','coHrbpIds'],kept=old=>Object.fromEntries(Object.entries(old||{}).filter(([k])=>!DEPT_KEYS.includes(k)));
 fail(Array.isArray(b.people)&&b.people.length>0&&b.people.length<=1000,'请提供 1—1000 条人员');const ids=new Set(),opens=new Set();const next=b.people.map(p=>{const id=clean(p.id,80);fail(!ids.has(id),'人员 ID 重复');ids.add(id);if(p.feishuOpenId){fail(!opens.has(p.feishuOpenId),'飞书 Open ID 重复');opens.add(p.feishuOpenId);}fail(Array.isArray(p.roles)&&p.roles.every(r=>PERSON_ROLES.includes(r)),'角色无效');return {id,...kept(s.people.find(old=>old.id===id)),name:clean(p.name,80),dept:clean(p.dept,80),position:typeof p.position==='string'?p.position.trim().slice(0,100):'',managerId:p.managerId||null,hrbpId:p.hrbpId||null,hrdId:p.hrdId||null,roles:p.roles,active:p.active!==false,feishuOpenId:p.feishuOpenId||s.people.find(old=>old.id===id)?.feishuOpenId||null};});for(const p of next){const old=s.people.find(x=>x.id===p.id);if(old)for(const key of ['employmentType','employmentTypeChangedAt','employmentTypeChangedBy','staffCategory','staffCategoryChangedAt','staffCategoryChangedBy','managerLevel','noCross','assessPlan','assessPlanChangedAt','assessPlanChangedBy'])if(old[key]!==undefined)p[key]=old[key];if(old&&(old.managerId||null)!==p.managerId){if(p.managerId)p.managerAssignmentSource='manual';else delete p.managerAssignmentSource;}if(old&&old.dept===p.dept){for(const key of ['departmentId','departmentPathIds','departmentPath','assessmentPaused','assessmentPauseSource','assessmentPauseReason'])if(old[key]!==undefined)p[key]=structuredClone(old[key]);if(old.hrbpId===p.hrbpId){for(const key of ['coHrbpIds','hrbpAssignmentSource','hrbpRuleDepartmentId','hrbpRuleDepartmentName','hrbpSelfReviewAuthorized'])if(old[key]!==undefined)p[key]=old[key];}else{p.hrbpAssignmentSource='manual';p.hrbpSelfReviewAuthorized=p.hrbpId===p.id&&old.hrbpSelfReviewAuthorized===true;}}}const bound=next.filter(p=>p.feishuOpenId).map(p=>p.feishuOpenId);fail(new Set(bound).size===bound.length,'飞书 Open ID 重复');fail(next.some(p=>p.id===u.id&&p.roles.includes('admin')&&p.active),'不能移除当前管理员');for(const p of next){fail(!p.managerId||ids.has(p.managerId),'主管不存在');fail(!p.hrbpId||next.some(x=>x.id===p.hrbpId&&x.roles.includes('hrbp')),'HRBP 不存在或无角色');fail(p.hrbpId!==p.id||s.people.some(old=>old.id===p.id&&old.dept===p.dept&&old.hrbpSelfReviewAuthorized===true),'HRBP本人兼任规则尚未明确');fail(!p.hrdId||next.some(x=>x.id===p.hrdId&&x.active&&x.roles.includes('hrd')),'HRD 不存在、停用或无角色');fail(p.managerId!==p.id,'不能将自己设为主管');}for(const old of s.people)if(!ids.has(old.id))next.push({...old,active:false});s.people=next;break;}
 default:{const sheet=workSheetMutate(s,u,action,b,at);if(sheet){target=sheet.target;if(action==='importWorkSheets')noteTaskLink(s,u,action,b,at);
   // 员工已提交后才导入考核表：提醒直属上级评工作任务。
   for(const x of sheet.changed.filter(managerSheetPending))if(!s.notificationEvents?.some(e=>e.id.startsWith('manager_sheet:'+x.id+':')&&e.recipientId===x.managerId&&eventCurrent(s,e)))addMessageEvent(s,{id:`manager_sheet:${x.id}:${x.workSheet.version}`,kind:'manager_submission',assessmentId:x.id,recipientId:x.managerId,extra:{submissionId:x.monthlySubmission?.id||null,moduleVersion:x.moduleParticipationVersion||0}});break;}
  const roster=adjustRulesMutate(s,u,action,b,at)||quarterMutate(s,u,action,b,at)||setupMutate(s,u,action,b,at)||rosterMutate(s,u,action,b,at)||((x)=>{if(x&&['setPersonType','setEmploymentType','setStaffCategory'].includes(action))for(const pid of (Array.isArray(b.personIds)?b.personIds:[b.personId]).filter(Boolean))regradePublishedForType(s,u,pid,at,assessmentMonthNow(new Date(at)));return x;})(employmentMutate(s,u,action,b,at))||relationsMutate(s,u,action,b,at)||orgMutate(s,u,action,b,at)||historyMutate(s,u,action,b,at);if(roster){target=roster.target;break;}}const editedPerson=action==='savePerson'?s.people.find(p=>p.id===b.personId):null,priorRelations=editedPerson&&{oldManagerId:editedPerson.managerId||null,oldHrbpId:editedPerson.hrbpId||null};if(!monthlyFormMutate(s,u,action,b,mutate)&&!schemeMutate(s,u,action,b,{validateRule:(body,actor)=>validateFormRule(body,actor,{legacy:s.assessments.length>0&&s.assessments.every(a=>!isMonthlyCollaboration(a))})})&&!formMutate(s,u,action,b,{a,t,ta,active,admin}))throw new AppError('未知操作',404);if(priorRelations){const p=s.people.find(p=>p.id===b.personId);if(p.managerId&&p.managerId!==priorRelations.oldManagerId)p.managerAssignmentSource='manual';
  // 人员管理 saves also re-point this person's unpublished forms (same rule as 调整 / 架构管理 / 飞书同步): earlier scores go to history.
  if(p.active!==false)syncOutOfDateAssessments(s,u,'人员管理修改直属上级或HRBP',at,'person_profile',[p]);}
 }
 afterMessageAction(s,u,action,b,{a,t,ta,oldCases});log();return s;
}
export async function readStore(db,key,demo){let row=await db.prepare('SELECT revision,payload FROM workspaces WHERE id=?').bind(key).first();if(!row){const s=demo?demoState():emptyState();await db.prepare('INSERT OR IGNORE INTO workspaces(id,revision,payload,updated_at) VALUES(?,0,?,?)').bind(key,JSON.stringify(s),now()).run();row=await db.prepare('SELECT revision,payload FROM workspaces WHERE id=?').bind(key).first();}return {revision:row.revision,state:JSON.parse(row.payload)};}
export async function writeStore(db,key,revision,state){const result=await db.prepare('UPDATE workspaces SET payload=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').bind(JSON.stringify(state),now(),key,revision).run();if((result.meta?.changes??result.changes)!==1){const error=new AppError('记录已被其他人更新，请刷新后重试',409);error.code='WORKSPACE_WRITE_CONFLICT';throw error;}return revision+1;}
const fileResponse=(obj,name)=>new Response(obj.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(name)}`,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}});
async function apiAttempt(request,env,identity){
 try{
 fail(identity,'请先登录',401);const url=new URL(request.url);const path=url.pathname.replace(/^\/api\/?/,'');
 let {key,userId,demo}=identity;let {state:s,revision}=await readStore(env.DB,key,demo);const companyState=s,pilotKey=request.headers.get('x-performance-pilot');if(pilotKey){fail(!demo&&key==='company'&&userId,'请通过飞书登录后进入试跑',403);const row=await env.DB.prepare('SELECT revision,payload FROM workspaces WHERE id=?').bind(pilotKey).first();fail(row,'试跑不存在',404);const pilot=JSON.parse(row.payload);authorizePilot(s,pilot,userId,pilotKey);s=pilot;revision=row.revision;key=pilotKey;}const u=actorFor(s,userId||request.headers.get('x-demo-user')||'lin');if(s.pilotWorkspace)fail(!/^(app-messaging|notifications)(\/|$)/.test(path)&&!['access-requests','approveAccess','importPeople','createPerson','savePerson','openCycle','enrollCycle','setRosterParticipation','setPersonType','setAssessPlan','setCycleKind','startRegular','setPersonRelations','setDepartment'].includes(path),'试跑中不修改正式应用接入或组织配置',403);
 const collaboration=env.COLLABORATION?(s.pilotWorkspace?(pilotCollaborationBinding(companyState,s,key)?env.COLLABORATION.forWorkspace(companyState,s,key):null):env.COLLABORATION):null;
 const candidateService=key==='company'&&!demo&&!s.pilotWorkspace ? env.CANDIDATE_REVIEWS : null;
 if(request.method==='GET'&&path==='candidate-reviews'){
  fail(candidateService,'仅正式工作区支持候选打分',403);
  const board=candidateService.list(s,u,url.searchParams.get('month'));if(board.admin&&env.APP_MESSAGING)board.reminder={last:env.APP_MESSAGING.candidatePlan(s,board.month).last};
   return Response.json(board,{headers:{'Cache-Control':'private, no-store'}});
 }
 const departmentService=key==='company'&&!demo&&!s.pilotWorkspace ? env.DEPARTMENT_REVIEWS : null;
 if(request.method==='GET'&&path==='department-reviews'){
  fail(departmentService,'仅正式工作区支持部门负责人评分',403);
  return Response.json(departmentService.list(s,u,url.searchParams.get('month')),{headers:{'Cache-Control':'private, no-store'}});
 }
 if(request.method==='GET'&&path==='state'){
  const state=view(s,u,demo);
  if(key==='company'&&!demo&&!s.pilotWorkspace&&env.EXTERNAL_OKR?.status){
   const sources=new Map(env.EXTERNAL_OKR.status().sources.map(x=>[x.sourceId,x]));
   for(const a of state.assessments){
    const e=a.externalOkr;
    if(!e||a.status!=='active'||e.state==='confirmed'||!a.access?.canReadFull)continue;
    const info=sources.get(e.sourceId);
    if(!info)continue;
    // Only the authorized score view receives timing. Never return source credentials or other departments' errors.
    a.externalOkrSync={lastRead:info.lastSuccessAt||null,failed:!!(info.failed||info.lastError),refreshMinutes:info.config?.refreshMinutes||null};
   }
  }
  if(candidateService?.available(s,u))state.workspace={...state.workspace,mode:state.workspace.mode==='employee'?'professional':state.workspace.mode,pages:[...state.workspace.pages,'candidates'],candidateMonth:candidateService.latestMonth(u)};
  if(departmentService?.available(s,u))state.workspace={...state.workspace,pages:[...state.workspace.pages,'departmentOkr']};
  return Response.json({...(env.APP_MESSAGING?.decorate(state)||state),collaborationAvailable:!!collaboration,resultMail:env.RESULT_MAIL&&!demo?env.RESULT_MAIL.status(u.id,u.feishuOpenId):{mode:demo?'demo':'off',authorized:false},pilotEntries:!s.pilotWorkspace&&env.sql?pilotEntriesFor(companyState,u,env.sql.prepare("SELECT id,payload FROM workspaces WHERE id LIKE 'pilot-%'").all()):[],ruleDrafts:isAdmin(u)?s.ruleDrafts||[]:[],revision});
 }
 if(path.startsWith('collaboration/'))fail(collaboration,'此环境不支持协作授权推荐',409);
 if(request.method==='GET'&&path==='collaboration/status')return Response.json(collaboration.status(s,u,url.searchParams.get('month')));
 if(request.method==='GET'&&path==='collaboration/groups')return Response.json(await collaboration.groups(s,u));
 if(request.method==='GET'&&path==='collaboration/recommendations')return Response.json(collaboration.recommendations(s,u,url.searchParams.get('cycleId')));
 if(request.method==='GET'&&path==='cycle-reports/nudge-preview'){fail(env.APP_MESSAGING,'当前部署尚未接入应用推送',409);return Response.json(env.APP_MESSAGING.nudgePlan(s,u,url.searchParams.get('cycleId'),key,url.searchParams.get('target')||'submission'));}
 if(request.method==='GET'&&path==='cycle-reports/nudge-person-preview'){fail(env.APP_MESSAGING,'当前部署尚未接入应用推送',409);return Response.json(env.APP_MESSAGING.personPlan(s,u,url.searchParams.get('cycleId'),url.searchParams.get('assessmentId'),key));}
 if(request.method==='GET'&&(path==='cycle-reports'||path.startsWith('cycle-reports/'))){
  const hrbpView=!isAdmin(u)&&path==='cycle-reports'&&u.roles.includes('hrbp');fail(isAdmin(u)||hrbpView,'需要管理员权限',403);const reporting=env.APP_MESSAGING?.reports;fail(reporting,'此部署尚未启用月度汇总',409);
  if(path==='cycle-reports'){const cycleId=url.searchParams.get('cycleId');let result=reporting.status(s,cycleId,key);fail(result.progress,'考核月份不存在',404);if(hrbpView){const mine=new Set(s.assessments.filter(a=>a.cycleId===cycleId&&isHrbpOf(u,a)).map(a=>a.id));result={progress:scopedProgress(result.progress,r=>mine.has(r.id)),versions:[],scope:'hrbp'};}else result={...result,scope:'company'};if(url.searchParams.get('format')!=='xlsx')return Response.json(result);return new Response(sheetsWorkbookBytes(cycleReportSheets(result.progress)),{headers:{'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','content-disposition':`attachment; filename*=UTF-8''${encodeURIComponent(result.progress.month+'_绩效进度与汇总.xlsx')}`,'cache-control':'no-store'}});}
  const match=path.match(/^cycle-reports\/([A-Za-z0-9_-]{1,100})\/xlsx$/);fail(match,'接口不存在',404);const version=reporting.version(match[1],key);fail(version,'汇总版本不存在',404);return new Response(sheetsWorkbookBytes(version.sheets),{headers:{'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','content-disposition':`attachment; filename*=UTF-8''${encodeURIComponent(version.month+(version.phase==='complete'?'_正式结果汇总':'_评分汇总待发布')+'.xlsx')}`,'cache-control':'no-store'}});
 }
 if(request.method==='GET'&&path==='app-messaging/directory'){fail(isAdmin(u),'需要管理员权限',403);fail(env.APP_MESSAGING,'当前部署尚未接入飞书人员同步',409);const audit=s.audit.findLast(e=>e.action==='从飞书同步员工与直属上级');return Response.json({demo,disabled:disabledContacts(s,env.APP_MESSAGING.directoryContacts?.()),lastSync:s.directorySync||(audit?.details?.total!=null?{at:audit.at,counts:audit.details}:null)});}
 if(request.method==='GET'&&path==='app-messaging'){fail(isAdmin(u),'需要管理员权限',403);fail(env.APP_MESSAGING,'当前部署尚未接入自建应用推送',409);return Response.json(env.APP_MESSAGING.status(s.calendar));}
 if(request.method==='GET'&&path==='notifications'){fail(isAdmin(u),'需要管理员权限',403);fail(env.REMINDERS,'此部署尚未接入群提醒',409);return Response.json(env.REMINDERS.status(s.calendar));}
 if(request.method==='GET'&&path==='access-requests'){fail(isAdmin(u),'需要管理员权限',403);return Response.json({requests:await env.ACCESS_REQUESTS?.list()||[]});}
 if(request.method==='GET'&&path.startsWith('file/')){const id=path.slice(5),sheetFile=findSheetFile(s,id);if(sheetFile){fail(sheetFile.a.employeeId===u.id||canReadFull(s,u,sheetFile.a),'无权访问附件',403);const obj=await env.BUCKET.get(key+'/'+id);fail(obj,'附件不存在',404);return fileResponse(obj,sheetFile.file.name);}let task=s.tasks.find(t=>[...t.attachments,...t.versions.flatMap(v=>v.attachments||[])].some(f=>f.id===id));if(!task){for(const ar of s.archives){if(!canReadArchive(s,u,ar))continue;task=ar.snapshot.tasks.find(t=>t.attachments.some(f=>f.id===id));if(task)break;}}const a=task&&s.assessments.find(a=>a.id===task.assessmentId);fail(task&&a&&taskVisible(u,task,a,s)&&((a.status==='active'&&!workInputsDisabled(a))||a.employeeId===u.id||canReadFull(s,u,a)),'无权访问附件',403);const f=[...task.attachments,...task.versions.flatMap(v=>v.attachments||[])].find(f=>f.id===id),obj=await env.BUCKET.get(key+'/'+id);fail(obj,'附件不存在',404);return fileResponse(obj,f.name);}
 if(request.method==='GET'&&path.startsWith('assessment-sheet-view/')){const out=assessmentSheet(s,u,decodeURIComponent(path.slice(22)));return Response.json({id:decodeURIComponent(path.slice(22)),title:out.title,note:out.note,fileName:out.fileName,sections:out.sheets},{headers:{'cache-control':'no-store'}});}
 if(request.method==='GET'&&path.startsWith('assessment-sheet/')){const out=assessmentSheet(s,u,decodeURIComponent(path.slice(17)));return new Response(singleSheetWorkbookBytes({title:out.title,note:out.note,sections:out.sheets}),{headers:{'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','content-disposition':`attachment; filename*=UTF-8''${encodeURIComponent(out.fileName)}`,'cache-control':'no-store'}});}
 if(request.method==='GET'&&path.startsWith('archive/')){const ar=s.archives.find(a=>a.id===path.slice(8));fail(ar&&canReadArchive(s,u,ar),'无权查看档案',403);return Response.json(isAdmin(u)?ar.employeeId===u.id?maskArchiveForEmployee(ar):ar:ar.employeeId===u.id?maskArchiveForEmployee(ar):archiveForReader(ar,u.id));}
 fail(request.method==='POST','接口不存在',404);fail(!request.headers.get('origin')||request.headers.get('origin')===url.origin,'来源校验失败',403);
 // 工作任务考核表的附件：按考核单和任务行上传，保存后立即生效。
 if(path==='upload'&&url.searchParams.has('assessmentId')){
  const a=s.assessments.find(a=>a.id===url.searchParams.get('assessmentId')),rowId=url.searchParams.get('rowId');let name='';try{name=decodeURIComponent(request.headers.get('x-file-name')||'');}catch{}name=name.trim();
  // 先核对权限和大小，再读取内容。
  const length=Number(request.headers.get('content-length')||0);fail(length<=FILE_BYTES,'文件超过10MB',413);checkAttach(s,u,a,rowId,name,length||1);
  const buffer=await request.arrayBuffer(),file={id:uid(),name:clean(name,200),size:buffer.byteLength,at:now()};addSheetFile(s,u,a,rowId,file);await env.BUCKET.put(key+'/'+file.id,buffer);
  s.audit.push({id:uid(),at:file.at,actorId:u.id,actorName:u.name,action:'uploadSheetFile',target:a.id,targets:[a.id],reason:null,details:{file:file.name}});await writeStore(env.DB,key,revision,s);return Response.json({ok:true,file});
 }
 if(path==='upload'){const taskId=url.searchParams.get('taskId'),t=s.tasks.find(t=>t.id===taskId),a=t&&s.assessments.find(a=>a.id===t.assessmentId);fail(a&&a.employeeId===u.id,'无权上传',403);const workflowIssue=assessmentWorkflowReason(s,a);fail(!workflowIssue,workflowIssue,409);fail(!isMonthlyCollaboration(a),'原表填写不需要上传成果，请填写员工总结与自评',409);fail(a.status==='active'&&['planned','returned'].includes(t.status),'当前任务不可上传',409);fail(t.attachments.length<10,'每项任务最多 10 个附件');const length=Number(request.headers.get('content-length')||0);fail(length<=10*1024*1024,'附件不能超过 10MB');const buffer=await request.arrayBuffer();fail(buffer.byteLength>0&&buffer.byteLength<=10*1024*1024,'附件大小须为 1B—10MB');const file={id:uid(),name:clean(decodeURIComponent(request.headers.get('x-file-name')||'附件'),200),size:buffer.byteLength,at:now()};await env.BUCKET.put(key+'/'+file.id,buffer);t.attachments.push(file);s.audit.push({id:uid(),at:now(),actorId:u.id,actorName:u.name,action:'上传附件',target:t.id});await writeStore(env.DB,key,revision,s);return Response.json({ok:true});}
 fail(Number(request.headers.get('content-length')||0)<=2*1024*1024,'请求过大',413);const b=await request.json();
 if(path==='candidate-reviews'){
  fail(candidateService,'仅正式工作区支持候选打分',403);
  fail(request.headers.get('content-type')?.split(';')[0].trim()==='application/json','请使用 JSON 提交评分',415);
  return Response.json(candidateService.save(u.id,b),{headers:{'Cache-Control':'private, no-store'}});
 }
 if(path==='candidate-reviews/remind'){
  fail(isAdmin(u),'仅管理员可以发送评分提醒',403);fail(candidateService,'仅正式工作区支持候选打分',403);fail(env.APP_MESSAGING,'当前部署尚未接入应用推送',409);
  const plan=env.APP_MESSAGING.candidatePlan(s,b.month),at=now();fail(!plan.problem,plan.problem,409);
  const event={...plan.event,id:plan.event.kind+':'+uid(),requestedBy:u.id,at};(s.notificationEvents||=[]).push(event);
  s.audit.push({id:uid(),at,actorId:u.id,actorName:u.name,action:'发送候选打分提醒',target:event.cycleId,details:{recipients:[event.recipientId],count:plan.count}});
  await writeStore(env.DB,key,revision,s);await env.APP_MESSAGING.flush(key);env.APP_MESSAGING.kick(key);
  return Response.json({reminder:{name:plan.name,count:plan.count,last:{at,status:env.APP_MESSAGING.receipt(event.id).status}}});
 }
 if(path==='department-reviews'){
  fail(departmentService,'仅正式工作区支持部门负责人评分',403);
  fail(request.headers.get('content-type')?.split(';')[0].trim()==='application/json','请使用 JSON 提交评分',415);
  return Response.json(departmentService.save(u.id,b),{headers:{'Cache-Control':'private, no-store'}});
 }
 if(['forceSyncExternalOkr','confirmExternalOkr','reopenExternalOkr'].includes(path)){fail(isAdmin(u),'需要管理员权限',403);fail(key==='company'&&!demo&&!s.pilotWorkspace,'仅正式工作区支持多维表格同步',409);fail(env.EXTERNAL_OKR,'多维表格同步尚未配置',409);const result=path==='forceSyncExternalOkr'?await env.EXTERNAL_OKR.sync({force:true,actorId:u.id,assessmentId:b.id}):path==='confirmExternalOkr'?await env.EXTERNAL_OKR.confirm(u.id,b.id,b.fingerprint):await env.EXTERNAL_OKR.unlock(u.id,b.id,b.reason);return Response.json({ok:true,...result});}
 if(path==='task-table/sync'){
  fail(env.TASK_TABLE,'此环境没有连接飞书，不能读取多维表格',409);const l=taskLinksOf(s).find(l=>l.id===b.id);fail(l&&(l.ownerId===u.id||isAdmin(u)),'联动已停止，请刷新',404);
  const found=await env.TASK_TABLE.readLink(l),latest=await readStore(env.DB,key,demo),result=applyTaskLink(latest.state,l.id,found,mutate);if(result.changed)await writeStore(env.DB,key,latest.revision,latest.state);if(result.updated)env.APP_MESSAGING?.kick(key);
  return Response.json({ok:true,...result});
 }
 if(path==='task-table/preview'){fail(env.TASK_TABLE,'此环境没有连接飞书，不能读取多维表格',409);return Response.json(await env.TASK_TABLE.preview(s,u,b),{headers:{'Cache-Control':'private, no-store'}});}
 validateSubmissionRevision(s,u,path,b,revision);
 if(path.startsWith('collaboration/')){
  const svc=collaboration;
  if(path==='collaboration/authorize'){const result=svc.begin(s,u,b);return Response.json({url:result.url},{headers:{'Set-Cookie':result.cookie}});}
  if(path==='collaboration/preferences')return Response.json(await svc.preferences(s,u,b));
  if(path==='collaboration/revoke'){svc.revoke(s,u);return Response.json({ok:true});}
  if(path==='collaboration/sync')return Response.json(svc.queueSync(s,u,b.month),{status:202});
  throw new AppError('接口不存在',404);
 }
 if(path==='cycle-reports/nudge'&&b.target&&b.target!=='submission'){fail(env.APP_MESSAGING,'当前部署尚未接入应用推送',409);const plan=env.APP_MESSAGING.nudgePlan(s,u,b.cycleId,key,b.target),at=now();s.notificationEvents||=[];const events=plan.eligible.map(p=>({id:plan.kind+':'+uid(),kind:plan.kind,cycleId:b.cycleId,month:plan.month,assessmentId:p.items[0].assessmentId,assessmentIds:[...new Set(p.items.map(i=>i.assessmentId))],recipientId:p.recipientId,requestedBy:u.id,at}));if(events.length){s.notificationEvents.push(...events);s.audit.push({id:uid(),at,actorId:u.id,actorName:u.name,action:'一键催办'+plan.label,target:b.cycleId,details:{recipients:events.map(e=>e.recipientId),count:events.length}});await writeStore(env.DB,key,revision,s);await env.APP_MESSAGING.flush(key);env.APP_MESSAGING.kick(key);}return Response.json({ok:true,requested:events.length,skipped:plan.skipped.length,delivery:events.map(e=>env.APP_MESSAGING.receipt(e.id))});}
 if(path==='cycle-reports/nudge'){fail(env.APP_MESSAGING,'当前部署尚未接入应用推送',409);const plan=env.APP_MESSAGING.nudgePlan(s,u,b.cycleId,key),at=now();s.notificationEvents||=[];const events=plan.eligible.map(p=>({id:'manual_nudge:'+uid(),kind:'manual_nudge',cycleId:b.cycleId,month:plan.month,assessmentId:p.assessmentId,recipientId:p.employeeId,requestedBy:u.id,at}));if(events.length){s.notificationEvents.push(...events);s.audit.push({id:uid(),at,actorId:u.id,actorName:u.name,action:'一键催促未提交员工',target:b.cycleId,details:{recipients:events.map(e=>e.recipientId),count:events.length}});await writeStore(env.DB,key,revision,s);await env.APP_MESSAGING.flush(key);env.APP_MESSAGING.kick(key);}return Response.json({ok:true,requested:events.length,skipped:plan.skipped.length,delivery:events.map(e=>env.APP_MESSAGING.receipt(e.id))});}
 if(path==='cycle-reports/nudge-person'){fail(env.APP_MESSAGING,'当前部署尚未接入应用推送',409);const plan=env.APP_MESSAGING.personPlan(s,u,b.cycleId,b.assessmentId,key),at=now();fail(!plan.published,'该员工结果已发布，无需催办',409);s.notificationEvents||=[];const events=plan.eligible.map(p=>({id:'manual_nudge_person:'+uid(),kind:'manual_nudge_person',cycleId:b.cycleId,month:plan.month,assessmentId:plan.assessmentId,recipientId:p.recipientId,requestedBy:u.id,at}));if(events.length){s.notificationEvents.push(...events);s.audit.push({id:uid(),at,actorId:u.id,actorName:u.name,action:'单独催办员工考核流程',target:plan.assessmentId,details:{employee:plan.employee,recipients:events.map(e=>e.recipientId),count:events.length}});await writeStore(env.DB,key,revision,s);await env.APP_MESSAGING.flush(key);env.APP_MESSAGING.kick(key);}return Response.json({ok:true,requested:events.length,skipped:plan.skipped.length,delivery:events.map(e=>env.APP_MESSAGING.receipt(e.id))});}
 if(path==='cycle-reports/refresh'){fail(isAdmin(u),'需要管理员权限',403);fail(env.APP_MESSAGING?.reports,'此部署尚未启用月度汇总',409);env.APP_MESSAGING.reports.sync(s,key);env.APP_MESSAGING.kick(key);return Response.json({ok:true});}
 if(path==='submitMonthlyForm'&&b.kind==='employee'){
  fail(env.APP_MESSAGING,'请先完成自建应用接入',409);const next=monthlyFormCandidate(s,u,b,mutate),actor=next.people.find(p=>p.id===u.id),assessment=next.assessments.find(a=>a.id===b.id);validateMonthlySubmission(next,actor,assessment);await env.APP_MESSAGING.prepareSubmission(next,actor,assessment);mutate(next,actor,'submitAssessment',{id:b.id});await writeStore(env.DB,key,revision,next);env.APP_MESSAGING.kick(key);return Response.json({ok:true,notification:{status:'queued'}});
 }
 if(path==='requestGoalConfirmation'){fail(env.APP_MESSAGING,'请先完成应用接入',409);const assessment=s.assessments.find(a=>a.id===b.id);fail(!isMonthlyCollaboration(assessment),'已取消目标确认，请直接填写并提交整月绩效',409);await env.APP_MESSAGING.prepareSubmission(s,u,assessment);mutate(s,u,path,b);await writeStore(env.DB,key,revision,s);env.APP_MESSAGING.kick(key);return Response.json({ok:true});}
 if(path==='submitAssessment'){
  fail(env.APP_MESSAGING,'请先完成自建应用接入',409);const assessment=s.assessments.find(a=>a.id===b.id);validateMonthlySubmission(s,u,assessment);await env.APP_MESSAGING.prepareSubmission(s,u,assessment);mutate(s,u,path,{id:b.id});await writeStore(env.DB,key,revision,s);env.APP_MESSAGING.kick(key);return Response.json({ok:true,notification:{status:'queued'}});
 }
 if(path.startsWith('app-messaging/')){
  fail(isAdmin(u),'需要管理员权限',403);const svc=env.APP_MESSAGING;fail(svc,'当前部署尚未接入自建应用推送',409);
  if(path==='app-messaging/save')return Response.json({ok:true,config:svc.save(b,u.id)});
  if(path==='app-messaging/check')return Response.json({ok:true,connection:await svc.check(u)});
  if(path==='app-messaging/test')return Response.json({ok:true,receipt:await svc.test(u,key)});
  if(path==='app-messaging/preview-directory')return Response.json({ok:true,preview:await svc.directoryPreview(s)});
  if(path==='app-messaging/apply-directory'){const counts=svc.applyDirectory(s,b.previewId);fail(s.people.some(p=>p.id===u.id&&p.active&&p.roles.includes('admin')),'同步结果不能停用当前管理员',409);counts.relinkedForms=syncOutOfDateAssessments(s,u,'飞书通讯录同步：直属上级或HRBP已变更',now(),'feishu_directory').length;s.directorySync={at:now(),counts,actorId:u.id};s.audit.push({id:uid(),at:s.directorySync.at,actorId:u.id,actorName:u.name,action:'从飞书同步员工与直属上级',target:'directory',details:counts});await writeStore(env.DB,key,revision,s);return Response.json({ok:true,counts});}
  if(path==='app-messaging/enable-people'){const at=now(),{names,...counts}=enablePeople(s,u,svc.directoryContacts(),b,at);s.audit.push({id:uid(),at,actorId:u.id,actorName:u.name,action:'批量启用飞书账号',target:'directory',targets:b.ids,details:{...counts,names}});await writeStore(env.DB,key,revision,s);return Response.json({ok:true,counts});}
  if(path==='app-messaging/retry'){svc.retry(b.id,b.confirmedNotReceived===true);return Response.json({ok:true});}
  throw new AppError('接口不存在',404);
 }
 if(path.startsWith('notifications/')){
  fail(isAdmin(u),'需要管理员权限',403);fail(env.REMINDERS,'此部署尚未接入群提醒',409);
  if(path==='notifications/save')return Response.json({ok:true,config:env.REMINDERS.save(b,u.id)});
  const result=path==='notifications/test'?await env.REMINDERS.test(s.calendar):path==='notifications/retry'?await env.REMINDERS.retry(b.id,s.calendar,b.confirmedNotReceived===true):null;
  fail(result,'接口不存在',404);fail(result.sent,result.status==='unknown'?'发送结果不确定，请先查看群内是否收到；系统不会自动重复发送。':'飞书未接受消息，请检查群机器人配置。错误码：'+result.errorCode,502);return Response.json({ok:true,...result});
 }
 if(path==='approveAccess'){
  fail(isAdmin(u),'需要管理员权限',403);fail(env.ACCESS_REQUESTS,'此部署不支持在线开通',409);const pending=await env.ACCESS_REQUESTS.get(b.requestId);fail(pending,'开通申请不存在',404);
  const binding=feishuPersonBinding(s,pending.open_id);fail(binding.status!=='conflict',ACCOUNT_BINDING_CONFLICT_MESSAGE,409);fail(!binding.person||b.employeeId===binding.person.id,'该飞书身份已绑定'+(binding.person?.name||'原员工')+'，请选原账号处理，不能重复新建人员',409);
  let person=s.people.find(p=>p.id===b.employeeId);fail(!b.employeeId||person,'目标员工不存在，请重新选择',404);
  if(person){fail(person.active,'请先启用该员工');fail(!person.feishuOpenId||person.feishuOpenId===pending.open_id,'该员工已绑定其他飞书身份',409);}
  else {mutate(s,u,'createPerson',{...b,name:pending.name,dept:b.dept||'待分配部门',roles:b.roles||[]});person=s.people.at(-1);}
  person.feishuOpenId=pending.open_id;s.audit.push({id:uid(),at:now(),actorId:u.id,actorName:u.name,action:'绑定飞书登录身份',target:person.id,details:{requestId:pending.id}});
  await writeStore(env.DB,key,revision,s);await env.ACCESS_REQUESTS.consume(pending.id);return Response.json({ok:true});
 }
 // Test email to the publisher's own mailbox: no result is published and nothing is saved.
 if(path==='testResultMail'){
  fail(isAdmin(u)||resultPublisher(s,u),'仅有发布考核结果职责的人可以发送测试邮件',403);
  const me=s.people.find(p=>p.id===u.id),to=me?.email||'';fail(to,'你的账号还没有登记邮箱：请先在“管理设置 → 飞书人员同步”中同步，或在人员维护中填写本人邮箱',409);
  const svc=env.RESULT_MAIL;if(demo||!svc)return Response.json({ok:true,status:'demo',to});
  fail(svc.status(u.id,u.feishuOpenId).authorized,'请先点击“授权飞书邮箱”完成授权',409);
  const messageId=await svc.send(u.id,{to,name:me.name,...testMailContent({base:svc.base,publisher:me.name}),dedupeKey:'perf-test-'+uid()},u.feishuOpenId);
  return Response.json({ok:true,status:'sent',to,messageId});
 }
 if(path==='publishResults'||path==='sendResultMail'){
  const ids=[...new Set(Array.isArray(b.ids)?b.ids.filter(x=>typeof x==='string'):[])].slice(0,500);fail(ids.length,'请选择员工',400);
  const outcome=[];
  for(const id of ids){const a=s.assessments.find(x=>x.id===id);
   try{fail(a&&canPublishResult(s,u,a),'无权发布该员工的结果',403);
    if(path==='publishResults'){fail(a.status==='active','该员工结果已发布',409);mutate(s,u,'publish',{id});}else {fail(a.status!=='active','结果尚未发布，不能发送邮件',409);fail(s.people.some(p=>p.id===a.employeeId&&p.active),'员工账号已停用，不能发送结果邮件',409);}
    outcome.push({id,name:a.employeeName,ok:true});}
   catch(e){if(!(e instanceof AppError))throw e;outcome.push({id,name:a?.employeeName||'',ok:false,error:e.message,status:e.status});}}
  const done=outcome.filter(o=>o.ok).map(o=>o.id);fail(done.length,outcome[0]?.error||'没有可处理的员工',outcome[0]?.status||409);
  if(path==='publishResults'){await writeStore(env.DB,key,revision,s);env.APP_MESSAGING?.kick(key);}
  const mail=b.sendMail===false?[]:await sendResultMails(env,key,u,done,demo);
  return Response.json({ok:true,outcome,mail});
 }
 const recommendationReview=path==='assignMonthlyCollaboration'&&b.recommendationDigest?(fail(collaboration,'此环境不支持推荐复核',409),collaboration.validateReview(s,u,b)):null;
 mutate(s,u,path,b);syncProductionForms(s);bindMissingRules(s);
 if(recommendationReview){const a=s.assessments.find(a=>a.id===b.assessmentIds[0]);a.collaborationRecommendationReview={...recommendationReview,assignmentVersion:a.collaborationAssignmentVersion};}
 await writeStore(env.DB,key,revision,s);env.APP_MESSAGING?.kick(key);const saved=path==='saveHrbpOkr'?s.assessments.find(a=>a.id===b.id):null;return Response.json({ok:true,...(saved?{savedContext:{workspaceId:key,assessmentId:saved.id,employee:saved.employeeName,month:s.cycles.find(c=>c.id===saved.cycleId)?.month,score:saved.hrbpOkrEvaluation.score,testOnly:!!s.pilotWorkspace}}:{})});
 }catch(e){if(!(e instanceof AppError))console.error('API error',e.message);return Response.json({error:e instanceof AppError?e.message:'服务处理失败，请联系 IT',...(e.code&&e instanceof AppError?{code:e.code}:{}),...(e.code==='PAGE_REVISION_CONFLICT'&&Number.isSafeInteger(e.currentRevision)?{currentRevision:e.currentRevision}:{})}, {status:e.status||500});}
}




// Send each published result to the employee's Feishu mailbox from the publisher's own mailbox, then record the status on the form.
async function sendResultMails(env,key,u,ids,demo){
 const svc=env.RESULT_MAIL;const results=[];
 for(const id of ids){const {state:s}=await readStore(env.DB,key,demo);const a=s.assessments.find(x=>x.id===id);if(!a||a.status==='active')continue;const p=s.people.find(x=>x.id===a.employeeId),to=p?.email||'';let r;
  if(!p?.active)r={status:'disabled'};
  else if(s.pilotWorkspace)r={status:'pilot'};
  else if(!to)r={status:'no_email'};
  else if(demo||!svc)r={status:'demo',to};
  else if(!svc.status(u.id,u.feishuOpenId).authorized)r={status:'not_authorized',to};
  else{try{const content=resultMailContent(s,a,{base:svc.base,publisher:u.name}),attempt=(a.resultMailHistory||[]).length+1;
    const messageId=await svc.send(u.id,{to,name:p.name,...content,dedupeKey:('perf-'+a.id).slice(0,48)+'-'+attempt},u.feishuOpenId);r={status:'sent',to,messageId};}
   catch(e){r={status:'failed',to,error:e instanceof AppError?e.message:'邮件发送失败'};}}
  results.push({id,name:a.employeeName,...r,at:now(),by:u.id,byName:u.name});}
 for(let i=0;i<3&&results.length;i++){const {state,revision}=await readStore(env.DB,key,demo);
  for(const {id,name,...r} of results){const a=state.assessments.find(x=>x.id===id);if(a){(a.resultMailHistory||=[]).push(r);a.resultMail=r;}}
  try{await writeStore(env.DB,key,revision,state);break;}catch(e){if(i===2||e?.code!=='WORKSPACE_WRITE_CONFLICT')throw e;}}
 return results;
}

// Reapply only guarded personal forms after a CAS conflict; every attempt rereads and revalidates live state.
export async function api(request,env,identity){
 const action=new URL(request.url).pathname.replace(/^\/api\/?/,'');
 if(request.method!=='POST'||!scopedSubmissionActions.has(action))return apiAttempt(request,env,identity);
 for(let attempt=0;attempt<3;attempt++){
  const response=await apiAttempt(request.clone(),env,identity);
  if(response.status!==409||attempt===2)return response;
  const result=await response.clone().json();if(result.code!=='WORKSPACE_WRITE_CONFLICT')return response;
 }
}
