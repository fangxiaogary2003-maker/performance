import {test} from 'node:test';
import assert from 'node:assert/strict';
import {confirmSetup} from './confirm-setup.mjs';
import {emptyState,demoState,mutate,view} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {managerReviewSource} from '../lib/manager-review.mjs';
import {workbench} from '../lib/workbench.mjs';
import {isTopLeader,selfScoredRating,selfScoredSummary,CONFIRM_COMMENT} from '../lib/self-scoring.mjs';
const Q=FORM_TEMPLATE.quality,vals=n=>Object.fromEntries(Q.map(i=>[i.key,n]));
function fixture({position='CEO',grant=true}={}){
 const s=emptyState();s.people=structuredClone(demoState().people);const [e,m,h]=s.people.map(p=>p.id),P=id=>s.people.find(p=>p.id===id),act=(who,name,b)=>mutate(s,P(who),name,b);P(m).position=position;
 enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);act(h,'openCycle',{month:'2026-12'});
 const f={s,e,m,h,P,act,get a(){return s.assessments.find(a=>a.employeeId===e);},data:who=>view(s,P(who),false),form:who=>view(s,P(who),false).assessments.find(a=>a.employeeId===e),bench:()=>workbench(f.data(m),P(m),s.cycles[0].id).subordinates.find(r=>r.a.employeeId===e),
  submit(){confirmSetup(s,f.a.id);act(e,'submitMonthlyForm',{id:f.a.id,kind:'employee',source:monthlyFormSource(s,f.a,'employee'),form:{tasks:[],qualitySelfValues:vals(8),cases:Object.fromEntries(Q.map(i=>[i.key,'']))}});},
  send:rating=>act(m,'submitManagerReview',{id:f.a.id,source:managerReviewSource(s,f.a),rating})};
 if(grant)act(m,'setSelfScoring',{ids:[e],on:true});
 act(h,'saveWorkSheet',{id:f.a.id,kind:'hrbp',version:0,rows:[['方案',60,9.5,'提前三天完成'],['复盘',40,8,'']].map(([title,weight,n,selfNote])=>({title,weight,standard:'按期交付',due:'12/20',result:'已完成',finishedAt:'12/19',selfTimeliness:n,selfQuality:n,selfNote}))});
 return f;
}
test('只有CEO、品牌事业部总经理可以授权，且只能授权自己的直接下属',()=>{
 assert(isTopLeader({position:'CEO'}));assert(isTopLeader({position:'事业部总经理',departmentPath:'品牌事业部'}));
 for(const p of [{position:'事业部总经理',departmentPath:'业务中心'},{position:'总经理助理',departmentPath:'品牌事业部'},{position:'CEO',active:false},{}])assert(!isTopLeader(p));
 const f=fixture({grant:false}),direct=f.s.people.filter(p=>p.managerId===f.m).map(p=>p.id);
 assert.deepEqual(f.data(f.m).selfScoring.people.map(p=>p.id),direct);for(const who of [f.e,f.h])assert.equal(f.data(who).selfScoring,null);
 assert.throws(()=>f.act(f.h,'setSelfScoring',{ids:[f.e],on:true}),/仅CEO/);assert.throws(()=>f.act(f.m,'setSelfScoring',{ids:[f.e,f.h],on:true}),/直接下属/);assert.throws(()=>f.act(f.m,'setSelfScoring',{ids:[],on:true}),/请选择/);
 assert(!f.P(f.e).selfScoring);f.act(f.m,'setSelfScoring',{ids:direct,on:true});assert(f.data(f.m).selfScoring.people.every(p=>p.on));
 f.act(f.m,'setSelfScoring',{ids:[f.e],on:false});assert.equal(f.data(f.m).selfScoring.people.filter(p=>p.on).length,direct.length-1);assert.equal(f.form(f.e).selfScoring,undefined);
 f.P(f.e).staffCategory='production';assert.throws(()=>f.act(f.m,'setSelfScoring',{ids:[f.e],on:true}),/产线员工/);
});
test('下属提交后带出本人的打分，上级原样确认即生效，HRBP看到确认情况',()=>{
 const f=fixture();assert.equal(f.form(f.e).selfScoring.byName,f.P(f.m).name);assert.equal(selfScoredRating(f.form(f.m)),null);
 f.submit();assert.equal(f.bench().quality.label,'下属已打分，待确认');
 const r=selfScoredRating(f.form(f.m));assert.deepEqual(r.values,vals(8));assert.equal(r.comment,CONFIRM_COMMENT);assert.equal(r.work[0].comment,'下属说明：提前三天完成');assert.equal(r.work[1].comment,'');
 f.send(r);assert.equal(f.a.workSheet.rows[0].managerQuality,9.5);assert.equal(f.a.qualityEvaluations.manager.values[Q[0].key],8);assert.equal(f.a.selfScoreConfirm.changed,0);
 assert.equal(f.bench().quality.state,'done');assert.equal(f.form(f.h).selfScoreConfirm.changed,0);assert.equal(f.form(f.e).selfScoreConfirm,undefined);assert.equal(selfScoredRating(f.form(f.m)),null);
});
test('上级可以改分再确认，记录改动几处；发布前本人看不到改动',()=>{
 const f=fixture();f.submit();const r=selfScoredRating(f.form(f.m));r.values[Q[0].key]=7.5;r.work[1].timeliness=8.5;f.send(r);
 assert.equal(f.a.selfScoreConfirm.changed,2);assert.equal(f.a.workSheet.rows[1].managerTimeliness,8.5);assert.equal(f.a.workSheet.rows[1].selfTimeliness,8);
 const own=f.form(f.e);assert(!JSON.stringify(own).includes('8.5'));assert.deepEqual(own.qualityEvaluations,{});
});
test('没有上级确认，下属的打分不计入评分；没有授权时不带出',()=>{
 const f=fixture();f.submit();assert(!f.a.qualityEvaluations?.manager);assert(f.a.workSheet.rows.every(r=>r.managerQuality==null));assert(f.form(f.h).preview.blockers.length>0);
 const g=fixture({grant:false});g.submit();assert.equal(selfScoredRating(g.form(g.m)),null);assert.equal(g.bench().quality.label,'待评分（工作任务和综合素质）');
});
test('换了直属上级或上级不再任职，授权自动失效；退回重填后重新确认',()=>{
 const f=fixture();f.submit();f.P(f.m).position='部门经理';assert.equal(f.form(f.m).selfScoring,undefined);f.P(f.m).position='CEO';
 f.send(selfScoredRating(f.form(f.m)));f.act(f.m,'returnAssessment',{id:f.a.id,reason:'请补充'});assert.equal(f.form(f.h).selfScoreConfirm,undefined);
 f.a.managerId=f.h;assert.equal(f.form(f.h).selfScoring,undefined);
});
test('CEO、品牌事业部总经理只查看下属的考评表，不能录入或修改任务；其他上级不受影响',()=>{
 const f=fixture({grant:false}),rows=[{title:'新任务',weight:100,standard:'按期交付',due:'12/20'}],put=()=>f.act(f.m,'saveWorkSheet',{id:f.a.id,kind:'manager',version:f.a.workSheet?.version||0,rows});
 delete f.a.formConfirm;assert.match(f.form(f.m).workSheetAccess.managerProblem,/由HRBP或下属本人维护/);assert(f.form(f.m).workSheet.rows.length);assert.throws(put,/由HRBP或下属本人维护/);
 f.P(f.m).position='部门经理';assert.doesNotMatch(f.form(f.m).workSheetAccess.managerProblem||'',/由HRBP或下属本人维护/);
});
test('确认评分列表：显示下属打分的合计，可以直接确认；有草稿的要打开核对',()=>{
 const f=fixture();assert.equal(selfScoredSummary(f.form(f.m),f.m),null);f.submit();
 const x=selfScoredSummary(f.form(f.m),f.m);assert.equal(x.work,89);assert.equal(x.quality,8);assert.equal(x.direct,true);
 const g=fixture();g.submit();g.a.monthlyFormDrafts={manager:{actorId:g.m,kind:'manager',source:'',form:{}}};assert.equal(selfScoredSummary(g.form(g.m),g.m).direct,false);
 f.send(x.rating);assert.equal(f.a.selfScoreConfirm.changed,0);assert.equal(f.bench().quality.state,'done');assert.equal(f.bench().task.score,89);assert.equal(selfScoredSummary(f.form(f.m),f.m),null);
});
test('季度考核不能直接确认，要先填人才建设',()=>{
 const f=fixture();f.submit();f.a.kind='quarter';const x=selfScoredSummary(f.form(f.m),f.m);assert.equal(x.quarter,true);assert.equal(x.direct,false);
});
