import {test} from 'node:test';
import assert from 'node:assert/strict';
import {confirmSetup} from './confirm-setup.mjs';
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
import {TALENT_ITEMS,combinedItem,crossItems,profitResult,qualityItems} from '../lib/quarter-items.mjs';
import {adjustRules} from '../lib/score-adjust.mjs';
import {hrbpQualityEvents} from '../lib/quality-review.mjs';
const three=(...n)=>Object.fromEntries(TALENT_ITEMS.map((i,k)=>[i.key,n[k]??n[0]])),talent=(f,a,m,h=m)=>{f.act(a.managerId,'scoreTalent',{id:a.id,kind:'manager',values:three(m),comment:'培养两人'});f.act('hr1','scoreTalent',{id:a.id,kind:'hrbp',values:three(h),comment:'带教落地'});};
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
  submit(a){confirmSetup(s,a.id);act(a.employeeId,'submitMonthlyForm',{id:a.id,kind:'employee',source:monthlyFormSource(s,a,'employee'),form:{tasks:[],qualitySelfValues:six(8),cases:Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,'']))}});},
  rate(a,who,kind,n){act(who,'scoreQuality',{id:a.id,kind,values:six(n),comment:'依据',submissionId:a.monthlySubmission.id,qualityRound:a.qualityScoringRound||0});},
  cross(a,n1,n2,who='hr2'){act(who,'assignMonthlyCollaboration',{assessmentIds:[a.id],reviewerIds:['r1','r2'],reason:'协作'});for(const [r,n] of [['r1',n1],['r2',n2]])act(r,'scoreMonthlyCollaboration',{id:a.id,values:five(n),comment:'协作依据',assignmentVersion:a.collaborationAssignmentVersion,submissionId:a.monthlySubmission.id});},
  okr(a,score,who='hr1'){act(who,'saveHrbpOkr',{id:a.id,source:hrbpOkrSource(s,a),score,comment:''});}};
 return f;}
const full=(f,a,{q=8}={})=>{f.submit(a);f.okr(a,90);f.rate(a,a.managerId,'manager',q);f.rate(a,'hr2','hrbp',q);f.cross(a,8,9);};

test('季度考核的项目和权重；旧标记“经理级及以上”等于月度+季度',()=>{assert.deepEqual(QUARTER_ITEMS.map(i=>[i.name,i.weight]),[['工作任务',60],['价值观',10],['跨部门',10],['公司季度利润',10],['人才建设',10]]);assert.equal(quarterOf('2026-12'),Q);assert.equal(quarterLabel(Q),'2026年第四季度');assert.deepEqual(quarterMonths(Q),['2026-10','2026-11','2026-12']);assert.deepEqual(quarterList(new Date('2027-04-05')),['2027-Q2','2027-Q1',Q]);assert.equal(assessPlan({managerLevel:true}),'both');assert.equal(assessPlan({}),'monthly');});
test('发起12月：月度人员做月度，月度+季度和仅季度人员做季度；1月仅季度人员不考核',()=>{const f=fixture({plan:{mgr:'both',boss:'quarter'}});f.P('boss').managerId='admin';f.P('boss').hrbpId='hr1';assert.equal(f.of('mgr').kind,'quarter');assert.equal(f.of('mgr').quarter,Q);assert.equal(f.of('emp').kind,undefined);
 const pre=openCyclePreview(f.s,'2027-01');f.act('admin','openCycle',{month:'2027-01'});const c=f.s.cycles.find(c=>c.month==='2027-01');assert.equal(f.of('mgr',c).kind,undefined);assert.equal(f.of('boss',c),undefined);assert.equal(pre.none,1);assert.equal(pre.quarterly,0);assert.equal(pre.monthly,f.s.assessments.filter(a=>a.cycleId===c.id).length);assert.equal(f.see('hr1').roster.find(r=>r.personId==='boss'&&r.cycleId===c.id).state,'unplanned');});
