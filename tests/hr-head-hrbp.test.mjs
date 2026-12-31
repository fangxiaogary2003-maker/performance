import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {managerReviewSource} from '../lib/manager-review.mjs';
import {applyHrbpRules} from '../lib/hrbp-routing.mjs';
import {syncSelfHrbp} from '../lib/person-relations.mjs';
import {hrbpIdsOf,hrbpNames} from '../lib/hrbp-of.mjs';
import {cycleProgress} from '../lib/cycle-progress.mjs';
import {hrbpQualityEvents} from '../lib/quality-review.mjs';
import {assessmentSheet} from '../lib/assessment-sheet.mjs';
import {bindMissingRules} from '../lib/cycle-rule.mjs';
import {workbench} from '../lib/workbench.mjs';
import {collaborationContext} from '../lib/module-policy.mjs';
import {TALENT_ITEMS} from '../lib/quarter-items.mjs';
const Q='2026-Q4',six=n=>Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,n])),five=n=>Object.fromEntries(FORM_TEMPLATE.collaboration.map(i=>[i.key,n])),three=n=>Object.fromEntries(TALENT_ITEMS.map(i=>[i.key,n]));
// head 是人力资源部的HRBP（HR负责人、管理员），上级 boss；hr2 是另一位HRBP兼管理员；staff 是人力资源部员工，上级和HRBP都是 head。
function fixture({months=['2026-12'],plan='quarter',rule={hrbpId:'head'}}={}){
 const s=emptyState(),p=(id,dept,roles=[],x={})=>({id,name:'姓名'+id,dept,position:'',roles,active:true,managerId:null,hrbpId:null,hrdId:null,...x}),hr={departmentId:'hr',departmentPathIds:['hr'],departmentPath:'人力资源部'};
 s.people=[p('boss','总经办',['manager']),p('head','人力资源部',['admin','manager','hrbp'],{managerId:'boss',assessPlan:plan,...hr}),p('hr2','人力资源部',['admin','hrbp'],{managerId:'head',...hr}),p('staff','人力资源部',[],{managerId:'head',...hr}),p('r1','销售'),p('r2','财务')];
 s.hrbpRules=[{departmentId:'hr',departmentName:'人力资源部',...rule}];enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);
 const P=id=>s.people.find(x=>x.id===id),act=(who,name,b)=>mutate(s,P(who),name,b),f={s,P,act,see:id=>view(s,P(id),false),of:(id,m='2026-12')=>s.assessments.find(a=>a.employeeId===id&&a.cycleId===s.cycles.find(c=>c.month===m).id)};
 applyHrbpRules(s);for(const month of months)act('hr2','openCycle',{month});bindMissingRules(s);return f;}
const rows=[['方案',60],['复盘',40]].map(([title,weight])=>({title,weight,standard:'按期交付',due:'12/20',result:'',finishedAt:'',selfNote:''}));
function plan(f){const id=f.of('head').id;f.act('hr2','saveWorkSheet',{id,kind:'hrbp',version:0,rows});f.act('hr2','confirmForms',{items:[{id,key:f.see('hr2').roster.find(r=>r.assessmentId===id).setup.key}]});}
function submit(f){const a=()=>f.of('head');f.act('head','saveWorkSheet',{id:a().id,kind:'employee',version:a().workSheet.version,rows:a().workSheet.rows.map(r=>({...r,result:'已完成',finishedAt:'12/19',selfTimeliness:8,selfQuality:8,selfNote:''}))});f.act('head','submitMonthlyForm',{id:a().id,kind:'employee',source:monthlyFormSource(f.s,a(),'employee'),form:{tasks:[],qualitySelfValues:six(8),cases:Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,'']))}});}

