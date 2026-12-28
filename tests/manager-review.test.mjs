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
const Q=FORM_TEMPLATE.quality,vals=n=>Object.fromEntries(Q.map(i=>[i.key,n])),plus=(points,reason='攻克难题')=>({kind:'plus',points,reason}),three=n=>({t1:n,t2:n,t3:n}),talent={values:three(7),comment:'培养两人'};
function fixture({month='2026-12',submit=true,sheet=true,plan='both'}={}){
 const s=emptyState();s.people=demoState().people;const [e,m,h]=s.people.map(p=>p.id),P=id=>s.people.find(p=>p.id===id),act=(who,name,b)=>mutate(s,P(who),name,b);enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);
 act(h,'setAssessPlan',{personIds:[e],plan});act(h,'openCycle',{month});
 const f={s,e,m,h,P,act,get a(){return s.assessments.find(a=>a.employeeId===e);},data:who=>view(s,P(who),false),send:(b,who=m)=>act(who,'submitManagerReview',{id:f.a.id,source:managerReviewSource(s,f.a),...b})};
 if(sheet)act(h,'saveWorkSheet',{id:f.a.id,kind:'hrbp',version:0,rows:[['方案',60],['复盘',40]].map(([title,weight])=>({title,weight,standard:'按期交付',due:'12/20',result:'已完成',finishedAt:'12/19',selfTimeliness:8,selfQuality:8,selfNote:''}))});
 if(submit)confirmSetup(s,f.a.id);if(submit)act(e,'submitMonthlyForm',{id:f.a.id,kind:'employee',source:monthlyFormSource(s,f.a,'employee'),form:{tasks:[],qualitySelfValues:vals(8),cases:Object.fromEntries(Q.map(i=>[i.key,'']))}});
 return f;
}
const work=(f,n=8,comment='')=>f.a.workSheet.rows.map(r=>({id:r.id,timeliness:n,quality:n,comment}));
test('季度考核：上级一次提交工作任务、综合素质、人才建设和加减分建议',()=>{
 const f=fixture();assert.equal(f.a.kind,'quarter');let w=workbench(f.data(f.m),f.P(f.m),f.s.cycles[0].id);assert.equal(w.managerPending.find(r=>r.a.employeeId===f.e).quality.state,'pending');
 f.send({rating:{work:work(f),values:vals(8),comment:'稳定'},suggestions:[plus(3)]});w=workbench(f.data(f.m),f.P(f.m),f.s.cycles[0].id);assert.equal(w.managerPending.find(r=>r.a.employeeId===f.e).quality.label,'待评人才建设');
 f.send({talent});assert.equal(f.a.workSheet.rows[0].managerQuality,8);assert.equal(f.a.talentEvaluations.manager.values.t1,7);assert.equal(f.a.adjustSuggestions[0].status,'pending');
 w=workbench(f.data(f.m),f.P(f.m),f.s.cycles[0].id);assert(!w.managerPending.some(r=>r.a.employeeId===f.e));assert(!/攻克难题|培养两人/.test(JSON.stringify(f.data(f.e))));
});
test('任何一部分不通过，整次都不保存；只有直属上级能提交；旧页面不能覆盖',()=>{
 const f=fixture(),before=JSON.stringify(f.s),rating=()=>({work:work(f),values:vals(8),comment:'稳定'});
 assert.throws(()=>f.send({rating:rating(),talent:{values:three(8),comment:''}}),/评分说明/);assert.throws(()=>f.send({rating:rating(),talent:{values:three(11),comment:'x'}}),/0—10/);assert.throws(()=>f.send({rating:rating(),suggestions:[plus(11)]}),/不超过10/);assert.throws(()=>f.send({rating:{...rating(),work:undefined}}));assert.throws(()=>f.send({rating:{...rating(),work:work(f,9.5)}}),/评语/);assert.throws(()=>f.send({}),/没有需要提交/);assert.throws(()=>f.send({rating:rating()},f.h),/直属上级/);assert.equal(JSON.stringify(f.s),before);
 const old=managerReviewSource(f.s,f.a);f.send({rating:rating(),talent});assert.throws(()=>f.act(f.m,'submitManagerReview',{id:f.a.id,source:old,rating:rating()}),/已更新/);
});
test('员工提交自评前可以先提加减分建议，不能评分；草稿保留全部输入；月度考核不能评人才建设',()=>{
 let f=fixture({submit:false});assert.throws(()=>f.send({talent}),/等待员工提交/);f.send({suggestions:[plus(1)]});assert.equal(f.a.adjustSuggestions.length,1);
 f=fixture();f.act(f.m,'saveMonthlyFormDraft',{id:f.a.id,kind:'manager',source:monthlyFormSource(f.s,f.a,'manager'),form:{tasks:[],work:work(f,''),values:{},comment:'',review:{suggestions:[{kind:'minus',points:'',reason:'待补'}],talent:{values:{t1:6},comment:'草稿'}}}});
 const d=f.data(f.m).assessments.find(a=>a.id===f.a.id).monthlyFormDrafts.manager.form.review;assert.equal(d.suggestions[0].reason,'待补');assert.equal(d.talent.comment,'草稿');assert(!f.a.talentEvaluations);
 f=fixture({plan:'monthly'});assert.equal(f.a.kind,undefined);assert.throws(()=>f.send({talent}),/不是季度考核/);
});
