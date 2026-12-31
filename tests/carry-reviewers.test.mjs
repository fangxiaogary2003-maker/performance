import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,demoState,mutate,view} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {collaborationContext} from '../lib/module-policy.mjs';
import {monthlyCollaborationSource} from '../lib/monthly-collaboration.mjs';
// e 员工，h HRBP，其余为外部门的评分人。
function fixture(){
 const s=emptyState();s.people=structuredClone(demoState().people);const [e,m,h]=s.people.map(p=>p.id),P=id=>s.people.find(p=>p.id===id),act=(who,name,b)=>mutate(s,P(who),name,b);
 for(const [i,id] of ['r1','r2','r3'].entries())s.people.push({...structuredClone(P(e)),id,name:'评分人'+(i+1),dept:'外部门'+i,departmentPath:'外部门'+i,roles:['employee'],managerId:m,hrbpId:h});
 enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);
 const f={s,e,m,h,P,act,open:month=>act(h,'openCycle',{month}),form:month=>s.assessments.find(a=>a.employeeId===e&&s.cycles.find(c=>c.id===a.cycleId).month===month),
  confirm(a){act(h,'setDirectScore',{ids:[a.id]});act(h,'confirmForms',{items:[{id:a.id,key:view(s,P(h),false).roster.find(r=>r.assessmentId===a.id).setup.key}]});},
  assign:(a,ids,reason)=>act(h,'assignMonthlyCollaboration',{assessmentIds:[a.id],reviewerIds:ids,reason})};
 return f;
}
test('新一期自动带入上次考核的两位评分人，可以直接修改，改后不再标记沿用',()=>{
 const f=fixture();f.open('2026-12');const a=f.form('2026-12');assert.deepEqual(a.collaborationReviewerIds,[]);f.assign(a,['r1','r2']);
 f.open('2027-01');const b=f.form('2027-01');assert.deepEqual(b.collaborationReviewerIds,['r1','r2']);assert.equal(b.collaborationCarriedFrom,'2026-12');assert.equal(f.s.notificationEvents?.some(e=>e.assessmentId===b.id)||false,false);
 f.assign(b,['r1','r3']);assert.deepEqual(b.collaborationReviewerIds,['r1','r3']);assert.equal(b.collaborationCarriedFrom,undefined);
 assert.throws(()=>f.assign(b,['r2','r3']),/./,'HRBP指定过的，再改要写原因');f.assign(b,['r2','r3'],'调整协作对象');assert.deepEqual(b.collaborationReviewerIds,['r2','r3']);
 assert.deepEqual(a.collaborationReviewerIds,['r1','r2']);
});
test('上次的评分人停用或调到同部门时不自动带入，只提示还能用的一位',()=>{
 const f=fixture();f.open('2026-12');f.assign(f.form('2026-12'),['r1','r2']);f.P('r2').active=false;f.open('2027-01');const b=f.form('2027-01');
 assert.deepEqual(b.collaborationReviewerIds,[]);assert.deepEqual(view(f.s,f.P(f.h),false).lastReviewers[b.id],{ids:['r1'],month:'2026-12',dropped:1});
 assert.throws(()=>f.act(f.h,'carryMonthlyReviewers',{assessmentIds:[b.id]}),/没有可以带入/);
});
test('已开启的月份一键带入；已有评分人的不动；考评表已确认的马上通知',()=>{
 const f=fixture();f.open('2026-12');f.open('2027-01');f.assign(f.form('2026-12'),['r1','r2']);f.confirm(f.form('2027-01'));const a=f.form('2026-12'),b=f.form('2027-01');
 assert.throws(()=>f.act(f.m,'carryMonthlyReviewers',{assessmentIds:[b.id]}),/仅负责HRBP/);
 f.act(f.h,'carryMonthlyReviewers',{assessmentIds:[b.id]});assert.deepEqual(b.collaborationReviewerIds,['r1','r2']);assert.equal(b.collaborationAssignedBy,f.h);
 assert.deepEqual(f.s.notificationEvents.filter(e=>e.assessmentId===b.id&&e.kind==='monthly_collaboration').map(e=>e.recipientId).sort(),['r1','r2']);
 assert.throws(()=>f.act(f.h,'carryMonthlyReviewers',{assessmentIds:[a.id,b.id]}),/没有可以带入/);assert.equal(b.collaborationAssignmentVersion,1);
});
test('带入后已有人评分的，更换要写原因，未更换的评分保留',()=>{
 const f=fixture();f.open('2026-12');f.assign(f.form('2026-12'),['r1','r2']);f.open('2027-01');f.confirm(f.form('2027-01'));const b=f.form('2027-01');
 f.act('r1','scoreMonthlyCollaboration',{id:b.id,values:Object.fromEntries(FORM_TEMPLATE.collaboration.map(i=>[i.key,8])),comment:'配合及时',assignmentVersion:b.collaborationAssignmentVersion,submissionId:collaborationContext(b),moduleVersion:b.moduleParticipationVersion||0,evaluationSource:monthlyCollaborationSource(b,'r1')});
 assert.throws(()=>f.assign(b,['r1','r3']));f.assign(b,['r1','r3'],'更换');assert.deepEqual(Object.keys(b.monthlyCollaborationEvaluations),['r1']);
});
test('员工本人和直属上级拿不到上次评分人',()=>{
 const f=fixture();f.open('2026-12');f.open('2027-01');f.assign(f.form('2026-12'),['r1','r2']);const id=f.form('2027-01').id;
 for(const who of [f.e,f.m])assert.deepEqual(view(f.s,f.P(who),false).lastReviewers,{});assert.equal(view(f.s,f.P(f.h),false).lastReviewers[id].ids.length,2);
 f.open('2027-02');const mine=JSON.stringify(view(f.s,f.P(f.e),false));for(const r of ['r1','r2'])assert.equal(mine.includes('"'+r+'"'),false);
});
test('产线员工和不配置跨部门的员工不带入',()=>{
 const f=fixture();f.open('2026-12');f.assign(f.form('2026-12'),['r1','r2']);f.P(f.e).noCross=true;f.open('2027-01');assert.deepEqual(f.form('2027-01').collaborationReviewerIds,[]);
});
