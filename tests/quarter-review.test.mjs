import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {personFingerprint} from '../lib/person-fingerprint.mjs';
import {QUARTER_ITEMS,quarterList} from '../lib/quarter-review.mjs';
import {quarterOf,quarterLabel,quarterMonths,assessPlan} from '../lib/assess-kind.mjs';
import {openCyclePreview} from '../lib/assess-setup.mjs';
import {assessmentSheet} from '../lib/assessment-sheet.mjs';
import {cycleProgress,cycleReportSheets} from '../lib/cycle-progress.mjs';
import {appMessageCard,eventCurrent} from '../lib/app-events.mjs';
import {performanceReports} from '../lib/performance-report.mjs';
import {defaultCycleId} from '../lib/assessment-period.mjs';
import {hrbpIdsOf} from '../lib/hrbp-of.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
const Q='2026-Q4',six=n=>Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,n])),five=n=>Object.fromEntries(FORM_TEMPLATE.collaboration.map(i=>[i.key,n]));
// 经理 mgr（上级 boss），员工 emp、试用期 pro（上级 mgr）；HRBP hr1、hr2 共同负责；管理员 admin；评分人 r1/r2。
function fixture({month='2026-12',open=true,plan={}}={}){
 const s=emptyState(),p=(id,dept,roles=[],x={})=>({id,name:'姓名'+id,dept,position:'',roles,active:true,managerId:null,hrbpId:null,hrdId:null,...x}),co={hrbpId:'hr1',coHrbpIds:['hr2']};
 s.people=[p('admin','人力',['admin']),p('boss','总经办',['manager']),p('hr1','人力',['hrbp']),p('hr2','人力',['hrbp']),p('hr3','人力',['hrbp']),p('mgr','产品',['manager'],{managerId:'boss',...co}),p('r1','销售'),p('r2','财务'),p('emp','产品',[],{managerId:'mgr',...co}),p('pro','产品',[],{managerId:'mgr',...co,employmentType:'probation'})];
 s.rules=[{id:'rule',type:'okr-form-v1',name:'测试规则',status:'approved',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:undefined}];
 enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);
 const P=id=>s.people.find(x=>x.id===id),act=(who,name,b)=>mutate(s,P(who),name,b);for(const [id,v] of Object.entries(plan))P(id).assessPlan=v;
 if(open){act('admin','openCycle',{month});s.cycles[0].ruleId='rule';}
 const f={s,P,act,see:id=>view(s,P(id),false),// 部分操作会整体替换数据，这里始终读取最新的考核单。
  of:(id,c=s.cycles[0])=>{const a=s.assessments.find(a=>a.employeeId===id&&a.cycleId===c.id);return a&&new Proxy({},{get:(_,k)=>s.assessments.find(x=>x.id===a.id)?.[k]});},
  submit(a){act(a.employeeId,'submitMonthlyForm',{id:a.id,kind:'employee',source:monthlyFormSource(s,a,'employee'),form:{tasks:[],qualitySelfValues:six(8),cases:Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,'']))}});},
  rate(a,who,kind,n){act(who,'scoreQuality',{id:a.id,kind,values:six(n),comment:'依据',submissionId:a.monthlySubmission.id,qualityRound:a.qualityScoringRound||0});},
  cross(a,n1,n2,who='hr2'){act(who,'assignMonthlyCollaboration',{assessmentIds:[a.id],reviewerIds:['r1','r2'],reason:'协作'});for(const [r,n] of [['r1',n1],['r2',n2]])act(r,'scoreMonthlyCollaboration',{id:a.id,values:five(n),comment:'协作依据',assignmentVersion:a.collaborationAssignmentVersion,submissionId:a.monthlySubmission.id});},
  okr(a,score,who='hr1'){act(who,'saveHrbpOkr',{id:a.id,source:hrbpOkrSource(s,a),score,comment:''});}};
 return f;}
const full=(f,a,{q=8}={})=>{f.submit(a);f.okr(a,90);f.rate(a,a.managerId,'manager',q);f.rate(a,'hr2','hrbp',q);f.cross(a,8,9);};

test('季度考核的项目和权重；旧标记“经理级及以上”等于月度+季度',()=>{assert.deepEqual(QUARTER_ITEMS.map(i=>[i.name,i.weight]),[['工作任务',60],['价值观',10],['跨部门',10],['公司季度利润',10],['人才建设',10]]);assert.equal(quarterOf('2026-12'),Q);assert.equal(quarterLabel(Q),'2026年第四季度');assert.deepEqual(quarterMonths(Q),['2026-10','2026-11','2026-12']);assert.deepEqual(quarterList(new Date('2027-04-05')),['2027-Q2','2027-Q1',Q]);assert.equal(assessPlan({managerLevel:true}),'both');assert.equal(assessPlan({}),'monthly');});
test('发起12月：月度人员做月度，月度+季度和仅季度人员做季度；1月仅季度人员不考核',()=>{const f=fixture({plan:{mgr:'both',boss:'quarter'}});f.P('boss').managerId='admin';f.P('boss').hrbpId='hr1';assert.equal(f.of('mgr').kind,'quarter');assert.equal(f.of('mgr').quarter,Q);assert.equal(f.of('emp').kind,undefined);
 const pre=openCyclePreview(f.s,'2027-01');f.act('admin','openCycle',{month:'2027-01'});const c=f.s.cycles.find(c=>c.month==='2027-01');assert.equal(f.of('mgr',c).kind,undefined);assert.equal(f.of('boss',c),undefined);assert.equal(pre.none,1);assert.equal(pre.quarterly,0);assert.equal(pre.monthly,f.s.assessments.filter(a=>a.cycleId===c.id).length);assert.equal(f.see('hr1').roster.find(r=>r.personId==='boss'&&r.cycleId===c.id).state,'unplanned');});
