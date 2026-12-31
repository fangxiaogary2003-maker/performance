import {ensure} from './errors.mjs';
import {carryReviewers} from './carry-reviewers.mjs';
import {setCycleFinished} from './cycle-finish.mjs';
import {isHrbpOf,hrbpNames} from './hrbp-of.mjs';
import {ineligibleReason,rosterExclusion} from './assessment-eligibility.mjs';
import {newAssessment,FORM_TYPE} from './form-engine.mjs';
import {canManageRoster} from './cycle-roster.mjs';
import {isHrbpOkr} from './assessment-scope.mjs';
import {hasModuleExemptions,tasksOnly} from './module-policy.mjs';
import {employmentType,staffCategory} from './employment-type.mjs';
import {assessmentMonthNow,currentMonth,shiftMonth,fifthWorkday} from './assessment-period.mjs';
import {returnForReassessment} from './reassessment.mjs';
import {syncRestored} from './person-relations.mjs';
import {addMessageEvent} from './app-events.mjs';
import {sheetHasManagerScores} from './work-sheet.mjs';
import {KIND_FROM,KIND_LABELS,PLANS,assessPlan,plannedKind,quarterOf,quarterLabel,quarterCycleMonth,formKind,isRegular,monthCycle} from './assess-kind.mjs';
// 考核设置（HRBP设置自己负责的人员，管理员可设置全员）：
// 1. 每个人的考核周期类别；2. 本期做月度还是季度考核（同一个月只有一种）；3. 随时发起转正考核。
const isAdmin=u=>!!u.roles?.includes('admin');
const PLAN_REASON='仅季度考核，本月不考核';
export const cycleKindChoice=(s,cycleId,personId)=>s.cycleKinds?.[cycleId]?.[personId]?.kind||null;
// 本期应做的考核类别：HRBP为本期单独选过的优先，其次按人员的周期类别；null 为本月不考核。
export function cycleKind(s,p,cycle){
 if(cycle.regular)return 'regular';if(s.pilotWorkspace||s.assessmentScope!=='hrbp_okr'||cycle.month<KIND_FROM)return 'monthly';
 return cycleKindChoice(s,cycle.id,p.id)||plannedKind(p,cycle.month);
}
// 产线员工（2026年12月起的月度、转正考核）只考核工作任务。
const onlyTasks=(s,a)=>{const c=s.cycles.find(c=>c.id===a.cycleId),p=s.people.find(p=>p.id===a.employeeId);return !!p&&!!c&&c.month>=KIND_FROM&&isHrbpOkr(a)&&formKind(a)!=='quarter'&&staffCategory(p)==='production';};
// 已经提交自评或有评分的考核单保持原来的内容，不因员工类别变化而作废已有评分。
const started=a=>!!a.monthlySubmission||[a.qualityEvaluations,a.monthlyCollaborationEvaluations].some(x=>Object.keys(x||{}).length>0)||sheetHasManagerScores(a.workSheet);
// 员工类别变化后同步进行中的考核单；保存后、系统启动时调用。
export function syncProductionForms(s){
 let changed=false;if(s.pilotWorkspace)return changed;
 for(const a of s.assessments){if(a.status!=='active')continue;const want=onlyTasks(s,a);if(want===(a.tasksOnly===true)||started(a))continue;if(want)a.tasksOnly=true;else delete a.tasksOnly;changed=true;}
 return changed;
}
export function enrollForm(s,p,cycle,extra={}){
 const kind=cycleKind(s,p,cycle);if(!kind)return null;const peer=s.assessments.find(a=>a.cycleId===cycle.id);
 const a=newAssessment(p,cycle.id,{assessmentScope:s.assessmentScope,qualitySelfReviewVersion:s.qualitySelfReviewEnabled===true?1:0,collaborationMode:peer?.collaborationMode||(peer?'task':'monthly'),...extra});
 if(p.noCross&&isHrbpOkr(a)&&cycle.month>=KIND_FROM)a.noCross=true;
 if(kind==='quarter'&&a.collaborationMode==='monthly')Object.assign(a,{kind,quarter:quarterOf(cycle.month)});if(kind==='regular')a.kind=kind;
 if(onlyTasks(s,a))a.tasksOnly=true;
 s.assessments.push(a);carryReviewers(s,a);return a;
}
// 换类别时沿用同一张考核单：员工还没提交的直接换；已提交的退回员工，按新的类别重新填写，原评分保留在历史中。
function convertForm(s,u,a,kind,month,at){
 const from=formKind(a);if(from===kind)return false;
 ensure(a.status==='active','本期结果已发布，不能更改考核类别',409);ensure(isHrbpOkr(a)&&a.collaborationMode==='monthly','本期考核单的评分方式不支持季度考核',409);
 ensure(!hasModuleExemptions(a),'本单关闭了部分考评项目，请先恢复后再改考核类别',409);
 const reason=`考核类别由${KIND_LABELS[from]}改为${KIND_LABELS[kind]}`;
 if(a.monthlySubmission?.status==='submitted')returnForReassessment(s,u,a,{reason:reason+'，请重新核对自评后提交',submissionId:a.monthlySubmission.id},at);
 else if(a.hrbpOkrEvaluation){(a.hrbpOkrHistory||=[]).push({...structuredClone(a.hrbpOkrEvaluation),clearedBy:u.id,clearReason:reason,clearedAt:at});delete a.hrbpOkrEvaluation;}
 (a.kindHistory||=[]).push({from,to:kind,at,actorId:u.id,actorName:u.name});
 if(kind==='quarter')Object.assign(a,{kind,quarter:quarterOf(month)});else{delete a.kind;delete a.quarter;}
 return true;
}
const formOf=(s,cycleId,personId)=>s.assessments.find(a=>a.cycleId===cycleId&&a.employeeId===personId);
// 周期类别变化后，同步还在进行的月份（员工已提交的考核单不自动改）。
function syncPlan(s,u,p,at){
 for(const c of s.cycles.filter(c=>!c.regular&&c.month>=KIND_FROM&&c.month>=assessmentMonthNow(new Date(at)))){
  if(cycleKindChoice(s,c.id,p.id))continue;const kind=cycleKind(s,p,c),a=formOf(s,c.id,p.id),x=rosterExclusion(s,c.id,p.id);
  if(a){
   if(a.status!=='active'||a.monthlySubmission?.status==='submitted'||hasModuleExemptions(a)||!isHrbpOkr(a)||a.collaborationMode!=='monthly')continue;
   if(kind){convertForm(s,u,a,kind,c.month,at);continue;}
   (s.rosterExclusions||=[]).push({id:crypto.randomUUID(),cycleId:c.id,personId:p.id,reason:PLAN_REASON,byPlan:true,at,actorId:u.id,actorName:u.name,assessment:structuredClone(a),tasks:structuredClone(s.tasks.filter(t=>t.assessmentId===a.id))});
   s.assessments=s.assessments.filter(y=>y.id!==a.id);s.tasks=s.tasks.filter(t=>t.assessmentId!==a.id);
  }else if(kind&&(x?x.byPlan:!c.partial)&&!ineligibleReason(s,p)){
   if(x){s.rosterExclusions=s.rosterExclusions.filter(r=>r!==x);if(x.assessment){s.assessments.push(x.assessment);s.tasks.push(...(x.tasks||[]));convertForm(s,u,x.assessment,kind,c.month,at);syncRestored(s,u,p,at);continue;}}
   enrollForm(s,p,c);
  }
 }
}
export function setAssessPlan(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不调整考核周期类别',403);ensure(Object.hasOwn(PLANS,b?.plan),'请选择考核周期类别');
 const ids=[...new Set(Array.isArray(b.personIds)?b.personIds:[b.personId].filter(Boolean))];ensure(ids.length&&ids.length<=500,'请选择员工');
 const people=ids.map(id=>s.people.find(p=>p.id===id));ensure(people.every(Boolean),'人员不存在',404);
 for(const p of people)ensure(isAdmin(u)||(p.id!==u.id&&isHrbpOf(u,p)),p.id===u.id?'不能调整本人的考核周期类别':'仅管理员或该员工的HRBP可以设置考核周期类别：'+p.name,403);
 for(const p of people)applyAssessPlan(s,u,p,b.plan,at);
 return {target:ids.join(',')};
}
export function applyAssessPlan(s,u,p,plan,at){
 ensure(Object.hasOwn(PLANS,plan),'请选择考核周期类别');if(assessPlan(p)===plan)return;
 p.assessPlan=plan;p.assessPlanChangedAt=at;p.assessPlanChangedBy=u.id;delete p.managerLevel;syncPlan(s,u,p,at);
}
export function setCycleKind(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不调整考核类别',403);const c=s.cycles.find(c=>c.id===b.cycleId),p=s.people.find(p=>p.id===b.personId);ensure(c&&!c.regular,'考核月份不存在',404);ensure(p,'人员不存在',404);
 ensure(['monthly','quarter'].includes(b.kind),'请选择月度考核或季度考核');ensure(canManageRoster(s,u,c.id,p.id),p.id===u.id?'不能调整本人的考核类别':'仅管理员或该员工的HRBP可以设置考核类别',403);
 ensure(c.month>=KIND_FROM,'2026年12月起才区分月度和季度考核',409);ensure(b.kind!=='quarter'||quarterCycleMonth(c.month),'季度考核在每季度最后一个月进行，本月只能选择月度考核',409);
 const a=formOf(s,c.id,p.id),x=rosterExclusion(s,c.id,p.id);ensure(!x||x.byPlan||a,'该员工本期不考核，请先纳入本期考核',409);
 if(a&&formKind(a)!==b.kind&&a.monthlySubmission?.status==='submitted')ensure(b.confirmReset===true,'员工已提交，改类别会退回员工重新核对并清空已有评分，请确认后再改',409);
 ((s.cycleKinds||={})[c.id]||={})[p.id]={kind:b.kind,at,actorId:u.id};
 if(a){convertForm(s,u,a,b.kind,c.month,at);return {target:a.id};}
 const issue=ineligibleReason(s,p);ensure(!issue,'暂不能纳入本期考核：'+issue,409);
 if(x){s.rosterExclusions=s.rosterExclusions.filter(r=>r!==x);if(x.assessment){s.assessments.push(x.assessment);s.tasks.push(...(x.tasks||[]));convertForm(s,u,x.assessment,b.kind,c.month,at);syncRestored(s,u,p,at);return {target:x.assessment.id};}}
 return {target:enrollForm(s,p,c).id};
}
// 是否配置跨部门评分：按岗位选择。不配置时跨部门的权重并入工作任务；选择对本月、已发起的后续月份和以后新发起的月份都生效。
export function setCrossReview(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不调整跨部门评分配置',403);ensure(typeof b?.enabled==='boolean','请选择是否配置跨部门评分');
 const ids=[...new Set(Array.isArray(b.ids)?b.ids:[])];ensure(ids.length&&ids.length<=500,'请选择员工');
 const forms=ids.map(id=>s.assessments.find(a=>a.id===id)),monthOf=a=>s.cycles.find(c=>c.id===a.cycleId);ensure(forms.every(Boolean),'考核单不存在',404);
 for(const a of forms){
  ensure(canManageRoster(s,u,a.cycleId,a.employeeId),a.employeeId===u.id?'不能调整本人的考评项目':'仅管理员或该员工的HRBP可以设置考评项目：'+a.employeeName,403);
  ensure(a.status==='active',a.employeeName+'的结果已发布，不能调整考评项目',409);ensure(isHrbpOkr(a)&&monthOf(a).month>=KIND_FROM,'2026年12月起的考核才能选择是否配置跨部门评分',409);
  ensure(!tasksOnly(a),a.employeeName+'是产线员工，只考核工作任务，不配置跨部门评分',409);
  ensure(formKind(a)!=='quarter',a.employeeName+'本期是季度考核，跨部门是固定项目',409);
 }
 const set=x=>{if(b.enabled)delete x.noCross;else x.noCross=true;};
 for(const a of forms){
  set(a);if(isRegular(a))continue;const p=s.people.find(p=>p.id===a.employeeId),month=monthOf(a).month;if(p)set(p);
  for(const x of s.assessments)if(x.employeeId===a.employeeId&&x.status==='active'&&isHrbpOkr(x)&&!isRegular(x)&&monthOf(x)?.month>month)set(x);
 }
 return {target:ids.join(',')};
}
// 转正考核：HRBP随时发起，单独一个批次，不影响当月的月度考核。
export function regularProblem(s,u,p){
 if(s.pilotWorkspace)return '独立测试中不发起转正考核';if(!p)return '人员不存在';
 if(!(isAdmin(u)||(p.id!==u.id&&isHrbpOf(u,p))))return p.id===u.id?'不能发起本人的转正考核':'仅该员工的HRBP或管理员可以发起转正考核';
 if(employmentType(p)!=='probation')return '仅试用期员工需要转正考核，请先核对员工类型';
 if(s.assessmentScope!=='hrbp_okr')return '当前考核方式不支持转正考核';
 if(s.assessments.some(a=>isRegular(a)&&a.employeeId===p.id&&a.status==='active'))return '该员工已有一份进行中的转正考核';
 return ineligibleReason(s,p);
}
const addDays=(date,n)=>{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
export function startRegular(s,u,b,at){
 const p=s.people.find(p=>p.id===b.personId),problem=regularProblem(s,u,p);ensure(!problem,problem,/^仅该员工|^不能发起/.test(problem||'')?403:409);
 const now=new Date(at),month=currentMonth(now),today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(now),due=b.due||addDays(today,7);
 ensure(/^\d{4}-\d{2}-\d{2}$/.test(due)&&Number.isFinite(Date.parse(due))&&due>=today&&due<=addDays(today,90),'完成日期须在今天起90天内');
 let c=s.cycles.find(c=>c.regular&&c.month===month);
 if(c&&formOf(s,c.id,p.id))ensure(false,'本月已为该员工发起过转正考核，结果请在转正考核批次中查看',409);
 if(!c){
  const bound=[...s.cycles].filter(c=>!c.regular&&c.ruleId&&s.rules.find(r=>r.id===c.ruleId)?.type===FORM_TYPE).sort((x,y)=>y.month.localeCompare(x.month))[0];
  c={id:crypto.randomUUID(),month,regular:true,remindersEnabled:true,due,calendarConfirmed:false,openedAt:at,ruleId:bound?.ruleId||null};s.cycles.push(c);
 }else if(due>c.due)c.due=due;
 delete c.finished;
 // 本月发起过又移出名单的：恢复原考核单，已填写的内容保留。
 const kept=rosterExclusion(s,c.id,p.id);s.rosterExclusions=(s.rosterExclusions||[]).filter(r=>r!==kept);
 let a=kept?.assessment;if(a){s.assessments.push(a);s.tasks.push(...(kept.tasks||[]));syncRestored(s,u,p,at);}else a=enrollForm(s,p,c,{collaborationMode:'monthly'});Object.assign(a,{regularDue:due,startedAt:at,startedBy:u.id,startedByName:u.name});
 addMessageEvent(s,{id:'regular_started:'+a.id+(kept?.assessment?':'+at:''),kind:'regular_started',assessmentId:a.id,recipientId:p.id});return {target:a.id};
}
// 发起月度 / 季度考核：HRBP为自己负责的人员发起，管理员可为全员发起。同一个月只有一个考核周期，
// 各HRBP分别发起自己的部门；还有人没发起时周期标记为 partial，之后由其他HRBP、管理员或自动开启补齐。
const inCharge=(s,u,p)=>isAdmin(u)||(p.id!==u.id&&isHrbpOf(u,p));
export const launchMonths=(now=new Date())=>[0,1,2,3].map(n=>shiftMonth(assessmentMonthNow(now),n));
const waiting=(s,c,p)=>!ineligibleReason(s,p)&&!formOf(s,c.id,p.id)&&!rosterExclusion(s,c.id,p.id)&&!!cycleKind(s,p,c);
// 给还没有考核单的人员生成考核单，返回人数。
export function enrollWaiting(s,c,people=s.people){const list=people.filter(p=>waiting(s,c,p));for(const p of list)enrollForm(s,p,c);if(c.partial&&!s.people.some(p=>waiting(s,c,p)))delete c.partial;return list.length;}
export function launchCycle(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不发起考核周期',403);ensure(isAdmin(u)||s.people.some(p=>inCharge(s,u,p)),'仅HRBP或管理员可以发起考核周期',403);
 ensure(launchMonths(new Date(at)).includes(b?.month),'只能发起当前考核月份及之后三个月');
 const ids=[...new Set(Array.isArray(b.personIds)?b.personIds:[])];ensure(ids.length&&ids.length<=2000,'请选择要发起考核的部门');
 const people=ids.map(id=>s.people.find(p=>p.id===id));ensure(people.every(Boolean),'人员不存在',404);
 for(const p of people)ensure(inCharge(s,u,p),p.id===u.id?'本人的考核由其他HRBP或管理员发起':'只能为自己负责的人员发起考核：'+p.name,403);
 const old=monthCycle(s,b.month),c=old||{id:crypto.randomUUID(),month:b.month,remindersEnabled:true,due:fifthWorkday(b.month,s.calendar),calendarConfirmed:false,openedAt:at,ruleId:null,partial:true};
 ensure(people.some(p=>waiting(s,c,p)),'所选人员都已发起，或本期不考核',409);
 if(!old)s.cycles.push(c);delete c.finished;const count=enrollWaiting(s,c,people);
 (c.launches||=[]).push({at,actorId:u.id,actorName:u.name,count});return {target:c.id};
}
// “考核周期启动”页面：自己负责的人员在各月份的发起情况。
export function launchView(s,u,now=new Date()){
 if(s.pilotWorkspace)return undefined;const people=s.people.filter(p=>p.active&&inCharge(s,u,p));if(!isAdmin(u)&&!people.length)return undefined;
 const months=launchMonths(now).map(month=>{const c=monthCycle(s,month);return {month,cycleId:c?.id||null,partial:!!c?.partial,due:c?.due||fifthWorkday(month,s.calendar),rule:s.rules.find(r=>r.id===c?.ruleId)?.name||'',launches:(c?.launches||[]).filter(x=>isAdmin(u)||x.actorId===u.id).slice(-5)};});
 return {months,people:people.map(p=>({id:p.id,name:p.name,dept:p.dept,departmentPath:p.departmentPath||p.dept,issue:ineligibleReason(s,p),...(employmentType(p)==='probation'?{regularIssue:regularProblem(s,u,p),managerName:s.people.find(x=>x.id===p.managerId)?.name||'',hrbpName:hrbpNames(s.people,p)}:{}),
  // in 已发起；out 本期不考核；none 按周期类别本月不考核；monthly / quarter 待发起。
  states:months.map(m=>{const c=monthCycle(s,m.month)||{id:'',month:m.month},a=c.id&&formOf(s,c.id,p.id),x=c.id&&rosterExclusion(s,c.id,p.id);return a?'in':x?(x.byPlan?'none':'out'):cycleKind(s,p,c)||'none';})}))};
}
export function setupMutate(s,u,action,b,at){
 if(action==='launchCycle')return launchCycle(s,u,b,at);
 if(action==='setCycleFinished')return setCycleFinished(s,u,b,at);
 if(action==='setAssessPlan')return setAssessPlan(s,u,b,at);
 if(action==='setCrossReview')return setCrossReview(s,u,b,at);
 if(action==='setCycleKind')return setCycleKind(s,u,b,at);
 if(action==='startRegular')return startRegular(s,u,b,at);
 return null;
}
// 管理员发起考核时的预览：下一个可发起的月份，以及将生成的月度、季度考核人数。
export function openCyclePreview(s,month){
 const c=monthCycle(s,month)||{id:'',month},people=s.people.filter(p=>!ineligibleReason(s,p)&&!(c.id&&formOf(s,c.id,p.id))),kinds=people.map(p=>cycleKind(s,p,c));
 return {month,quarter:quarterCycleMonth(month)?quarterLabel(quarterOf(month)):'',monthly:kinds.filter(k=>k==='monthly').length,quarterly:kinds.filter(k=>k==='quarter').length,none:kinds.filter(k=>!k).length};
}
export const nextOpenMonth=(s,now=new Date())=>{let m=assessmentMonthNow(now);while(monthCycle(s,m)&&!monthCycle(s,m).partial)m=shiftMonth(m,1);return m;};
