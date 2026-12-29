import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view as project} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {monthlyFormSource,monthlyFormEditSource} from '../lib/monthly-form.mjs';
import {monthlyReviewersOf,currentMonthlyEvaluation,monthlyCollaborationSource} from '../lib/monthly-collaboration.mjs';
import {collaborationContext,collaborationReady} from '../lib/module-policy.mjs';
import {cycleProgress} from '../lib/cycle-progress.mjs';
import {setupGate,setupProblem} from '../lib/form-setup-state.mjs';
import {employeeTodo} from '../lib/employee-todos.mjs';
import {manualNudgePlan} from '../lib/manual-nudges.mjs';
import {eventCurrent} from '../lib/app-events.mjs';

const NOT_YET=/HRBP还没有确认考评表/,CHANGED=/考评表有修改/;
function fixture(month='2026-12'){
 const s=emptyState();s.assessmentScope='hrbp_okr';s.qualitySelfReviewEnabled=true;const person=(id,name,roles=[],extra={})=>({id,name,dept:'A部',roles,active:true,...extra});
 s.people=[person('e1','张三',[],{managerId:'m',hrbpId:'h',coHrbpIds:['h2'],feishuOpenId:'ou_e1'}),person('e2','李四',[],{managerId:'m',hrbpId:'h',feishuOpenId:'ou_e2'}),person('m','主管',['manager']),person('h','HRBP甲',['hrbp']),person('h2','HRBP乙',['hrbp']),person('r1','评分一',[],{dept:'B部'}),person('r2','评分二',[],{dept:'B部'}),person('r3','评分三',[],{dept:'B部'}),person('admin','管理员',['admin'])];
 const P=id=>s.people.find(p=>p.id===id);mutate(s,P('admin'),'openCycle',{month});mutate(s,P('admin'),'saveFormRule',{name:'规则',approvalReference:'测试批准',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 const c=s.cycles[0];mutate(s,P('admin'),'bindRule',{cycleId:c.id,ruleId:s.rules[0].id});const A=(id='e1')=>s.assessments.find(a=>a.employeeId===id&&a.cycleId===c.id);
 const f={s,c,P,A,act:(u,x,b)=>mutate(s,P(u),x,b)};
 f.key=id=>project(s,P('admin'),false).roster.find(r=>r.assessmentId===A(id).id).setup.key;
 f.confirm=(id='e1',u='h')=>f.act(u,'confirmForms',{items:[{id:A(id).id,key:f.key(id)}]});
 f.plan=(rows=[plan()],u='h',kind='hrbp')=>f.act(u,'saveWorkSheet',{id:A().id,kind,version:A().workSheet?.version||0,rows});
 f.fill=()=>f.act('e1','saveWorkSheet',{id:A().id,kind:'employee',version:A().workSheet.version,rows:A().workSheet.rows.map(r=>({...r,...done}))});
 const form=()=>({tasks:[],qualitySelfValues:vals(FORM_TEMPLATE.quality,8),cases:vals(FORM_TEMPLATE.quality,'事例')});
 f.self=(action='submitMonthlyForm')=>f.act('e1',action,{id:A().id,kind:'employee',source:monthlyFormSource(s,A(),'employee'),editSource:monthlyFormEditSource(s,A(),'employee','e1'),form:form()});
 f.cross=(u,v=8)=>f.act(u,'scoreMonthlyCollaboration',{id:A().id,values:vals(FORM_TEMPLATE.collaboration,v),comment:'依据',assignmentVersion:A().collaborationAssignmentVersion,submissionId:collaborationContext(A()),evaluationSource:monthlyCollaborationSource(A(),u)});
 f.assign=(ids=['r1','r2'])=>f.act('h','assignMonthlyCollaboration',{assessmentIds:[A().id],reviewerIds:ids,reason:'分派'});
 f.pending=()=>cycleProgress(s,c.id).rows.find(r=>r.name==='张三').pending;f.events=kind=>(s.notificationEvents||[]).filter(e=>e.kind===kind);
 return f;
}
const vals=(list,v)=>Object.fromEntries(list.map(i=>[i.key,v]));
const plan=(over={})=>({title:'上线客服系统',weight:100,standard:'全部功能可用',due:'12月20日前',source:'',...over});
const done={result:'已上线',finishedAt:'12月18日',selfTimeliness:8,selfQuality:8,selfNote:''};

test('确认前员工不能填写自评，确认后才能填；修改设置后要重新确认',()=>{
 const f=fixture();assert.equal(setupGate(f.s,f.A()).state,'unset');assert.throws(()=>f.self(),NOT_YET);assert.throws(()=>f.self('saveMonthlyFormDraft'),NOT_YET);
 f.plan();assert.equal(setupGate(f.s,f.A()).state,'wait');f.fill();assert.equal(f.A().workSheet.rows[0].result,'','确认前填的完成情况不保存');assert.equal(employeeTodo(project(f.s,f.P('e1'),false).assessments[0],[],f.P('e1')).stage,'wait_confirm');
 f.confirm();assert.equal(setupGate(f.s,f.A()),null);f.fill();
 f.plan([{...f.A().workSheet.rows[0],due:'12月25日前'}]);assert.equal(setupGate(f.s,f.A()).state,'changed');assert.throws(()=>f.self(),CHANGED);
 f.confirm('e1','h2');assert.equal(f.A().workSheet.rows[0].result,'已上线');f.self();assert.equal(f.A().monthlySubmission.status,'submitted');assert.equal(setupGate(f.s,f.A()),null);
});
test('员工可以在确认前先录入任务，确认后任务内容锁定；12月以前的月份不受影响',()=>{
 const f=fixture();f.plan([plan(done)],'e1','employee');assert.equal(f.A().workSheet.rows[0].title,'上线客服系统');assert.equal(f.A().workSheet.rows[0].result,'','确认前只保存任务部分');
 f.confirm();assert.throws(()=>f.act('e1','saveWorkSheet',{id:f.A().id,kind:'employee',version:f.A().workSheet.version,rows:[{...f.A().workSheet.rows[0],...done,title:'改名'}]}),/不能再改/);f.fill();assert.equal(f.A().workSheet.rows[0].title,'上线客服系统');assert.equal(f.A().workSheet.rows[0].result,'已上线');
 const old=fixture('2026-11');assert.equal(setupGate(old.s,old.A()),null);old.self();assert.equal(old.A().monthlySubmission.status,'submitted');assert(!old.A().crossStartedAt);
});
test('工作任务考评项没设置好不能确认，并说明缺什么',()=>{
 const f=fixture();assert.throws(()=>f.confirm(),/还没有设置工作任务/);
 for(const [way,text] of [['excel','还没有导入考核表'],['online','还没有录入工作任务'],['copy','还没有引用考核表'],['bitable','还没有读取多维表格']]){f.act('h','setFormPlan',{id:f.A().id,way});assert.equal(setupProblem(f.A()),text);assert.throws(()=>f.confirm(),new RegExp(text));}
 f.plan();const s2=structuredClone(f.s),a=s2.assessments.find(x=>x.id===f.A().id);a.workSheet.rows[0].weight=60;assert.match(setupProblem(a),/^考核表没有填好：/);
 f.act('h','removeWorkSheet',{id:f.A().id,version:f.A().workSheet.version});f.act('h','setDirectScore',{ids:[f.A().id]});assert.equal(setupProblem(f.A()),null);f.confirm();assert(f.A().formConfirm);
});
test('进度和催办：确认前责任人是HRBP，不催员工；确认后通知员工',()=>{
 const f=fixture(),now=new Date('2027-01-04T02:00:00Z');let p=f.pending().find(x=>x.key==='form_confirm');assert.equal(p.step,'待HRBP设置考评表');assert.deepEqual([...p.responsibleIds].sort(),['h','h2']);
 f.plan();p=f.pending();assert.equal(p.find(x=>x.key==='form_confirm').step,'待HRBP确认考评表');for(const k of ['work_sheet','quality_self','monthly_submit'])assert(!p.some(x=>x.key===k));
 const nudge=()=>manualNudgePlan(f.s,f.P('admin'),f.c.id,'k',{workflowEnabled:true},[],now).skipped.find(x=>x.name==='张三')?.reason||'';assert.match(nudge(),NOT_YET);
 assert.equal(f.events('form_confirmed').length,0);f.confirm();const e=f.events('form_confirmed');assert.equal(e.length,1);assert.equal(e[0].recipientId,'e1');assert.equal(eventCurrent(f.s,e[0]),true);assert(!f.pending().some(x=>x.key==='form_confirm'));assert.doesNotMatch(nudge(),NOT_YET);
});
test('确认后跨部门立即开始评分，不等员工自评；员工提交后已评分数保留，上级和HRBP等员工提交',()=>{
 const f=fixture();f.assign();f.plan();assert.equal(collaborationReady(f.A()),false);assert.throws(()=>f.cross('r1'),/请等待HRBP确认考评表/);assert.equal(project(f.s,f.P('r1'),false).assessments.length,0);assert(!f.pending().some(x=>x.key==='monthly_collaboration'));
 f.confirm();assert.deepEqual(f.events('monthly_collaboration').map(e=>e.recipientId).sort(),['r1','r2']);assert(f.events('monthly_collaboration').every(e=>eventCurrent(f.s,e)));
 const keys=f.pending().map(x=>x.key);assert(keys.includes('monthly_collaboration'));for(const k of ['manager_quality','hrbp_quality','manager_sheet'])assert(!keys.includes(k),k);assert.equal(f.events('manager_submission').length,0);
 const seen=project(f.s,f.P('r1'),false).assessments[0];assert.equal(seen.reviewOnly,true);assert(!JSON.stringify(seen).includes('上线客服系统'));assert.equal(collaborationReady(seen),true);
 f.cross('r1',9);f.fill();f.self();assert.equal(currentMonthlyEvaluation(f.A(),'r1').values[FORM_TEMPLATE.collaboration[0].key],9);assert.equal(f.events('monthly_collaboration').length,2,'提交后不重复通知');
 assert.equal(f.events('manager_submission').length,1);assert(f.pending().some(x=>x.key==='manager_quality'||x.key==='manager_sheet'));f.cross('r2',7);assert(!f.pending().some(x=>x.key==='monthly_collaboration'));
});
test('先确认后指定评分人：指定后自动开始；换人只通知新评分人；重新确认不重复通知，不清分数',()=>{
 const f=fixture();f.plan();f.confirm();assert.equal(f.events('monthly_collaboration').length,0);f.assign();assert.equal(f.events('monthly_collaboration').length,2);
 f.cross('r1');f.assign(['r1','r3']);assert.equal(f.events('monthly_collaboration').length,3);assert(currentMonthlyEvaluation(f.A(),'r1'));f.cross('r3');
 f.plan([{...f.A().workSheet.rows[0],due:'12月25日前'}]);assert.equal(collaborationReady(f.A()),true);f.confirm();assert.equal(f.events('monthly_collaboration').length,3);assert.equal(monthlyReviewersOf(f.A()).filter(id=>currentMonthlyEvaluation(f.A(),id)).length,2);
});
test('整月退回后跨部门暂停，员工重新提交后重新评分；员工始终看不到评分人',()=>{
 const f=fixture();f.assign();f.plan();f.confirm();f.cross('r1');f.fill();f.self();
 const own=()=>JSON.stringify(project(f.s,f.P('e1'),false));assert(!own().includes('"r1"'));
 f.act('h','returnToScorer',{id:f.A().id,target:'employee',submissionId:f.A().monthlySubmission.id,reason:'补充'});assert.equal(collaborationReady(f.A()),false);assert.throws(()=>f.cross('r2'),/重新提交后再评分/);
 f.self();assert.equal(collaborationReady(f.A()),true);assert.equal(currentMonthlyEvaluation(f.A(),'r1'),null);f.cross('r1');f.cross('r2');assert(currentMonthlyEvaluation(f.A(),'r2'));
});
test('不配置跨部门的，确认后不发起跨部门评分；改为配置后开始',()=>{
 const f=fixture();f.assign();f.act('h','setCrossReview',{ids:[f.A().id],enabled:false});f.plan();f.confirm();assert.equal(f.events('monthly_collaboration').length,0);
 f.act('h','setCrossReview',{ids:[f.A().id],enabled:true});assert.equal(setupGate(f.s,f.A()).state,'changed');f.confirm();assert.equal(f.events('monthly_collaboration').length,2);
});
test('月初员工自己填报当月任务：上级和HRBP立即可见，确认前可以继续修改',()=>{
 const f=fixture('2027-01'),mine=()=>project(f.s,f.P('e1'),false).assessments[0];assert.equal(employeeTodo(mine(),[],f.P('e1')).stage,'enter_tasks');assert.equal(mine().workSheetAccess.kind,'employee');assert.equal(mine().workSheetAccess.problem,null);
 f.plan([plan()],'e1','employee');for(const u of ['m','h','h2']){const x=project(f.s,f.P(u),false).assessments.find(a=>a.id===f.A().id);assert.equal(x.workSheet.rows[0].title,'上线客服系统',u);assert.equal(x.workSheet.kind,'employee');}
 assert.equal(employeeTodo(mine(),[],f.P('e1')).stage,'wait_confirm');f.plan([plan({title:'改过的任务'})],'e1','employee');assert.equal(f.A().workSheet.rows[0].title,'改过的任务');
 assert.equal(project(f.s,f.P('r1'),false).assessments.length,0);f.confirm();assert.equal(employeeTodo(mine(),[],f.P('e1')).stage,'work_sheet');
});
test('导入的任务：确认前上级、员工都能改，确认后只有HRBP能改，重新确认前也不放开',()=>{
 const f=fixture(),row=()=>f.A().workSheet.rows[0],edit=(u,kind,over)=>f.plan([{...row(),...over}],u,kind),access=u=>project(f.s,f.P(u),false).assessments.find(a=>a.id===f.A().id).workSheetAccess;
 const load=()=>f.act('h','importWorkSheets',{cycleId:f.c.id,items:[{id:f.A().id,version:f.A().workSheet?.version||0,rows:[plan({extra:[['项目阶段','二期'],['上级建议分','9']]})]}]});load();
 assert.equal(access('e1').problem,null);assert.equal(access('m').managerProblem,null);
 // 员工看不到的附加列原样保留，也改不了；录入人仍是HRBP，另记修改人。
 const mine=project(f.s,f.P('e1'),false).assessments[0].workSheet.rows;assert.deepEqual(mine[0].extra,[['项目阶段','二期']]);
 f.plan([{...mine[0],title:'员工改的',extra:[['项目阶段','三期'],['上级建议分','10']]}],'e1','employee');
 assert.equal(row().title,'员工改的');assert.deepEqual(row().extra,[['项目阶段','三期'],['上级建议分','9']]);assert.deepEqual(project(f.s,f.P('e1'),false).assessments[0].workSheet.rows[0].extra,[['项目阶段','三期']]);
 assert.equal(f.A().workSheet.kind,'hrbp');assert.equal(f.A().workSheet.importedByName,'HRBP甲');assert.equal(f.A().workSheet.editedByName,'张三');
 edit('m','manager',{due:'12月28日前'});assert.equal(row().due,'12月28日前');assert.equal(f.A().workSheet.editedByName,'主管');assert.equal(project(f.s,f.P('h'),false).roster.find(r=>r.assessmentId===f.A().id).task.editedByName,'主管');assert.equal(f.A().workSheetHistory.length,2);
 f.confirm();assert.match(access('m').managerProblem,/已由HRBP确认/);assert.equal(access('e1').problem,null);assert.equal(access('e1').locked,true);
 assert.throws(()=>edit('m','manager',{weight:100,title:'上级再改'}),/已由HRBP确认，任务不能再改/);assert.throws(()=>edit('e1','employee',{...done,title:'员工再改'}),/不能再改/);f.fill();assert.equal(row().result,'已上线');assert.equal(f.A().workSheet.editedByName,'主管');
 edit('h','hrbp',{title:'HRBP改的'});assert.equal(row().title,'HRBP改的');assert.equal(row().result,'已上线');assert.equal(f.A().workSheet.editedByName,undefined);assert.equal(setupGate(f.s,f.A()).state,'changed');
 assert.throws(()=>edit('m','manager',{title:'x'}),/已由HRBP确认/);assert.throws(()=>edit('e1','employee',{title:'x'}),CHANGED);
 f.confirm();f.self();edit('h','hrbp',{due:'12月30日前'});assert.equal(row().due,'12月30日前');
});
test('HRBP移除已确认的考核表后重新录入：确认前上级和员工又可以改',()=>{
 const f=fixture();f.plan();f.confirm();f.act('h','removeWorkSheet',{id:f.A().id,version:f.A().workSheet.version});assert.equal(f.A().formConfirm,undefined);
 f.plan([plan()],'m','manager');f.plan([{...f.A().workSheet.rows[0],title:'员工改的'}],'e1','employee');assert.equal(f.A().workSheet.rows[0].title,'员工改的');assert.equal(f.A().workSheet.kind,'manager');
 f.confirm();assert.throws(()=>f.plan([plan()],'m','manager'),/已由HRBP确认/);
});
