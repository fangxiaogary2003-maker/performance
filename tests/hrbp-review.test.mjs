import {test} from 'node:test';
import assert from 'node:assert/strict';
import {confirmSetup} from './confirm-setup.mjs';
import {demoState,emptyState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {hrbpReviewSource} from '../lib/hrbp-review.mjs';
import {workbench} from '../lib/workbench.mjs';
const vals=n=>Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,n])),three=n=>({t1:n,t2:n,t3:n});
function fixture(plan='both'){
 const s=emptyState();s.people=demoState().people;const [e,,h]=s.people.map(p=>p.id),P=id=>s.people.find(p=>p.id===id),act=(who,name,b)=>mutate(s,P(who),name,b);enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);
 act(h,'setAssessPlan',{personIds:[e],plan});act(h,'openCycle',{month:'2026-12'});const f={s,e,h,P,act,get a(){return s.assessments.find(a=>a.employeeId===e);},send:b=>act(h,'submitHrbpReview',{id:f.a.id,source:hrbpReviewSource(s,f.a),...b})};
 confirmSetup(s,f.a.id);act(e,'submitMonthlyForm',{id:f.a.id,kind:'employee',source:monthlyFormSource(s,f.a,'employee'),form:{tasks:[],qualitySelfValues:vals(8),cases:Object.fromEntries(Object.keys(vals(8)).map(k=>[k,'']))}});return f;
}
test('季度考核：HRBP一次提交任务得分、价值观、人才建设和红线减分；没评完人才建设仍在待办',()=>{
 const f=fixture(),pending=()=>workbench(view(f.s,f.P(f.h),false),f.P(f.h),f.s.cycles[0].id).hrbpPending?.find(r=>r.a.employeeId===f.e);
 f.send({okr:{score:90},quality:{values:vals(8),comment:'稳定'}});assert.equal(pending().quality.label,'待评人才建设');
 const before=JSON.stringify(f.s);assert.throws(()=>f.send({talent:{values:three(8),comment:''},adjust:{items:[],decisions:[]}}),/评分说明/);assert.equal(JSON.stringify(f.s),before);
 const stale=hrbpReviewSource(f.s,f.a);f.send({talent:{values:three(8),comment:'带教清晰'},adjust:{items:[{kind:'minus',reason:'瞒报质量问题',ruleId:'red-line'}],decisions:[]}});
 assert.equal(f.a.talentEvaluations.hrbp.values.t3,8);assert.equal(f.a.scoreAdjust.items[0].zero,true);assert.match(f.a.scoreAdjust.items[0].rule,/季度考核红线项/);assert.throws(()=>f.act(f.h,'submitHrbpReview',{id:f.a.id,source:stale,talent:{values:three(9),comment:'x'}}),/已更新/);
 assert(!/带教清晰|瞒报质量问题/.test(JSON.stringify(view(f.s,f.P(f.e),false))));
});
test('HRBP草稿保留没评完的人才建设；月度考核不能评人才建设',()=>{
 let f=fixture();f.act(f.h,'saveMonthlyFormDraft',{id:f.a.id,kind:'hrbp',source:monthlyFormSource(f.s,f.a,'hrbp'),form:{tasks:[],values:{},comment:'',review:{source:hrbpReviewSource(f.s,f.a),okr:{score:'',comment:''},adjust:[],decisions:[],talent:{values:{t2:7},comment:'待补'}}}});
 const d=view(f.s,f.P(f.h),false).assessments.find(a=>a.id===f.a.id).monthlyFormDrafts.hrbp.form.review.talent;assert.equal(d.values.t2,7);assert.equal(d.comment,'待补');assert.equal(f.a.talentEvaluations,undefined);
 f=fixture('monthly');assert.throws(()=>f.send({talent:{values:three(8),comment:'x'}}),/不是季度考核/);
});