test('HR负责人的HRBP默认为本人；本人对自己的考核单没有任何HRBP权限',()=>{const f=fixture(),a=f.of('head'),h=f.P('head');assert.equal(h.hrbpId,'head');assert.equal(h.hrbpSelf,true);assert.equal(a.kind,'quarter');assert.equal(a.hrbpSelf,true);assert.deepEqual(hrbpIdsOf(a),[]);assert.equal(hrbpNames(f.s.people,a),'姓名head');
 assert.equal(f.see('hr2').roster.find(r=>r.assessmentId===a.id).hrbpName,'姓名head');assert.equal(f.of('staff').hrbpId,'head');assert.equal(f.of('staff').hrbpSelf,undefined);
 for(const [name,b] of [['saveWorkSheet',{id:a.id,kind:'hrbp',version:0,rows}],['saveHrbpOkr',{id:a.id,source:hrbpOkrSource(f.s,a),score:100,comment:''}],['scoreQuality',{id:a.id,kind:'hrbp',values:six(10),comment:'好'}],['scoreTalent',{id:a.id,kind:'hrbp',values:three(10),comment:'好'}],['assignMonthlyCollaboration',{assessmentIds:[a.id],reviewerIds:['r1','r2']}],['saveScoreAdjust',{id:a.id,items:[{kind:'plus',points:5,reason:'x'}],expected:null}],['confirmForms',{items:[{id:a.id,key:'x'}]}],['publish',{id:a.id}]])assert.throws(()=>f.act('head',name,b),undefined,name);
 assert.throws(()=>f.act('hr2','setDirectScore',{id:a.id,source:hrbpOkrSource(f.s,a)}),/直属上级评分/);});
test('全流程不等HRBP评分：综合素质和人才建设全部按直属上级评分，加减分直接计入，由其他管理员发布',()=>{const f=fixture();plan(f);submit(f);f.act('hr2','assignMonthlyCollaboration',{assessmentIds:[f.of('head').id],reviewerIds:['r1','r2']});
 assert(!hrbpQualityEvents(f.s).some(e=>e.assessmentId===f.of('head').id));
 const work=f.of('head').workSheet.rows.map(r=>({id:r.id,timeliness:8,quality:8,comment:''})),send=b=>f.act('boss','submitManagerReview',{id:f.of('head').id,source:managerReviewSource(f.s,f.of('head')),...b});
 send({rating:{work,values:six(8),comment:'稳定'},talent:{values:three(7),comment:'培养两人'},suggestions:[{kind:'plus',points:2,reason:'超额完成招聘'}]});
 const a=()=>f.of('head');assert.equal(a().adjustSuggestions[0].status,'approved');assert.equal(a().scoreAdjust.items[0].points,2);for(const r of ['r1','r2'])f.act(r,'scoreMonthlyCollaboration',{id:a().id,values:five(8),comment:'配合好',assignmentVersion:a().collaborationAssignmentVersion,submissionId:collaborationContext(a())});
 const row=()=>cycleProgress(f.s,f.s.cycles[0].id).rows.find(r=>r.id===a().id);assert.deepEqual(row().pending.map(p=>p.key),['profit']);assert.deepEqual(row().pending[0].responsibleIds,['hr2']);
 f.act('hr2','setQuarterProfit',{quarter:Q,target:100,actual:80,expected:null});let p=f.see('hr2').assessments.find(x=>x.id===a().id).preview;assert.deepEqual([p.weights.managerQuality,p.weights.hrQuality],[100,0]);assert.equal(p.quality,80);assert.equal(p.talent,7);assert.equal(p.ready,true);assert.equal(p.finalScore,81);
 // 上级可以撤回自己填的加减分。
 f.act('boss','withdrawScoreSuggestion',{id:a().id,suggestionId:a().adjustSuggestions[0].id});p=f.see('hr2').assessments.find(x=>x.id===a().id).preview;assert.equal(p.finalScore,79);
 assert.deepEqual(row().pending.map(x=>[x.key,x.role]),[['publish','admin']]);assert.throws(()=>f.act('boss','publish',{id:a().id}),/HRBP|管理员/);f.act('hr2','publish',{id:a().id});assert.equal(a().finalScore,79);assert.equal(a().ruleSnapshot.qualityScorer,'manager_only');assert.equal(f.s.rules.find(r=>r.id===f.s.cycles[0].ruleId).weights.hrQuality,40);
 assert(!/HRBP评分 ×/.test(JSON.stringify(assessmentSheet(f.s,f.P('hr2'),a().id))));});