test('季度考核五项加权只看总分；利润由管理员统一录入；HRBP确认发布，上级不能发布',()=>{const f=fixture({plan:{mgr:'both'}}),a=f.of('mgr');full(f,a);let p=f.see('hr1').assessments.find(x=>x.id===a.id).preview;assert(p.blockers.some(x=>/人才建设/.test(x))&&p.blockers.some(x=>/利润/.test(x)));
 f.act('boss','scoreTalent',{id:a.id,score:7,note:'培养两人'});for(const who of ['hr1','boss'])assert.throws(()=>f.act(who,'setQuarterProfit',{quarter:Q,score:8,note:'x'}),/管理员/);assert.throws(()=>f.act('hr1','publish',{id:a.id}),/利润/);f.act('admin','setQuarterProfit',{quarter:Q,score:8,note:'完成率95%',expected:null});
 p=f.see('hr1').assessments.find(x=>x.id===a.id).preview;assert.equal(p.finalScore,85.5);assert.equal(p.grade,'良好');assert.throws(()=>f.act('boss','publish',{id:a.id}),/HRBP/);f.act('hr2','publish',{id:a.id});assert.equal(a.status,'published');assert.equal(a.publishedBy,'hr2');assert.equal(a.finalScore,85.5);assert.throws(()=>f.act('admin','setQuarterProfit',{quarter:Q,score:1,note:'x',expected:f.s.quarterSettings[Q].profit.at}),/不能再改/);
 const sheet=JSON.stringify(assessmentSheet(f.s,f.P('mgr'),a.id));assert(/完成率95%/.test(sheet)&&/培养两人/.test(sheet)&&/2026年第四季度/.test(sheet));assert(!/姓名r1|姓名r2/.test(sheet));});
test('员工本人在发布前看不到人才建设和利润得分',()=>{const f=fixture({plan:{mgr:'both'}}),a=f.of('mgr');full(f,a);f.act('boss','scoreTalent',{id:a.id,score:7,note:'培养两人'});f.act('admin','setQuarterProfit',{quarter:Q,score:3.3,note:'利润机密',expected:null});assert(!/培养两人|利润机密|姓名r1/.test(JSON.stringify(f.see('mgr').assessments)));assert(!/利润机密/.test(JSON.stringify(f.see('mgr').quarter)));});
test('HRBP设置周期类别：同步进行中的月份，已提交的不自动改；不负责的HRBP、上级和本人不能设',()=>{const f=fixture();for(const who of ['hr3','boss','mgr'])assert.throws(()=>f.act(who,'setAssessPlan',{personIds:['mgr'],plan:'both'}),/HRBP|本人/);f.act('hr2','setAssessPlan',{personIds:['mgr'],plan:'quarter'});assert.equal(f.of('mgr').kind,'quarter');f.submit(f.of('emp'));f.act('hr1','setAssessPlan',{personIds:['emp'],plan:'both'});assert.equal(f.of('emp').kind,undefined);assert.equal(assessPlan(f.P('emp')),'both');assert.notEqual(personFingerprint(f.P('emp')),personFingerprint({...f.P('emp'),assessPlan:'monthly'}));});
test('本期类别单独选择：月度、季度只能一种，已提交须确认并退回；非季度末只能月度；可选本次不考核',()=>{const f=fixture(),c=f.s.cycles[0],a=f.of('emp'),set=(kind,x={})=>f.act('hr1','setCycleKind',{cycleId:c.id,personId:'emp',kind,...x});set('quarter');assert.equal(a.kind,'quarter');assert.equal(f.s.assessments.filter(a=>a.employeeId==='emp').length,1);full(f,a);assert.throws(()=>set('monthly'),/确认后再改/);set('monthly',{confirmReset:true});assert.equal(a.kind,undefined);assert.equal(a.monthlySubmission.status,'returned');assert.deepEqual(a.qualityEvaluations,{});
 f.act('hr1','setRosterParticipation',{cycleId:c.id,personId:'emp',include:false,reason:'长期休假'});assert.equal(f.of('emp'),undefined);assert.throws(()=>set('quarter'),/先纳入/);const g=fixture({month:'2027-01'});assert.throws(()=>g.act('hr1','setCycleKind',{cycleId:g.s.cycles[0].id,personId:'emp',kind:'quarter'}),/最后一个月/);});