test('季度考核五项加权只看总分；利润由任一HRBP录入；HRBP确认发布，上级不能发布',()=>{const f=fixture({plan:{mgr:'both'}}),a=f.of('mgr');full(f,a);let p=f.see('hr1').assessments.find(x=>x.id===a.id).preview;assert(p.blockers.some(x=>/人才建设/.test(x))&&p.blockers.some(x=>/利润/.test(x)));
 talent(f,a,7);for(const who of ['boss','mgr'])assert.throws(()=>f.act(who,'setQuarterProfit',{quarter:Q,target:100,actual:80}),/仅HRBP或管理员/);assert.equal(f.see('boss').quarter,null);assert.throws(()=>f.act('hr1','publish',{id:a.id}),/利润/);f.act('hr2','setQuarterProfit',{quarter:Q,target:1000000,actual:800000,note:'财务部结账数',expected:null});
 p=f.see('hr1').assessments.find(x=>x.id===a.id).preview;assert.equal(p.finalScore,85.5);assert.equal(p.grade,'良好');assert.throws(()=>f.act('boss','publish',{id:a.id}),/HRBP/);f.act('hr2','publish',{id:a.id});assert.equal(a.status,'published');assert.equal(a.publishedBy,'hr2');assert.equal(a.finalScore,85.5);assert.throws(()=>f.act('admin','setQuarterProfit',{quarter:Q,target:1,actual:1,expected:f.s.quarterSettings[Q].profit.at}),/不能再改/);
 const sheet=JSON.stringify(assessmentSheet(f.s,f.P('mgr'),a.id));assert(/财务部结账数/.test(sheet)&&/培养两人/.test(sheet)&&/2026年第四季度/.test(sheet));assert(!/姓名r1|姓名r2/.test(sheet));});
