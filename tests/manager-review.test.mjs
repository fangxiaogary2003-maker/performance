import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,demoState,mutate,view} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {managerReviewSource,quarterForForm} from '../lib/manager-review.mjs';
import {quarterView} from '../lib/quarter-review.mjs';
import {workbench} from '../lib/workbench.mjs';
const Q=FORM_TEMPLATE.quality,vals=n=>Object.fromEntries(Q.map(i=>[i.key,n])),plus=(points,reason='攻克难题')=>({kind:'plus',points,reason}),NOW=new Date('2027-01-05T02:00:00Z');
const quarterScores={scores:{target:8,values:9,talent:7},notes:{target:'指标达成',values:'以身作则',talent:'培养两人'}};
function fixture({month='2026-12',submit=true,sheet=true}={}){
 const s=emptyState();s.people=demoState().people;const [e,m,h]=s.people.map(p=>p.id),P=id=>s.people.find(p=>p.id===id),act=(who,name,b)=>mutate(s,P(who),name,b);enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);act(h,'openCycle',{month});
 const f={s,e,m,h,P,act,get a(){return s.assessments.find(a=>a.employeeId===e);},get r(){return s.quarterReviews?.find(r=>r.employeeId===e);},
  data:who=>({...view(s,P(who),false),quarter:quarterView(s,P(who),NOW)}),send:(b,who=m)=>act(who,'submitManagerReview',{id:f.a.id,source:managerReviewSource(s,f.a),...b})};
 act(h,'setManagerLevel',{personIds:[e],value:true});act(h,'openQuarter',{quarter:'2026-Q4'});
 if(sheet)act(h,'saveWorkSheet',{id:f.a.id,kind:'hrbp',version:0,rows:[['方案',60],['复盘',40]].map(([title,weight])=>({title,weight,standard:'按期交付',due:'12/20',result:'已完成',finishedAt:'12/19',selfTimeliness:8,selfQuality:8,selfNote:''}))});
 if(submit)act(e,'submitMonthlyForm',{id:f.a.id,kind:'employee',source:monthlyFormSource(s,f.a,'employee'),form:{tasks:[],qualitySelfValues:vals(8),cases:Object.fromEntries(Q.map(i=>[i.key,'']))}});
 return f;
}
const work=(f,n=8,comment='')=>f.a.workSheet.rows.map(r=>({id:r.id,timeliness:n,quality:n,comment}));
test('上级一次提交：工作任务、综合素质、加减分建议、季度考核全部保存',()=>{
 const f=fixture();let w=workbench(f.data(f.m),f.P(f.m),f.s.cycles[0].id),row=w.managerPending.find(r=>r.a.employeeId===f.e);assert.equal(row.quality.state,'pending');assert.equal(row.quarter.state,'pending');
 f.send({rating:{work:work(f),values:vals(8),comment:'稳定'},suggestions:[plus(3)],quarter:{id:f.r.id,expected:null,...quarterScores,suggestions:[plus(2,'季度签约')]}});
 assert.equal(f.a.workSheet.rows[0].managerQuality,8);assert.equal(f.a.qualityEvaluations.manager.comment,'稳定');assert.equal(f.a.adjustSuggestions[0].status,'pending');assert.equal(f.a.scoreAdjust,undefined);assert.equal(f.r.manager.scores.target,8);assert.equal(f.r.adjustSuggestions[0].reason,'季度签约');
 w=workbench(f.data(f.m),f.P(f.m),f.s.cycles[0].id);assert(!w.managerPending.some(r=>r.a.employeeId===f.e));assert(!/攻克难题|季度签约|以身作则/.test(JSON.stringify(f.data(f.e))));
});
test('任何一部分不通过，整次都不保存；只有直属上级能提交；旧页面不能覆盖',()=>{
 const f=fixture(),before=JSON.stringify(f.s),rating=()=>({work:work(f),values:vals(8),comment:'稳定'}),quarter={id:f.r.id,expected:null,...quarterScores};
 assert.throws(()=>f.send({rating:rating(),quarter:{...quarter,notes:{}}}),/评分依据/);assert.throws(()=>f.send({rating:rating(),suggestions:[plus(11)]}),/不超过10/);assert.throws(()=>f.send({rating:{...rating(),work:undefined}}));assert.throws(()=>f.send({rating:{...rating(),work:work(f,9.5)}}),/评语/);assert.throws(()=>f.send({}),/没有需要提交/);assert.throws(()=>f.send({rating:rating()},f.h),/直属上级/);
 assert.throws(()=>f.send({quarter:{...quarter,id:'other'}}),/不一致/);assert.equal(JSON.stringify(f.s),before);
 const old=managerReviewSource(f.s,f.a);f.send({rating:rating()});assert.throws(()=>f.act(f.m,'submitManagerReview',{id:f.a.id,source:old,rating:rating()}),/已更新/);
});
test('员工提交自评前，可以先提加减分建议和季度评分；草稿保留全部输入',()=>{
 let f=fixture({submit:false});assert.throws(()=>f.send({rating:{work:work(f),values:vals(8),comment:'x'}}),/等待员工提交/);f.send({suggestions:[plus(1)],quarter:{id:f.r.id,expected:null,...quarterScores}});assert.equal(f.a.adjustSuggestions.length,1);assert.equal(f.r.manager.scores.talent,7);
 f=fixture();f.act(f.m,'saveMonthlyFormDraft',{id:f.a.id,kind:'manager',source:monthlyFormSource(f.s,f.a,'manager'),form:{tasks:[],work:work(f,''),values:{},comment:'',review:{suggestions:[{kind:'minus',points:'',reason:'待补'}],quarter:{id:f.r.id,expected:null,scores:{target:7},notes:{target:'草稿'},suggestions:[]}}}});
 const d=f.data(f.m).assessments.find(a=>a.id===f.a.id).monthlyFormDrafts.manager.form.review;assert.equal(d.suggestions[0].reason,'待补');assert.equal(d.quarter.scores.target,7);assert.equal(f.r.manager,null);assert(!f.a.adjustSuggestions);
});
test('季度考核只放进季度最后一个月的考评表；上级以外的人不带入',()=>{
 const f=fixture(),oct=fixture({month:'2026-11',sheet:false});const pick=(x,who)=>quarterForForm(x.data(who),x.data(who).assessments.find(a=>a.employeeId===x.e));
 assert.equal(pick(f,f.m).quarter,'2026-Q4');assert.equal(pick(oct,oct.m),null);assert.equal(pick(f,f.h),null);assert.equal(pick(f,f.e),null);
});