test('一人多位HRBP：任何一位都能指定评分人、评分和发布，只取一份HRBP评分；其他HRBP不能',()=>{const f=fixture(),a=f.of('emp');assert.deepEqual(hrbpIdsOf(a),['hr1','hr2']);full(f,a);assert.equal(a.qualityEvaluations.hrbp.actorId,'hr2');f.rate(a,'hr1','hrbp',9);assert.equal(a.qualityEvaluations.hrbp.actorId,'hr1');assert.equal(a.qualityEvaluationHistory?.length??1,1);assert.throws(()=>f.rate(a,'hr3','hrbp',9),/评分人/);assert.throws(()=>f.act('hr3','publish',{id:a.id}),/HRBP/);
 const row=cycleProgress(f.s,f.s.cycles[0].id).rows.find(r=>r.id===a.id);assert.equal(row.pending.length,1);assert.deepEqual([row.pending[0].key,row.pending[0].role],['publish','hrbp']);assert.match(row.hrbp,/姓名hr1.*姓名hr2/);f.act('hr1','publish',{id:a.id});assert.equal(a.publishedBy,'hr1');});
test('更换共同负责的HRBP：仍在负责的人已评的分保留，离开的人已评的分重评',()=>{for(const [by,kept] of [['hr2',true],['hr1',false]]){const f=fixture(),a=f.of('emp');full(f,a);f.rate(a,by,'hrbp',7);const p=f.P('emp');p.departmentId=null;f.act('admin','savePerson',{personId:'emp',...p,hrbpId:'hr2',coHrbpIds:['hr3'],expected:personFingerprint(p)});assert.deepEqual(hrbpIdsOf(p),['hr2','hr3']);assert.deepEqual(hrbpIdsOf(f.of('emp')),['hr2','hr3']);assert.equal(!!a.qualityEvaluations.hrbp,kept);}});
test('转正考核随时发起：单独批次、月度权重、试用期分档，不影响月度；只限试用期员工',()=>{const f=fixture(),monthly=f.of('pro');assert.throws(()=>f.act('hr1','startRegular',{personId:'emp'}),/试用期/);for(const who of ['mgr','hr3'])assert.throws(()=>f.act(who,'startRegular',{personId:'pro'}),/HRBP/);
 f.act('hr2','startRegular',{personId:'pro'});const c=f.s.cycles.find(c=>c.regular),a=f.of('pro',c);assert(c&&a.kind==='regular'&&a.regularDue);assert.equal(f.of('pro').id,monthly.id);assert.throws(()=>f.act('hr1','startRegular',{personId:'pro'}),/进行中/);assert.notEqual(defaultCycleId(f.s.cycles),c.id);
 const e=f.s.notificationEvents.find(e=>e.kind==='regular_started');assert.equal(e.recipientId,'pro');assert(eventCurrent(f.s,e));assert.match(JSON.stringify(appMessageCard(f.s,e,'https://x.test/performance')),/转正考核/);
 full(f,a);assert(!eventCurrent(f.s,e));const p=f.see('hr1').assessments.find(x=>x.id===a.id).preview;assert.equal(p.finalScore,Math.round((((9*.7+8.5*.3)*10)*.7+80*.3)*100)/100);assert.match(p.grade,/转正/);f.act('hr1','publish',{id:a.id});assert.equal(monthly.status,'active');assert(!JSON.stringify(performanceReports(f.s,f.P('admin'))).includes(c.id));assert.equal(f.see('pro').results[0].kind,'regular');});
test('没有开过月份也能发起转正考核；进度表照常导出',()=>{const f=fixture({open:false});f.s.cycles=[];f.act('hr1','startRegular',{personId:'pro',due:new Date(Date.now()+20*864e5).toISOString().slice(0,10)});const r=cycleProgress(f.s,f.s.cycles[0].id);assert.equal(r.regular,true);assert.equal(r.rows.length,1);assert(JSON.stringify(cycleReportSheets(r)).includes('转正考核'));});
test('部门可设多位HRBP，成员和进行中的考核单一起更新',()=>{const f=fixture({plan:{mgr:'both'}});for(const id of ['mgr','emp','pro'])Object.assign(f.P(id),{departmentId:'d1',departmentPathIds:['d1'],departmentPath:'产品',hrbpAssignmentSource:'department_rule'});f.s.departments=[{id:'d1',name:'产品',parentId:null,level:1}];f.s.hrbpRules=[{departmentId:'d1',departmentName:'产品',hrbpId:'hr1',coHrbpIds:['hr2']}];
 f.act('admin','setDepartment',{departmentId:'d1',headId:null,hrbpIds:['hr3','hr1'],note:''});assert.deepEqual(hrbpIdsOf(f.P('emp')),['hr3','hr1']);assert.deepEqual(hrbpIdsOf(f.of('mgr')),['hr3','hr1']);assert.throws(()=>f.act('admin','setDepartment',{departmentId:'d1',headId:null,hrbpIds:['hr3','emp'],note:''}),/HRBP/);});