test('月度考核同样适用；待设置、待指定评分人由其他管理员处理，不派给本人',()=>{const f=fixture({plan:'monthly'}),a=f.of('head'),row=cycleProgress(f.s,f.s.cycles[0].id).rows.find(r=>r.id===a.id);assert.equal(a.kind,undefined);assert.deepEqual(row.pending.map(p=>p.key).sort(),['form_confirm','monthly_assign']);for(const p of row.pending){assert.deepEqual(p.responsibleIds,['hr2']);assert(!/HRBP/.test(p.step));}
 plan(f);submit(f);f.act('boss','scoreQuality',{id:a.id,kind:'manager',values:six(9),comment:'好',submissionId:f.of('head').monthlySubmission.id,qualityRound:0});const p=f.see('hr2').assessments.find(x=>x.id===a.id).preview;assert.equal(p.quality,90);assert(!p.blockers.some(x=>/HRBP评分/.test(x)));});
test('系统启动时补上：12月起未发布的考核单改为本人，11月保持原HRBP；重复执行不再变化',()=>{const f=fixture({months:['2026-11','2026-12']});const h=f.P('head');
 // 还原成上线前的样子：人员资料没有HRBP，考核单挂在 hr2 名下并已有评分。
 h.hrbpId=null;delete h.hrbpSelf;h.hrbpIssue='HRBP本人兼任规则尚未明确';for(const m of ['2026-11','2026-12']){const a=f.of('head',m);a.hrbpId='hr2';delete a.hrbpSelf;a.directScore={by:'hr2'};a.hrbpOkrEvaluation={score:88,actorId:'hr2'};}
 const nov=JSON.stringify(f.of('head','2026-11'));assert.equal(syncSelfHrbp(f.s),true);assert.equal(h.hrbpId,'head');const a=f.of('head');assert.equal(a.hrbpSelf,true);assert.equal(a.hrbpId,'head');assert.equal(a.directScore,undefined);assert.equal(a.hrbpOkrEvaluation,undefined);assert.equal(a.hrbpOkrHistory[0].score,88);assert.equal(JSON.stringify(f.of('head','2026-11')),nov);
 const after=JSON.stringify(f.s);assert.equal(syncSelfHrbp(f.s),false);assert.equal(JSON.stringify(f.s),after);});
test('部门另有共同负责的HRBP时，由另一位负责；改回只有本人时恢复为本人',()=>{const f=fixture({rule:{hrbpId:'head',coHrbpIds:['hr2']}});assert.equal(f.P('head').hrbpId,'hr2');assert.equal(f.of('head').hrbpSelf,undefined);
 f.act('hr2','setDepartment',{departmentId:'hr',headId:null,hrbpIds:['head'],note:''});assert.equal(f.P('head').hrbpSelf,true);assert.equal(f.of('head').hrbpSelf,true);
 f.act('hr2','setDepartment',{departmentId:'hr',headId:null,hrbpIds:['head','hr2'],note:''});assert.equal(f.of('head').hrbpId,'hr2');assert.equal(f.of('head').hrbpSelf,undefined);});
test('待我考评合并下属和归属人员，同一个人只算一次；不含本人',()=>{const f=fixture({plan:'monthly'}),d=f.see('head'),w=workbench(d,f.P('head'),f.s.cycles[0].id);assert(w.isManager&&w.isHrbp);assert(!w.hrbpPeople.some(r=>r.a.employeeId==='head'));
 const a=f.of('staff');f.act('head','setDirectScore',{id:a.id,source:hrbpOkrSource(f.s,a)});f.act('head','confirmForms',{items:[{id:a.id,key:f.see('head').roster.find(r=>r.assessmentId===a.id).setup.key}]});f.act('staff','submitMonthlyForm',{id:a.id,kind:'employee',source:monthlyFormSource(f.s,f.of('staff'),'employee'),form:{tasks:[],qualitySelfValues:six(8),cases:Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,'']))}});
 const x=workbench(f.see('head'),f.P('head'),f.s.cycles[0].id),one=x.reviewPending.filter(r=>r.a.employeeId==='staff');assert.equal(one.length,1);assert.deepEqual(one[0].as,['下属','归属人员']);assert.equal(new Set(x.reviewPending.map(r=>r.a.id)).size,x.reviewPending.length);});
