import {activeZero,adjustApplies,pendingSuggestions,reviewableSuggestions} from './score-adjust.mjs';
import {rosterExcluded,assessmentWorkflowEnabled} from './assessment-eligibility.mjs';
import {effectiveOkr} from './external-okr.mjs';
import {hrbpIdsOf,hrbpNames,formRule} from './hrbp-of.mjs';
import {isQuarter} from './assess-kind.mjs';
import {quarterProfit,profitReady} from './quarter-review.mjs';
import {talentPending} from './quarter-items.mjs';
import {cycleKind} from './assess-setup.mjs';
import {isRatingsOnly,isHrbpOkr,workInputsDisabled} from './assessment-scope.mjs';
import {taskSelfComplete} from './task-self.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete} from './quality-self-review.mjs';
import {FORM_TYPE,FORM_TEMPLATE,formPreview,reviewersOf} from './form-engine.mjs';
import {isMonthlyCollaboration,monthlyReviewersOf,currentMonthlyEvaluation,requiredMonthlyReviewers} from './monthly-collaboration.mjs';
import {firstWorkdays,shanghaiTime} from './reminder-plan.mjs';
import {assessmentPushDate} from './monthly-push-policy.mjs';
import {moduleEnabled,tasksOnly,availableModules,hasModuleExemptions,allModulesDisabled,collaborationReady,MODULE_LABELS} from './module-policy.mjs';
import {managerSheetPending} from './work-sheet.mjs';
import {setupGate} from './form-setup-state.mjs';
const validScore=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10;
const complete=(v,items)=>!!v&&items.every(i=>validScore(v[i.key]));
const fresh=(e,t)=>e&&(e.taskVersion??t.version)===t.version&&(e.submissionVersion??0)===(t.submissionVersion||0);
export function cycleProgress(s,cycleId){
 const cycle=s.cycles.find(c=>c.id===cycleId);if(!cycle)return null;
 const admins=s.people.filter(p=>p.active&&p.roles.includes('admin')),adminIds=admins.map(p=>p.id),person=id=>s.people.find(p=>p.id===id),name=id=>person(id)?.name||'未配置',rule=s.rules.find(r=>r.id===cycle.ruleId),cycleRule=rule,globalIssues=[];
 if(!rule)globalIssues.push('尚未绑定经批准的评分规则');
 const paused=s.pilotWorkspace?[]:s.people.filter(p=>p.active&&p.assessmentPaused),inCycle=s.assessments.filter(a=>a.cycleId===cycle.id);
 // Current progress uses eligible accounts; historical forms remain in storage and the result history.
 const assessments=inCycle.filter(a=>assessmentWorkflowEnabled(s,a)),inactiveForms=inCycle.filter(a=>person(a.employeeId)?.active!==true).length;
 const rows=assessments.map(a=>{
  const rule=formRule(a,cycleRule),otherAdmins=adminIds.filter(id=>id!==a.employeeId),p=person(a.employeeId),ts=s.tasks.filter(t=>t.assessmentId===a.id),published=['published','archived'].includes(a.status),pending=[],isForm=a.formVersion===FORM_TYPE||rule?.type===FORM_TYPE,preview=!published&&isForm?formPreview(s,a,rule):a.calculationSnapshot||null;
  const add=(key,step,role,ids,detail='',taskId=null)=>{if(a.hrbpSelf&&['hrbp','admin'].includes(role)&&!ids.length||a.hrbpSelf&&role==='admin'){pending.push({key,step:step.replace('HRBP','管理员'),role:'admin',responsibleIds:otherAdmins.length?otherAdmins:adminIds,detail,taskId});return;}ids=[...new Set(ids.filter(Boolean))];if(role==='hrbp'&&ids.some(id=>person(id)?.active))ids=ids.filter(id=>person(id)?.active);const valid=ids.length&&ids.every(id=>person(id)?.active);if(role!=='admin'&&!valid){pending.push({key:key+':owner',step:'负责人待核对',role:'admin',responsibleIds:adminIds,detail:step+'：负责人未配置或已停用',taskId});return;}pending.push({key,step,role,responsibleIds:role==='admin'?adminIds:ids,detail,taskId});};
  // 加减分建议由员工本人以外的HRBP审批；只有本人一位HRBP的，提示管理员增加一位。
  const review=n=>{const ids=hrbpIdsOf(a).filter(id=>id!==a.employeeId);ids.length?add('adjust_review','待HRBP审批加减分建议','hrbp',ids,n+'条建议待采纳或不采纳'):add('adjust_review','加减分建议没有人可以审批','admin',[],'该员工的HRBP是本人，请管理员在组织架构中增加一位HRBP，由其审批');};
  // 严重违规判0分：不再等待其他评分，处理完建议即可发布。
  if(!published&&activeZero(s,a)){if(pendingSuggestions(a).length)review(pendingSuggestions(a).length);}
  else if(!published&&workInputsDisabled(a)){
   // 考评表没有确认时，员工还不能填写自评，由HRBP先处理。
   const gate=setupGate(s,a);
   if(gate){const own=hrbpIdsOf(a).filter(id=>id!==a.employeeId&&person(id)?.active&&person(id).roles.includes('hrbp'));add('form_confirm',gate.state==='unset'?'待HRBP设置考评表':gate.state==='changed'?'考评表有修改，待HRBP重新确认':'待HRBP确认考评表',own.length?'hrbp':'admin',own,(gate.problem?gate.problem+'，':'')+'在考评表维护中提交确认后，'+(tasksOnly(a)?'直属上级才能评分':'员工才能填写自评'));}
   if(moduleEnabled(a,'okr')&&isHrbpOkr(a)){const value=effectiveOkr(a);if(value.external&&!value.confirmed)add('external_okr',value.score===null?'OKR来源评分待核对':'待管理员确认OKR','admin',adminIds,value.problem||'核对多维表格分数后确认锁定');else if(value.sheet){if(!value.filled){if(!gate)add('work_sheet','待员工填写工作任务考核表','employee',[a.employeeId],'填写完成情况、实际完成时间和自评分');}else if(managerSheetPending(a))add('manager_sheet','待主管评工作任务','manager',[a.managerId],tasksOnly(a)?'填写目标完成情况说明并评分':'按工作任务考核表逐项评分');}else if(value.score===null&&gate?.state!=='unset')add('hrbp_okr','待HRBP录入OKR分数','hrbp',hrbpIdsOf(a),'录入0—100分');}
   if(adjustApplies(s,a)&&reviewableSuggestions(a,rule?.weights||FORM_TEMPLATE.referenceWeights).length)review(pendingSuggestions(a).length);
   if(!p?.active&&!allModulesDisabled(a))add('account','员工账号待核对','admin',adminIds);
   if(!gate&&moduleEnabled(a,'quality')&&a.monthlySubmission?.status!=='submitted'){if(!qualitySelfReviewComplete(a))add('quality_self','待员工综合素质自评','employee',[a.employeeId],'填写六项自评分及按分数要求的事项说明');else add('monthly_submit',a.monthlySubmission?.status==='returned'?'退回待重提':'待提交综合素质自评','employee',[a.employeeId]);}
   const ids=monthlyReviewersOf(a);if(moduleEnabled(a,'collaboration')&&ids.length!==requiredMonthlyReviewers(a,s.pilotWorkspace))add('monthly_assign','待HRBP指定跨部门评分人','hrbp',hrbpIdsOf(a),'指定两位不同的异部门评分人');
   if(moduleEnabled(a,'quality')&&a.monthlySubmission?.status==='submitted'){
    if(preview?.managerQuality===null&&(rule?.qualityScorer==='manager_only'||(rule?.weights||FORM_TEMPLATE.referenceWeights).managerQuality>0))add('manager_quality','待主管综合素质评分','manager',[a.managerId]);
    if(preview?.hrQuality===null&&rule?.qualityScorer!=='manager_only'&&(rule?.weights||FORM_TEMPLATE.referenceWeights).hrQuality>0)add('hrbp_quality','待HRBP综合素质评分','hrbp',hrbpIdsOf(a));
    if(talentPending(a))add('talent','待主管评人才建设','manager',[a.managerId],'季度考核的人才建设三项');
    if(talentPending(a,'hrbp')&&rule?.qualityScorer!=='manager_only'&&(rule?.weights||FORM_TEMPLATE.referenceWeights).hrQuality>0)add('hrbp_talent','待HRBP评人才建设','hrbp',hrbpIdsOf(a),'季度考核的人才建设三项');
    if(isQuarter(a)&&!profitReady(s,a.quarter))add('profit','公司季度利润待录入','hrbp',hrbpIdsOf(a),(quarterProfit(s,a.quarter)?'利润目标已录入，待录入实际达成':'录入利润目标和实际达成后自动算分')+'；任何一名HRBP录入一次即可');
   }
   if(collaborationReady(a)&&ids.length===requiredMonthlyReviewers(a,s.pilotWorkspace)){const remaining=ids.filter(id=>!currentMonthlyEvaluation(a,id));if(remaining.length)add('monthly_collaboration','待跨部门评分','reviewer',remaining,'完成跨部门五项评分');}
  }else if(!published){
   const crossRequired=(rule?.weights||FORM_TEMPLATE.referenceWeights).work>0&&(rule?.weights||FORM_TEMPLATE.referenceWeights).collaboration>0;
   if(isMonthlyCollaboration(a)&&crossRequired){const ids=monthlyReviewersOf(a);if(ids.length!==requiredMonthlyReviewers(a,s.pilotWorkspace))add('monthly_assign','待HRBP指定月度跨部门评分人','hrbp',hrbpIdsOf(a),'按原表指定两位评分人');else if(a.monthlySubmission?.status==='submitted'){const remaining=ids.filter(id=>!currentMonthlyEvaluation(a,id));if(remaining.length)add('monthly_collaboration','待月度跨部门评分','reviewer',remaining,'对当月整体协作表现完成五项评价');}}
   if(!p?.active)add('account','员工账号待核对','admin',adminIds);
   else if(!ts.length)add('goals','待填写工作目标','employee',[a.employeeId]);
   else if(Math.abs(ts.reduce((n,t)=>n+t.weight,0)-100)>0.001)add('weights','目标权重待修正','employee',[a.employeeId],'目标权重合计须为100%');
   else if(!isMonthlyCollaboration(a)&&!a.managerConfirmedAt)add('manager_goals','待主管确认目标','manager',[a.managerId]);
   else if(!isMonthlyCollaboration(a)&&!a.employeeConfirmedAt)add('employee_goals','待员工确认目标','employee',[a.employeeId]);
   else{
    const monthlySubmitted=a.monthlySubmission?.status==='submitted',policy=rule?.type===FORM_TYPE?rule:{weights:FORM_TEMPLATE.referenceWeights,collaborationScorer:'reviewers',qualityScorer:'manager_hrbp',bonusEnabled:true,noCross:'block'};
    for(const t of ts){
     if(isMonthlyCollaboration(a)){if(!monthlySubmitted&&!taskSelfComplete(t))add('fill:'+t.id,t.status==='returned'?'退回待员工修改总结与自评':'待填写员工总结与自评','employee',[a.employeeId],t.title,t.id);else if(monthlySubmitted&&(!fresh(t.managerEvaluation,t)||!validScore(t.managerEvaluation?.timeliness)||!validScore(t.managerEvaluation?.quality)))add('task_score:'+t.id,'待主管任务评分','manager',[a.managerId],t.title,t.id);continue;}
     const ids=reviewersOf(t),draft=!!t.result?.trim()&&validScore(t.selfEvaluation?.timeliness)&&validScore(t.selfEvaluation?.quality);
     if(t.cross&&!ids.length&&t.status!=='accepted')add('assign:'+t.id,'待HRBP指定验收人','hrbp',hrbpIdsOf(a),t.title,t.id);
     if(['planned','returned'].includes(t.status)&&(!draft||!t.cross||ids.length))add('fill:'+t.id,t.status==='returned'?'退回待员工补充':draft?'待员工提交任务成果':'待填写成果与自评','employee',[a.employeeId],t.title,t.id);
     if(isForm&&['submitted','accepted'].includes(t.status)&&(!validScore(t.selfEvaluation?.timeliness)||!validScore(t.selfEvaluation?.quality)))add('self:'+t.id,'已提交成果缺少自评，待核对','admin',adminIds,t.title,t.id);
     if(t.status==='submitted'&&(t.cross||monthlySubmitted||!isForm)){
      const needed=t.cross?ids:[a.managerId],remaining=needed.filter(id=>!t.reviews?.some(r=>r.actorId===id&&(r.round||0)===(t.submissionVersion||0)&&r.decision==='accepted'));
      if(remaining.length)add('accept:'+t.id,t.cross?'待跨部门验收':'待主管验收',t.cross?'reviewer':'manager',remaining,t.title,t.id);
     }
     const needsOkr=policy.weights.work>0&&(policy.weights.okr>0||(!ts.some(x=>x.cross)&&policy.noCross==='okr_only'));
     if(isForm&&t.status==='accepted'){
      if(monthlySubmitted&&needsOkr&&(!fresh(t.managerEvaluation,t)||!validScore(t.managerEvaluation?.timeliness)||!validScore(t.managerEvaluation?.quality)))add('task_score:'+t.id,'待主管任务评分','manager',[a.managerId],t.title,t.id);
      if(t.cross&&policy.weights.work>0&&policy.weights.collaboration>0){const keys=policy.collaborationScorer==='manager'?[['manager',a.managerId]]:ids.map(id=>['reviewer:'+id,id]);const missing=keys.filter(([key])=>!fresh(t.collaborationEvaluations?.[key],t)||!complete(t.collaborationEvaluations[key]?.values,FORM_TEMPLATE.collaboration)).map(([,id])=>id);if(missing.length)add('collaboration:'+t.id,'待协作五项评价',policy.collaborationScorer==='manager'?'manager':'reviewer',missing,t.title,t.id);}
     }
    }
    if(isForm){
     const missingCases=qualitySelfReviewRequired(a)?[]:FORM_TEMPLATE.quality.filter(i=>!a.qualityCases?.[i.key]?.trim());if(missingCases.length&&!qualitySelfReviewRequired(a))add('cases','待员工补充典型事例','employee',[a.employeeId],`缺${missingCases.length}项事例`);
     const missingSelf=qualitySelfReviewRequired(a)&&!qualitySelfReviewComplete(a);if(missingSelf)add('quality_self','待员工核心素质自评','employee',[a.employeeId],'请补齐六项自评分及按分数要求的事项说明');
     const submittedTasks=ts.every(t=>isMonthlyCollaboration(a)?taskSelfComplete(t):['submitted','accepted'].includes(t.status)&&validScore(t.selfEvaluation?.timeliness)&&validScore(t.selfEvaluation?.quality));
     if(!monthlySubmitted&&submittedTasks&&!missingCases.length&&!missingSelf)add('monthly_submit',a.monthlySubmission?.status==='returned'?'整月退回待重提':'待提交整月绩效','employee',[a.employeeId],a.monthlySubmission?.returnReason||'');
     if(monthlySubmitted&&policy.weights.quality>0){
      if((policy.qualityScorer==='manager_only'||policy.weights.managerQuality>0)&&preview?.managerQuality===null)add('manager_quality','待主管核心素质评分','manager',[a.managerId]);
      if(policy.qualityScorer==='manager_hrbp'&&policy.weights.hrQuality>0&&preview?.hrQuality===null){if(a.hrbpId===a.employeeId&&!a.hrbpSelfReviewAuthorized)add('self_hrbp','本人HRBP授权待核对','admin',adminIds);else add('hrbp_quality','待HRBP核心素质评分','hrbp',hrbpIdsOf(a));}
     }
     if(policy.bonusEnabled&&a.bonus?.status==='pending_manager')add('bonus_manager','加分待主管审批','manager',[a.managerId]);
     if(policy.bonusEnabled&&a.bonus?.status==='pending_hrd')add('bonus_hrd','加分待HRD审批','hrd',[a.hrdId]);
    }else if(ts.every(t=>t.status==='accepted')&&rule?.components)for(const item of rule.components)if(a.components?.[item.key]?.score==null)add('module:'+item.key,'待'+item.name+'评分',item.scorer==='manager'?'manager':'hrbp',item.scorer==='manager'?[a.managerId]:hrbpIdsOf(a));
   }
  }
  const legacyReady=!!rule?.components&&a.formVersion!==FORM_TYPE&&ts.length>0&&a.employeeConfirmedAt&&ts.every(t=>t.status==='accepted')&&rule.components.every(c=>a.components?.[c.key]?.score!=null);
  const scoringReady=published||(!pending.length&&(isForm?preview?.ready:legacyReady));
  if(!published&&!pending.length){if(!scoringReady)add('policy','评分规则或计算口径待核对','admin',adminIds,preview?.blockers?.join('；')||'尚未绑定批准规则');else if(allModulesDisabled(a)||s.pilotWorkspace)add('publish',allModulesDisabled(a)?'本月免考，待管理员发布':'评分齐全，待管理员发布','admin',adminIds);else{const own=hrbpIdsOf(a).filter(id=>id!==a.employeeId&&person(id)?.active&&person(id).roles.includes('hrbp'));if(own.length)add('publish','评分齐全，待HRBP确认并发布','hrbp',own,'核对评分后发布结果；管理员可以代办');else add('publish','评分齐全，待管理员发布','admin',adminIds);}}
  for(const item of pending)item.responsibleNames=item.responsibleIds.map(name).join('、');
  const order={account:0,form_confirm:1,goals:1,weights:1,manager_goals:2,employee_goals:3,fill:4,self:4,assign:5,monthly_assign:5,cases:6,work_sheet:6,quality_self:6,hrbp_okr:9,monthly_submit:7,accept:8,task_score:9,collaboration:10,monthly_collaboration:10,manager_sheet:11,manager_quality:11,talent:11,profit:13,hrbp_quality:12,hrbp_talent:12,adjust_review:12,bonus_manager:13,bonus_hrd:14};
  const ranked=[...pending].sort((a,b)=>(order[a.key.split(':')[0]]??20)-(order[b.key.split(':')[0]]??20)),current=ranked[0];
  const score=published?a.finalScore:scoringReady?(isForm?preview.finalScore:Math.min(100,Math.round(rule.components.reduce((n,c)=>n+a.components[c.key].score*c.weight/100,0)*100)/100)):null;
  return {id:a.id,departmentPath:(person(a.employeeId)?.departmentPath||a.departmentPath||a.department||'').trim(),assessmentScope:a.assessmentScope||'full',moduleParticipation:a.moduleParticipation||{},moduleParticipationReason:a.moduleParticipationReason||'',disabledModules:hasModuleExemptions(a)?availableModules(a).filter(key=>!moduleEnabled(a,key)):[],participationStatus:allModulesDisabled(a)?'本月免考':hasModuleExemptions(a)?'部分项目关闭':'',moduleScores:preview?.moduleScores||null,employeeId:a.employeeId,name:a.employeeName,department:a.department,position:a.position||'',manager:name(a.managerId),hrbp:hrbpNames(s.people,a)||name(a.hrbpId),...(a.kind?{kind:a.kind,quarter:a.quarter||''}:{}),published,submitted:published||!moduleEnabled(a,'quality')||a.monthlySubmission?.status==='submitted',scoringReady:!!scoringReady,score,grade:published?a.grade||'':scoringReady?preview?.grade||'':'',gradeReason:published?a.gradeReason||a.calculationSnapshot?.gradeReason||'':scoringReady?preview?.gradeReason||'':'',metrics:published?a.calculationSnapshot||{}:rule?preview||{}:{},status:published?(a.status==='archived'?'已归档':'已发布'):allModulesDisabled(a)?'本月免考':scoringReady?'评分齐全待发布':'流程未完成',stage:current?.step||(a.status==='archived'?'已归档':'已发布'),responsible:current?.responsibleIds.map(name).join('、')||'',pending,submittedAt:a.monthlySubmission?.at||a.monthlySubmission?.submittedAt||'',publishedAt:a.publishedAt||'',ruleName:(published?a.ruleSnapshot?.name:rule?.name)||'尚未批准'};
 });
 const enrolled=new Set(assessments.map(a=>a.employeeId)),exceptions=(s.pilotWorkspace?[]:s.people).filter(p=>p.active&&!p.assessmentPaused&&!enrolled.has(p.id)&&!cycle.regular&&!rosterExcluded(s,cycle.id,p.id)&&cycleKind(s,p,cycle)&&(!p.managerId||!p.hrbpId)).map(p=>({name:p.name,department:p.dept,reason:[!p.managerId?'直属上级未配置':'',!p.hrbpId?'HRBP未配置':''].filter(Boolean).join('；')}));
 // Exempt forms remain available for publishing/export, but do not block current progress or daily reminders.
 const progressRows=rows.filter(r=>!isExemptRow(r)),allPublished=progressRows.length>0?progressRows.every(r=>r.published):rows.length>0&&rows.every(r=>r.published),allScored=progressRows.length>0&&progressRows.every(r=>r.scoringReady);
 return {cycleId:cycle.id,month:cycle.month,...(cycle.regular?{regular:true}:{}),due:cycle.due,ruleName:rule?.name||'尚未批准',approvalReference:rule?.approvalReference||'',calendarConfirmed:!!cycle.calendarConfirmed,phase:allPublished?'complete':allScored?'scored':'progress',allScored,allPublished,globalIssues:allPublished?[]:globalIssues,counts:{...progressCounts(rows),inactive:inactiveForms},rows,exceptions,paused:paused.map(p=>({name:p.name,department:p.dept,reason:p.assessmentPauseReason||'个人考核暂缓'}))};
}
export const isExemptRow=r=>r?.participationStatus==='本月免考';
export function progressCounts(rows){const c=rows.filter(r=>!isExemptRow(r));return {total:c.length,submitted:c.filter(r=>r.submitted).length,completed:c.filter(r=>r.published).length,scored:c.filter(r=>r.scoringReady).length,unfinished:c.filter(r=>!r.published).length,employeePending:c.filter(r=>r.pending.some(p=>p.role==='employee')).length,exempt:rows.length-c.length};}
export function cyclePendingFor(report,recipientId){return report?.rows.filter(row=>!isExemptRow(row)).flatMap(row=>row.pending.filter(p=>p.role!=='admin'&&p.responsibleIds.includes(recipientId)).map(p=>({employee:row.name,employeeId:row.employeeId,assessmentId:row.id,...p})))||[];}
export function cycleReminderWindow(cycle,calendar,now,hour=9){
 const today=shanghaiTime(now),d=new Date(cycle.month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);const next=d.toISOString().slice(0,7),days=firstWorkdays(next,calendar),weekday=new Date(today.date+'T00:00:00Z').getUTCDay(),workday=calendar[today.date]===true||(calendar[today.date]!==false&&![0,6].includes(weekday));
 // 转正考核随时发起：完成日期当天及逾期后的工作日提醒。
 if(cycle.regular)return {date:today.date,startDate:cycle.due,overdue:today.date>cycle.due,eligible:cycle.remindersEnabled!==false&&today.date>=cycle.due&&workday&&today.hour>=hour&&today.hour<18};
 const startDate=assessmentPushDate(cycle.month);
 return {date:today.date,startDate,overdue:today.date>cycle.due,eligible:cycle.remindersEnabled!==false&&today.date>=startDate&&today.hour>=hour&&today.hour<18&&(today.date===startDate||days.includes(today.date)||today.date===cycle.due||(today.date>cycle.due&&workday))};
}
export function cycleReportSheets(report){
 const missing=v=>v==null?'未评':v;
 const disabled=(r,key)=>r.disabledModules?.includes(key)||r.moduleParticipation?.[key]===false;
 const changed=r=>(r.disabledModules?.length||Object.values(r.moduleParticipation||{}).some(v=>v===false));
 const exempt=r=>r.participationStatus==='本月免考'||(r.assessmentScope==='ratings_only'?['quality','collaboration']:['quality','collaboration','okr']).every(key=>disabled(r,key));
 const metric=(r,key,value)=>key!=='okr'&&r.metrics?.tasksOnly?'不考核':key==='collaboration'&&r.metrics?.noCross?'不配置':disabled(r,key)?'本月关闭':missing(value);
 const scopeNotes=report.rows.filter(changed).map(r=>['本月参评设置',`${r.name} / ${report.month} / ${exempt(r)?'本月免考':'关闭：'+['quality','collaboration','okr'].filter(key=>disabled(r,key)).map(key=>MODULE_LABELS[key]).join('、')} / ${r.moduleParticipationReason||'管理员按本月设置'}；仅本月生效，保留项独立展示，不合成总分，历史记录保留`]);
 if(report.rows.length&&report.rows.every(r=>r.assessmentScope==='ratings_only'))return [['月度两项评分',[['考核月份','员工','部门','状态','综合素质（100分）','跨部门评分（100分）','总分','直属上级','HRBP'],...report.rows.map(r=>[report.month,r.name,r.department,r.status,metric(r,'quality',r.moduleScores?.quality),metric(r,'collaboration',r.moduleScores?.collaboration),exempt(r)?'本月免考':'暂不合成总分',r.manager,r.hrbp])]],['流程未完成清单',[['员工','当前环节','当前责任人','待办'],...report.rows.filter(r=>!isExemptRow(r)).flatMap(r=>r.pending.map(p=>[r.name,r.stage,p.responsibleNames,p.step]))]],['范围与说明',[['评分范围','仅综合素质与跨部门评分'],['计分方式','两项分别展示，不合成总分或总体等级'],['工作事项','暂停填写与评分，历史数据保留'],['考核月份',report.month],['截止日期',report.due],['评分规则',report.ruleName],...report.globalIssues.map(x=>['待处理',x]),...scopeNotes]]];
 return [['月度结果汇总',[['考核月份','员工','部门','岗位','状态','最终或待发布总分','等级','等级判定依据','OKR（10分）','协作（10分）','工作事项（100分）','核心素质（100分）','加分','直属上级','HRBP','规则版本'],...report.rows.map(r=>[report.month,r.name,r.department,r.position,r.status,changed(r)?exempt(r)?'本月免考':'暂不合成总分':r.score==null?'未完成':r.score,changed(r)?'不生成':r.grade,changed(r)?'仅展示本月保留项目分数':r.gradeReason,metric(r,'okr',r.metrics.okr),metric(r,'collaboration',r.metrics.collaboration),changed(r)?'不合成':r.kind==='quarter'?'季度不适用':missing(r.metrics.work),metric(r,'quality',r.metrics.quality),changed(r)?'不计入':r.metrics.adjust?.zero?'判0分':missing(r.metrics.adjust&&r.metrics.bonus!=null?Math.round((r.metrics.bonus+r.metrics.adjust.plus-r.metrics.adjust.minus)*100)/100:r.metrics.bonus),r.manager,r.hrbp,r.ruleName])]],['流程未完成清单',[['考核月份','员工','部门','当前环节','当前责任人','具体待办','责任角色','任务或原因'],...report.rows.filter(r=>!isExemptRow(r)).flatMap(r=>r.pending.map(p=>[report.month,r.name,r.department,r.stage,p.responsibleNames,p.step,({employee:'员工',manager:'直属上级',hrbp:'HRBP',reviewer:'跨部门评分人',hrd:'HRD',admin:'管理员'})[p.role],p.detail]))]],['范围与说明',[['项目','内容'],...(report.rows.some(r=>r.metrics?.adjust)?[['加分列口径','加分项减去减分项后的净值，百分制，已计入总分']]:[]),...(report.regular?[['考核类别','转正考核：考核整个试用期的表现，按试用期标准定级']]:[]),...report.rows.filter(r=>r.kind==='quarter').map(r=>['季度考核',`${r.name}：工作任务60%、价值观（核心素质）10%、跨部门10%、公司季度利润10%（${missing(r.metrics.profit)}分）、人才建设10%（${missing(r.metrics.talent)}分），替代当月月度考核`]),['考核月份',report.month],['截止日期',report.due],['汇总状态',report.phase==='complete'?'全部结果已发布':report.phase==='scored'?'评分齐全，待HRBP确认并发布':'流程进行中，未完成项不计为0分'],['评分规则版本',report.ruleName],['批准依据',report.approvalReference||'尚未批准'],['参与考核人数',report.counts.total],['已发布人数',report.counts.completed],...report.globalIssues.map(x=>['管理员待处理',x]),...report.paused.map(p=>['个人考核暂缓',p.name+' / '+p.department+' / '+p.reason]),...report.exceptions.map(p=>['未生成考核单账号（待核对）',p.name+' / '+p.department+' / '+p.reason]),...scopeNotes]]];
}
// The progress report limited to some forms (an HRBP's own employees): counts recomputed, company-wide items dropped.
export function scopedProgress(report,keep){if(!report)return report;const rows=report.rows.filter(keep);return {...report,rows,globalIssues:[],exceptions:[],paused:[],counts:progressCounts(rows)};}
