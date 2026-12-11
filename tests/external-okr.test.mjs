import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {emptyState,demoState,mutate,view,api,readStore,writeStore} from '../lib/performance.mjs';
import {adapters} from '../local/adapter.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource,monthlyFormValues,monthlyFormEditSource} from '../lib/monthly-form.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {cycleProgress} from '../lib/cycle-progress.mjs';
import {okrEntryProblem,okrImportForms} from '../lib/hrbp-okr-import.mjs';
import {scorerReturnTargets} from '../lib/reassessment.mjs';
import {applyExternalOkrSnapshot,confirmExternalOkr,reopenExternalOkr,effectiveOkr} from '../lib/external-okr.mjs';

const at='2026-12-10T01:00:00.000Z';
const later='2026-12-11T01:00:00.000Z';
const config={sourceId:'customer-service-okr',sourceName:'客服组月度OKR',sourceUrl:'https://example.test/base/source',departmentId:'department-csr',departmentPath:'品牌事业部 > 客服组',enabled:true};
const values=(items,n)=>Object.fromEntries(items.map(i=>[i.key,n]));
function fixture(){
 const s=emptyState();s.people=demoState().people;
 const [e,m,h]=s.people;
 Object.assign(e,{dept:'客服组',departmentId:config.departmentId,departmentPath:config.departmentPath,departmentPathIds:['department-brand',config.departmentId],feishuOpenId:'ou-csr-employee'});
 enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);
 mutate(s,h,'openCycle',{month:'2026-11'});
 const id=s.assessments.find(a=>a.employeeId===e.id).id,c=s.cycles[0];
 const a=s.assessments.find(a=>a.id===id);
 Object.assign(a,{department:e.dept,departmentId:e.departmentId,departmentPath:e.departmentPath,departmentPathIds:[...e.departmentPathIds]});
 mutate(s,h,'saveFormRule',{name:'客服组自动OKR测试规则',approvalReference:'沿用已批准原表规则',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 const r=s.rules.at(-1);
 mutate(s,h,'bindRule',{cycleId:c.id,ruleId:r.id});mutate(s,h,'confirmCalendar',{cycleId:c.id});
 return {s,e,m,h,c,r,get a(){return s.assessments.find(a=>a.id===id);}};
}
function entry(f,score=90,extra={}){return {openId:f.e.feishuOpenId,name:f.e.name,month:'2026-11',score,recordIds:['record-1','record-2'],problems:[],ratedCount:2,recordCount:2,fingerprint:'fingerprint-'+score,...extra};}
function sync(f,entries=[entry(f)],stamp=at,sourceConfig=config){return applyExternalOkrSnapshot(f.s,{sourceId:config.sourceId,entries,fetchedAt:stamp},sourceConfig,stamp);}
function self(f){mutate(f.s,f.e,'submitMonthlyForm',{id:f.a.id,kind:'employee',source:monthlyFormSource(f.s,f.a,'employee'),form:{tasks:[],qualitySelfValues:values(FORM_TEMPLATE.quality,8),cases:values(FORM_TEMPLATE.quality,'')}});}
function otherScores(f,q=8,c=8){
 self(f);
 for(const [kind,u] of [['manager',f.m],['hrbp',f.h]])mutate(f.s,u,'submitMonthlyForm',{id:f.a.id,kind,source:monthlyFormSource(f.s,f.a,kind),form:{...monthlyFormValues(f.s,f.a,kind),values:values(FORM_TEMPLATE.quality,q),comment:'按当月实际表现评分'}});
 mutate(f.s,f.h,'assignMonthlyCollaboration',{assessmentIds:[f.a.id],reviewerIds:['xu','he']});
 for(const id of ['xu','he'])mutate(f.s,f.s.people.find(p=>p.id===id),'scoreMonthlyCollaboration',{id:f.a.id,values:values(FORM_TEMPLATE.collaboration,c),comment:'按月度协作事实评分',assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:f.a.monthlySubmission.id});
}
function confirm(f,actor=f.h,body={}){return confirmExternalOkr(f.s,actor,f.a,{id:f.a.id,fingerprint:f.a.externalOkr?.fingerprint,...body},later);}
function rejectedUnchanged(f,operation,status){const before=structuredClone(f.s);assert.throws(operation,error=>error.status===status);assert.deepEqual(f.s,before,'拒绝请求不能留下评分、历史或审计的部分修改');}

test('外部OKR只绑定同一飞书身份及明确月份，保留原手填值和其他月份、人员',()=>{
 const f=fixture();mutate(f.s,f.h,'saveHrbpOkr',{id:f.a.id,source:hrbpOkrSource(f.s,f.a),score:76,comment:'同步前HRBP已录入'});
 mutate(f.s,f.h,'openCycle',{month:'2026-12'});
 const manual=structuredClone(f.a.hrbpOkrEvaluation),others=structuredClone(f.s.assessments.filter(a=>a.id!==f.a.id));
 sync(f,[entry(f,90,{name:'飞书显示名已改变'})]);
 assert.equal(f.a.externalOkr.state,'pending');assert.equal(effectiveOkr(f.a).score,90);assert.equal(effectiveOkr(f.a).external,true);assert.equal(effectiveOkr(f.a).confirmed,false);
 assert.deepEqual(f.a.hrbpOkrEvaluation,manual);assert.deepEqual(f.s.assessments.filter(a=>a.id!==f.a.id),others);
 const unmatched=fixture();sync(unmatched,[entry(unmatched,88,{openId:'ou-other-app-same-name'})]);assert.equal(unmatched.a.externalOkr,undefined);
 for(const month of ['',null]){const x=fixture();rejectedUnchanged(x,()=>sync(x,[entry(x,88,{month})]),502);}
 const otherMonth=fixture();sync(otherMonth,[entry(otherMonth,88,{month:'2026-12'})]);assert.equal(otherMonth.a.externalOkr,undefined);
});

test('当前人员和冻结部门必须都属于精确客服组，其他部门同名员工不串单',()=>{
 for(const change of [f=>f.e.departmentId='department-other',f=>f.a.departmentId='department-other',f=>{f.e.departmentId=undefined;f.e.departmentPath='别的事业部 > 客服组';},f=>{f.a.departmentId=undefined;f.a.departmentPath='别的事业部 > 客服组';}]){
  const f=fixture();change(f);sync(f);assert.equal(f.a.externalOkr,undefined);
 }
 const f=fixture();delete f.e.departmentId;delete f.a.departmentId;sync(f,undefined,at,{...config,departmentId:undefined});assert.equal(effectiveOkr(f.a).score,90);
});

function legacyDepartment(f){
 delete f.a.departmentId;delete f.a.departmentPath;delete f.a.departmentPathIds;
 if(f.a.hrbpAssignmentSnapshot)delete f.a.hrbpAssignmentSnapshot.departmentPath;
 return f;
}
test('历史考核只有客服组名称时，可在当前人员严格匹配配置部门后安全绑定并确认',()=>{
 const variants=[()=>{},f=>{f.a.departmentId=null;f.a.departmentPath=null;},f=>delete f.a.hrbpAssignmentSnapshot,f=>{f.a.hrbpAssignmentSnapshot={departmentPath:'',departmentId:null};}];
 for(const change of variants){const f=legacyDepartment(fixture());change(f);sync(f,[entry(f,85.5)]);assert.equal(effectiveOkr(f.a).score,85.5);confirm(f);assert.equal(effectiveOkr(f.a).confirmed,true);}
});

test('历史名称兼容不扩大范围：冻结名称不同、当前部门不符、已有其他部门路径均不可回落匹配',()=>{
 const changes=[f=>f.a.department='采购组',f=>f.a.department='',f=>f.e.dept='客服二组',f=>{f.e.departmentId='other-csr-id';f.e.departmentPath='另一事业部 > 客服组';},f=>{delete f.e.departmentId;f.e.departmentPath='另一事业部 > 客服组';},f=>f.a.departmentPath='另一事业部 > 客服组',f=>f.a.departmentId='other-csr-id',f=>f.a.hrbpAssignmentSnapshot={departmentPath:'另一事业部 > 客服组'}];
 for(const change of changes){const f=legacyDepartment(fixture());change(f);const before=structuredClone(f.a);sync(f);assert.deepEqual(f.a,before);}
 const f=legacyDepartment(fixture());sync(f);f.a.department='采购组';rejectedUnchanged(f,()=>confirm(f),409);
});

test('停用、暂缓、移出名单、关闭OKR、旧范围、发布归档和试跑均不被自动同步改写',()=>{
 const changes=[f=>f.e.active=false,f=>f.e.assessmentPaused=true,f=>f.s.rosterExclusions=[{cycleId:f.c.id,personId:f.e.id}],f=>f.a.moduleParticipation={quality:true,collaboration:true,okr:false},f=>f.a.assessmentScope='ratings_only',f=>f.a.collaborationMode='task',f=>f.a.status='published',f=>f.a.status='archived',f=>f.s.pilotWorkspace={id:'pilot-csr'}];
 for(const change of changes){const f=fixture();change(f);const before=structuredClone(f.a);sync(f);assert.deepEqual(f.a,before);}
 const disabled=fixture();sync(disabled,undefined,at,{...config,enabled:false});assert.equal(disabled.a.externalOkr,undefined);
});

test('相同快照幂等；来源变化替换待确认分数并保留历史且不清除其他已完成评分',()=>{
 const f=fixture();otherScores(f);sync(f);const before=structuredClone(f.a),quality=structuredClone(f.a.qualityEvaluations),cross=structuredClone(f.a.monthlyCollaborationEvaluations);
 sync(f,undefined,later);assert.deepEqual(f.a,before,'无内容变化的日同步不应使本单版本失效');
 sync(f,[entry(f,85.5)],later);assert.equal(effectiveOkr(f.a).score,85.5);assert.equal(f.a.externalOkr.state,'pending');
 assert.deepEqual(f.a.qualityEvaluations,quality);assert.deepEqual(f.a.monthlyCollaborationEvaluations,cross);
 assert(JSON.stringify(f.a).includes('fingerprint-90'),'更新必须保留之前来源版本的可追溯记录');
});

test('来源视图切到下个月时，旧月未确认数据待核对、新月按明确月份建值，旧月已确认成绩保持锁定',()=>{
 for(const locked of [false,true]){
  const f=fixture();sync(f);if(locked)confirm(f);const previous=structuredClone(f.a.externalOkr);
  mutate(f.s,f.h,'openCycle',{month:'2026-12'});const nextCycle=f.s.cycles.find(c=>c.month==='2026-12'),next=f.s.assessments.find(a=>a.cycleId===nextCycle.id&&a.employeeId===f.e.id);
  sync(f,[entry(f,88,{month:'2026-12',fingerprint:'december-records'})],later);
  assert.equal(effectiveOkr(next).score,88);assert.equal(next.externalOkr.month,'2026-12');
  if(locked)assert.deepEqual(f.a.externalOkr,previous);
  else{assert.equal(effectiveOkr(f.a).score,null);assert.equal(f.a.externalOkr.state,'incomplete');assert(f.a.externalOkr.problems.some(x=>/月份|范围|未找到/.test(x)));}
 }
});

test('未齐、非法数值和缺失来源不能按0分或回退手填旧分；真实0分仍是可确认分数',()=>{
 for(const bad of [null,-1,101,NaN,Infinity,'80']){
  const f=fixture();mutate(f.s,f.h,'saveHrbpOkr',{id:f.a.id,source:hrbpOkrSource(f.s,f.a),score:88,comment:'原手填'});const manual=structuredClone(f.a.hrbpOkrEvaluation);
  sync(f,[entry(f,bad,{fingerprint:'bad-'+String(bad),problems:bad===null?['仍有事项未评分']:[]})]);
  assert.equal(effectiveOkr(f.a).score,null);assert.equal(effectiveOkr(f.a).confirmed,false);assert.deepEqual(f.a.hrbpOkrEvaluation,manual);
  rejectedUnchanged(f,()=>confirm(f),409);
 }
 const f=fixture();sync(f);sync(f,[],later);assert.equal(effectiveOkr(f.a).score,null);assert.equal(f.a.externalOkr.state,'incomplete');assert(JSON.stringify(f.a).includes('fingerprint-90'));
 const zero=fixture();sync(zero,[entry(zero,0)]);assert.equal(effectiveOkr(zero.a).score,0);confirm(zero);assert.equal(effectiveOkr(zero.a).confirmed,true);
});

test('管理员确认必须匹配最新来源指纹，员工、主管和非管理员HRBP都不能确认或解锁',()=>{
 const f=fixture();sync(f);const hrbp={id:'hrbp-only',name:'非管理员HRBP',active:true,roles:['hrbp'],dept:'人力资源部'};f.s.people.push(hrbp);f.a.hrbpId=hrbp.id;
 for(const actor of [f.e,f.m,hrbp,{...f.h,active:false}])rejectedUnchanged(f,()=>confirm(f,actor),403);
 rejectedUnchanged(f,()=>confirm(f,f.h,{fingerprint:'stale-page'}),409);
 confirm(f);assert.equal(f.a.externalOkr.state,'confirmed');assert.equal(effectiveOkr(f.a).confirmed,true);
 for(const actor of [f.e,f.m,hrbp])rejectedUnchanged(f,()=>reopenExternalOkr(f.s,actor,f.a,{fingerprint:f.a.externalOkr.fingerprint,reason:'检查后解锁'},later),403);
});

test('同步后部门、飞书身份、月份、账号状态或考核项目已变更，确认仍必须按当前记录拒绝',()=>{
 const changes=[f=>f.e.departmentId='another-department',f=>f.a.departmentId='another-department',f=>f.e.feishuOpenId='ou-rebound-account',f=>f.c.month='2026-12',f=>f.s.people.push({id:'duplicate-id',name:'重复身份',roles:[],active:true,feishuOpenId:f.e.feishuOpenId}),f=>f.e.active=false,f=>f.e.assessmentPaused=true,f=>f.s.rosterExclusions=[{cycleId:f.c.id,personId:f.e.id}],f=>f.a.moduleParticipation={quality:true,collaboration:true,okr:false},f=>f.a.status='published',f=>f.s.pilotWorkspace={id:'pilot-csr'}];
 for(const change of changes){const f=fixture();sync(f);change(f);rejectedUnchanged(f,()=>confirm(f),409);}
});

test('确认后每日变化及源行消失均不能覆盖；管理员注明原因后解锁才接受新来源',()=>{
 const f=fixture();sync(f);confirm(f);const locked=structuredClone(f.a.externalOkr);
 sync(f,[entry(f,65)],later);sync(f,[],later);assert.deepEqual(f.a.externalOkr,locked);assert.equal(effectiveOkr(f.a).score,90);
 rejectedUnchanged(f,()=>reopenExternalOkr(f.s,f.h,f.a,{fingerprint:f.a.externalOkr.fingerprint,reason:' '},later),400);
 reopenExternalOkr(f.s,f.h,f.a,{fingerprint:f.a.externalOkr.fingerprint,reason:'源表复核后重新读取'},later);assert.equal(effectiveOkr(f.a).confirmed,false);
 sync(f,[entry(f,65)],later);assert.equal(effectiveOkr(f.a).score,65);assert.equal(f.a.externalOkr.state,'pending');assert(JSON.stringify(f.a).includes('源表复核后重新读取'));
});

test('待确认分数参与原表预览但阻止发布，确认后90/80/80仍为工作87与总分84.9',()=>{
 const f=fixture();otherScores(f);sync(f);const p=formPreview(f.s,f.a,f.r);
 assert.equal(p.okr,9);assert.equal(p.work,87);assert.equal(p.quality,80);assert.equal(p.finalScore,84.9);assert.equal(p.grade,'合格');assert.equal(p.ready,false);assert(p.blockers.some(x=>/确认/.test(x)));
 assert.equal(cycleProgress(f.s,f.c.id).rows.find(row=>row.id===f.a.id).scoringReady,false);
 rejectedUnchanged(f,()=>mutate(f.s,f.h,'publish',{id:f.a.id}),409);
 mutate(f.s,f.h,'confirmExternalOkr',{id:f.a.id,fingerprint:f.a.externalOkr.fingerprint});assert.equal(formPreview(f.s,f.a,f.r).ready,true);
 mutate(f.s,f.h,'publish',{id:f.a.id});assert.equal(f.a.status,'published');assert.equal(f.a.finalScore,84.9);
 const published=structuredClone(f.a);sync(f,[entry(f,20)],later);assert.deepEqual(f.a,published);
});

test('其他评分未完成时管理员仍可读取独立OKR来源分数和确认版本，员工不可读取未发布分数',()=>{
 for(const score of [85.5,0]){
  const f=fixture();sync(f,[entry(f,score)]);
  const admin=view(f.s,f.h,false).assessments.find(a=>a.id===f.a.id),row=cycleProgress(f.s,f.c.id).rows.find(r=>r.id===f.a.id);
  assert.equal(row.score,null);assert.equal(row.scoringReady,false);
  assert.equal(admin.externalOkr.score,score);assert.equal(admin.externalOkr.state,'pending');assert(admin.externalOkr.fingerprint);
  assert.equal(row.metrics.hrbpOkr,score);assert.equal(admin.preview.hrbpOkr,score);
  assert.equal(view(f.s,f.e,false).assessments.find(a=>a.id===f.a.id).externalOkr,undefined);
  confirm(f);assert.equal(view(f.s,f.h,false).assessments.find(a=>a.id===f.a.id).externalOkr.state,'confirmed');
 }
});

test('外部确认分仍遵守原模块门槛，低素质不会被高OKR掩盖',()=>{
 for(const [quality,grade] of [[6.3,'不合格'],[7.2,'待改进']]){
  const f=fixture();otherScores(f,quality,10);sync(f,[entry(f,100)]);confirm(f);const p=formPreview(f.s,f.a,f.r);assert.equal(p.grade,grade);assert.equal(p.ready,true);
 }
});

test('单月关闭其他模块后外部分数仍要求确认，确认后只展示保留项且不合成总分',()=>{
 const f=fixture();mutate(f.s,f.h,'setAssessmentModules',{id:f.a.id,modules:{quality:false,collaboration:false,okr:true},expectedVersion:0,reason:'仅核对客服OKR'});sync(f,[entry(f,85.5)]);
 let p=formPreview(f.s,f.a,f.r);assert.equal(p.ready,false);assert.equal(p.moduleScores.okr,85.5);
 confirm(f);p=formPreview(f.s,f.a,f.r);assert.equal(p.ready,true);assert.deepEqual(p.moduleScores,{quality:null,collaboration:null,okr:85.5});assert.equal(p.finalScore,null);
});

test('未发布外部成绩、来源及历史不泄露给员工和跨部门评分人，管理员仍可核对',()=>{
 const f=fixture();otherScores(f);sync(f);mutate(f.s,f.h,'confirmExternalOkr',{id:f.a.id,fingerprint:f.a.externalOkr.fingerprint});
 for(const actor of [f.e,f.s.people.find(p=>p.id==='xu')]){
  const projected=view(f.s,actor,false),a=projected.assessments.find(a=>a.id===f.a.id);
  assert(a);assert.equal(a.externalOkr,undefined);assert.equal(a.externalOkrHistory,undefined);assert(!JSON.stringify(projected).includes('fingerprint-90'));assert(!JSON.stringify(projected).includes(config.sourceUrl));
 }
 assert.equal(view(f.s,f.h,false).assessments.find(a=>a.id===f.a.id).externalOkr.state,'confirmed');
});

test('HRBP退回重评保留外部历史但解除确认，重提后不能沿用上轮的管理员确认',()=>{
 const f=fixture();otherScores(f);sync(f);confirm(f);const confirmedVersion=f.a.externalOkr.fingerprint;
 mutate(f.s,f.h,'hrbpReturnAssessment',{id:f.a.id,submissionId:f.a.monthlySubmission.id,reason:'补充本月自评事实'});
 assert.equal(effectiveOkr(f.a).confirmed,false);assert.equal(f.a.externalOkr.state,'pending');assert(f.a.externalOkrHistory.some(e=>e.state==='confirmed'&&e.fingerprint===confirmedVersion));
 self(f);assert.equal(formPreview(f.s,f.a,f.r).ready,false);assert(formPreview(f.s,f.a,f.r).blockers.some(x=>/确认/.test(x)));
});

test('退回重评或清除评分后，管理员旧页面的确认版本失效，即使源表分数没有变化',()=>{
 for(const transition of ['return','clear']){
  const f=fixture();otherScores(f);sync(f);const old=f.a.externalOkr.fingerprint;confirm(f);
  if(transition==='return')mutate(f.s,f.h,'hrbpReturnAssessment',{id:f.a.id,submissionId:f.a.monthlySubmission.id,reason:'重新核实评分事实'});
  else mutate(f.s,f.h,'clearScores',{id:f.a.id,reason:'重新核实评分事实'});
  assert.notEqual(f.a.externalOkr.fingerprint,old,'流程重置必须使已经打开的确认页失效');
  sync(f,undefined,later);
  rejectedUnchanged(f,()=>confirm(f,f.h,{fingerprint:old}),409);
 }
});

test('源表修改后改回原分也不能复用历史确认页，幂等同步则保留当前确认版本',()=>{
 const f=fixture();sync(f);const old=f.a.externalOkr.fingerprint;sync(f,[entry(f,80)],later);sync(f,[entry(f,90)],later);
 assert.notEqual(f.a.externalOkr.fingerprint,old,'分数改回原值仍是新版本');
 rejectedUnchanged(f,()=>confirm(f,f.h,{fingerprint:old}),409);
 const current=f.a.externalOkr.fingerprint;sync(f,[entry(f,90)],later);assert.equal(f.a.externalOkr.fingerprint,current);confirm(f);
 assert.equal(effectiveOkr(f.a).confirmed,true);
});

test('未绑定外部源的旧HRBP录入路径和身份校验保持原样',()=>{
 const f=fixture();assert.equal(effectiveOkr(f.a).score,null);assert.equal(effectiveOkr(f.a).external,false);
 mutate(f.s,f.h,'saveHrbpOkr',{id:f.a.id,source:hrbpOkrSource(f.s,f.a),score:91,comment:'原有HRBP直接录入'});assert.equal(effectiveOkr(f.a).score,91);assert.equal(effectiveOkr(f.a).external,false);
 otherScores(f);assert.equal(formPreview(f.s,f.a,f.r).ready,true);
 f.a.hrbpOkrEvaluation.actorId=f.m.id;assert.equal(formPreview(f.s,f.a,f.r).okr,null);assert.equal(formPreview(f.s,f.a,f.r).ready,false);
});

test('已绑定外部源的待确认、未齐与已确认单均不进入导入模板，手填及整批导入不能覆盖',()=>{
 for(const state of ['pending','incomplete','confirmed']){
  const f=fixture();mutate(f.s,f.h,'saveHrbpOkr',{id:f.a.id,source:hrbpOkrSource(f.s,f.a),score:77,comment:'外部接入前的原记录'});
  sync(f,[entry(f,state==='incomplete'?null:90)]);if(state==='confirmed')confirm(f);
  assert.match(okrEntryProblem(f.h,f.a),/多维表格/);assert(!okrImportForms(f.s,f.h,f.c.id).some(a=>a.id===f.a.id));
  const other=f.s.assessments.find(a=>a.cycleId===f.c.id&&a.employeeId==='he');assert(okrImportForms(f.s,f.h,f.c.id).some(a=>a.id===other.id));
  rejectedUnchanged(f,()=>mutate(f.s,f.h,'saveHrbpOkr',{id:f.a.id,source:hrbpOkrSource(f.s,f.a),score:20}),409);
  rejectedUnchanged(f,()=>mutate(f.s,f.h,'importHrbpOkr',{cycleId:f.c.id,items:[{id:other.id,score:80},{id:f.a.id,score:20}]}),409);
  assert.equal(f.a.hrbpOkrEvaluation.score,77);assert.equal(other.hrbpOkrEvaluation,undefined);
 }
});

test('只退回主管或某位协作评分人时保留外部确认；退回员工时保存外部快照并重新等待管理员确认',()=>{
 const f=fixture();otherScores(f);sync(f);confirm(f);const bound=structuredClone(f.a.externalOkr),sub=f.a.monthlySubmission.id;
 assert(!scorerReturnTargets(f.s,f.a).some(t=>/okr/i.test(t.target)));
 rejectedUnchanged(f,()=>mutate(f.s,f.h,'returnToScorer',{id:f.a.id,target:'okr',reason:'重新录入OKR',submissionId:sub}),409);
 for(const target of ['manager','collab:xu']){mutate(f.s,f.h,'returnToScorer',{id:f.a.id,target,reason:'复核该评分人的依据',submissionId:sub});assert.deepEqual(f.a.externalOkr,bound);}
 mutate(f.s,f.h,'returnToScorer',{id:f.a.id,target:'employee',reason:'补充自评依据后全部重评',submissionId:sub});
 assert.equal(effectiveOkr(f.a).confirmed,false);assert.equal(f.a.externalOkr.state,'pending');assert.deepEqual(f.a.reassessmentHistory.at(-1).externalOkr,bound);
 assert.match(okrEntryProblem(f.h,f.a),/多维表格/);assert.equal(formPreview(f.s,f.a,f.r).ready,false);
});

test('负责HRBP可按最新发布权限发布已确认外部分数，仅限本单；外部未确认仍阻断发布',()=>{
 const f=fixture();otherScores(f);sync(f);const admin={id:'separate-admin',name:'管理员',roles:['admin'],active:true},otherHrbp={id:'unrelated-hrbp',name:'其他HRBP',roles:['hrbp'],active:true};
 f.s.people.push(admin,otherHrbp);f.h.roles=['hrbp'];
 rejectedUnchanged(f,()=>mutate(f.s,f.h,'publish',{id:f.a.id}),409);
 rejectedUnchanged(f,()=>mutate(f.s,otherHrbp,'publish',{id:f.a.id}),403);
 confirm(f,admin);mutate(f.s,f.h,'publish',{id:f.a.id});assert.equal(f.a.status,'published');assert.equal(f.a.publishedBy,f.h.id);assert.equal(f.a.finalScore,84.9);
});

test('定时同步更新工作区后，员工旧页面仍可按本人表单版本提交，且不丢失外部OKR',async()=>{
 const f=fixture(),env=await adapters(resolve('work/external-okr-concurrency-'+crypto.randomUUID()));env.APP_MESSAGING={async prepareSubmission(){},kick(){}};
 try{
  const initial=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',initial.revision,f.s);
  const opened=await readStore(env.DB,'company',false),a=opened.state.assessments.find(a=>a.id===f.a.id);
  const body={id:a.id,kind:'employee',source:monthlyFormSource(opened.state,a,'employee'),editSource:monthlyFormEditSource(opened.state,a,'employee'),form:{tasks:[],qualitySelfValues:values(FORM_TEMPLATE.quality,8),cases:values(FORM_TEMPLATE.quality,'')},revision:opened.revision};
  const snapshot={sourceId:config.sourceId,entries:[entry(f,85.5)],fetchedAt:at};
  applyExternalOkrSnapshot(opened.state,snapshot,config,at);await writeStore(env.DB,'company',opened.revision,opened.state);
  const response=await api(new Request('https://local.test/api/submitMonthlyForm',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),env,{key:'company',userId:f.e.id,demo:false});
  assert.equal(response.status,200,JSON.stringify(await response.json()));
  const saved=(await readStore(env.DB,'company',false)).state,updated=saved.assessments.find(a=>a.id===f.a.id);
  assert.equal(updated.monthlySubmission.status,'submitted');assert.equal(updated.qualitySelfEvaluation.values.q1,8);assert.equal(effectiveOkr(updated).score,85.5);assert.equal(updated.externalOkr.state,'pending');
 }finally{env.sql.close();}
});