test('员工本人在发布前看不到人才建设和利润得分',()=>{const f=fixture({plan:{mgr:'both'}}),a=f.of('mgr');full(f,a);talent(f,a,7);f.act('admin','setQuarterProfit',{quarter:Q,target:7654321,actual:6543210,note:'利润机密',expected:null});assert(!/培养两人|带教落地|利润机密|7654321|姓名r1/.test(JSON.stringify(f.see('mgr').assessments)));assert(!/利润机密/.test(JSON.stringify(f.see('mgr').quarter)));});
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
test('季度考核各板块的权重与公司考核表一致；月度模板不变',()=>{
 const q={kind:'quarter'},share=l=>l.map(i=>i.share),sum=l=>l.reduce((n,i)=>n+i.weight,0);assert.deepEqual(share(qualityItems(q)),[2,2,1.5,1.5,1.5,1.5]);assert.deepEqual(share(crossItems(q)),[2,2,2,2,2]);assert.deepEqual(share(TALENT_ITEMS),[4,3,3]);for(const l of [qualityItems(q),crossItems(q),TALENT_ITEMS])assert.equal(sum(l),100);
 assert.deepEqual(crossItems(q).map(i=>i.name),['响应效率','完成质量','问题解决能力','协作配合度','专业赋能价值']);assert.deepEqual(qualityItems({}).map(i=>i.weight),[17,17,17,17,16,16]);assert.equal(crossItems({})[2].name,'问题解决');
 const f=fixture({plan:{mgr:'both'}}),a=f.of('mgr'),e=f.of('emp');for(const x of [a,e]){f.submit(x);f.act(x.managerId,'scoreQuality',{id:x.id,kind:'manager',values:{...six(8),q1:10},comment:'依据',submissionId:x.monthlySubmission.id,qualityRound:0});}
 const p=x=>f.see('hr1').assessments.find(y=>y.id===x.id).preview.managerQuality;assert.equal(p(a),8.4);assert.equal(p(e),8.34);assert.equal(combinedItem(8,9,{managerQuality:60,hrQuality:40}),8.4);assert.equal(combinedItem(8,undefined),null);
});
test('公司利润按目标和实际达成算分：封顶10分，低于60%为0分，可以先录目标',()=>{
 for(const [t,a,rate,score] of [[100,130,130,10],[100,95,95,9.5],[300,200,66.67,6.67],[100,60,60,6],[100,59.99,59.99,0],[100,-20,-20,0]])assert.deepEqual(profitResult(t,a),{rate,score});assert.deepEqual(profitResult(0,5),{rate:null,score:null});
 const f=fixture({plan:{mgr:'both'}}),a=f.of('mgr'),set=b=>f.act('admin','setQuarterProfit',{quarter:Q,expected:f.s.quarterSettings?.[Q]?.profit?.at??null,...b});full(f,a);talent(f,a,7);
 for(const b of [{target:0,actual:1},{target:'100',actual:1},{target:100,actual:1.234},{target:-5}])assert.throws(()=>set(b),/利润目标|实际达成/);
 set({target:200});let row=cycleProgress(f.s,f.s.cycles[0].id).rows.find(r=>r.id===a.id);assert(row.pending.some(p=>p.key==='profit'&&/待录入实际达成/.test(p.detail)));assert.throws(()=>f.act('hr1','publish',{id:a.id}),/实际达成/);
 set({target:200,actual:190,note:''});assert.equal(f.s.quarterSettings[Q].profit.score,9.5);assert.equal(f.s.quarterSettings[Q].profitHistory.length,1);assert.equal(f.see('hr1').quarter.quarters[0].profit.score,9.5);f.act('hr1','publish',{id:a.id});
 const sheet=assessmentSheet(f.s,f.P('mgr'),a.id).sheets.find(([n])=>/公司利润/.test(n))[1];assert.deepEqual(sheet[1].slice(0,2).concat(sheet[1].slice(3,6)),['公司',200,190,'95%',9.5]);
});
test('人才建设三项由上级和HRBP分别评分，按比例合成；缺一方不能发布；退回上级只清上级的分',()=>{
 const f=fixture({plan:{mgr:'both'}}),a=f.of('mgr');full(f,a);f.act('admin','setQuarterProfit',{quarter:Q,target:100,actual:100});const send=(who,kind,values,comment='依据')=>f.act(who,'scoreTalent',{id:a.id,kind,values,comment});
 for(const [who,kind] of [['hr1','manager'],['boss','hrbp'],['hr3','hrbp'],['mgr','manager']])assert.throws(()=>send(who,kind,three(8)),/评分人/);assert.throws(()=>send('boss','manager',{t1:8,t2:8}),/低绩效闭环/);assert.throws(()=>send('boss','manager',three(11)),/0—10/);assert.throws(()=>send('boss','manager',three(8),' '),/评分说明/);
 assert(hrbpQualityEvents(f.s).some(e=>e.assessmentId===a.id));send('boss','manager',three(10,8,6));let row=cycleProgress(f.s,f.s.cycles[0].id).rows.find(r=>r.id===a.id);assert(row.pending.some(p=>p.key==='hrbp_talent'));assert(!row.pending.some(p=>p.key==='talent'));assert.throws(()=>f.act('hr1','publish',{id:a.id}),/人才建设缺HRBP评分/);
 send('hr2','hrbp',three(5));const p=f.see('hr1').assessments.find(x=>x.id===a.id).preview;assert.equal(p.managerTalent,8.2);assert.equal(p.hrTalent,5);assert.equal(p.talent,6.92);assert(p.ready);assert(!hrbpQualityEvents(f.s).some(e=>e.assessmentId===a.id));
 f.act('hr1','returnToScorer',{id:a.id,target:'manager',reason:'再核对',submissionId:a.monthlySubmission.id});assert.equal(a.talentEvaluations.manager,undefined);assert(a.talentEvaluations.hrbp);assert.equal(a.talentHistory.length,1);
});
test('季度考核红线项：五条合并为一条规则，只用于季度考核，触碰即判0分；考核表列出触碰情况',()=>{
 const f=fixture({plan:{mgr:'both'}}),a=f.of('mgr'),e=f.of('emp'),item={kind:'minus',reason:'P0问题未闭环就过节点',ruleId:'red-line'},save=x=>f.act('hr1','saveScoreAdjust',{id:x.id,expected:null,items:[item]});
 const red=adjustRules(f.s).filter(r=>r.only==='quarter');assert.equal(red.length,1);assert.equal(red[0].name,'季度考核红线项');assert.equal(red[0].effect,'zero');for(const t of ['牺牲质量','弄虚作假','问题瞒报','绕开流程','推诿甩锅'])assert(red[0].text.includes('严禁')&&red[0].text.includes(t));
 assert.throws(()=>save(e),/规则/);assert.throws(()=>f.act('mgr','suggestScoreAdjust',{id:e.id,item}),/规则/);save(a);
 const p=f.see('hr1').assessments.find(x=>x.id===a.id).preview;assert.equal(p.finalScore,0);assert(p.ready);assert.match(p.gradeReason,/触碰季度考核红线项/);f.act('hr1','publish',{id:a.id});assert.equal(a.finalScore,0);assert.equal(a.grade,'不合格');
 const rows=assessmentSheet(f.s,f.P('hr1'),a.id).sheets.at(-1);assert.match(rows[0],/季度考核红线项/);assert.deepEqual(rows[1].slice(1).map(r=>r[2]),['触碰，总分判0分']);
});
test('以前保存过的统一规则自动补上季度考核红线项，改过的文字保留',()=>{
 const f=fixture(),old=adjustRules(f.s).slice(0,2);f.s.adjustRules={rules:[{...old[0],text:'改过的文字'},old[1]],at:'2026-12-20T00:00:00Z'};
 const now=adjustRules(f.s);assert.deepEqual(now.map(r=>r.id),['base-plus','base-zero','red-line']);assert.equal(now[0].text,'改过的文字');f.act('hr1','saveAdjustRules',{expected:f.s.adjustRules.at,rules:now.map(r=>r.id==='red-line'?{...r,text:'补充说明'}:r)});assert.equal(adjustRules(f.s)[2].text,'补充说明');assert.equal(adjustRules(f.s)[2].only,'quarter');
});
