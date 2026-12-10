import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {emptyState,demoState,mutate,view,api,readStore,writeStore} from '../lib/performance.mjs';
import {adapters} from '../local/adapter.mjs';
import {enableHrbpOkr,enableRatingsOnly} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource,monthlyFormValues,monthlyFormRoles} from '../lib/monthly-form.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {collaborationContext,collaborationReady} from '../lib/module-policy.mjs';
import {currentMonthlyEvaluation,monthlyAssessmentsToRate} from '../lib/monthly-collaboration.mjs';
import {eventCurrent} from '../lib/app-events.mjs';

const values=(items,value)=>Object.fromEntries(items.map(item=>[item.key,value]));
const all={quality:true,collaboration:true,okr:true};
function fixture(scope='hrbp_okr'){
 const s=emptyState();s.people=demoState().people;
 const [e,m,h]=s.people;
 enableQualitySelfReview(s,monthlyFormSource);
 (scope==='ratings_only'?enableRatingsOnly:enableHrbpOkr)(s,monthlyFormSource);
 mutate(s,h,'openCycle',{month:'2026-11'});
 const id=s.assessments.find(a=>a.employeeId===e.id).id,c=s.cycles[0];
 mutate(s,h,'saveFormRule',{name:'单月项目开关测试规则',approvalReference:'已批准原表规则',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 const r=s.rules.at(-1);
 mutate(s,h,'bindRule',{cycleId:c.id,ruleId:r.id});
 mutate(s,h,'confirmCalendar',{cycleId:c.id});
 return {s,e,m,h,c,r,get a(){return s.assessments.find(a=>a.id===id);}};
}
function setModules(f,modules,extra={}){
 mutate(f.s,f.h,'setAssessmentModules',{id:f.a.id,modules,expectedVersion:f.a.moduleParticipationVersion||0,reason:'管理员确认当月适用项目',...extra});
}
function self(f){
 mutate(f.s,f.e,'submitMonthlyForm',{id:f.a.id,kind:'employee',source:monthlyFormSource(f.s,f.a,'employee'),form:{tasks:[],qualitySelfValues:values(FORM_TEMPLATE.quality,8),cases:values(FORM_TEMPLATE.quality,'')}});
}
function quality(f,score=8){
 for(const [kind,actor] of [['manager',f.m],['hrbp',f.h]])mutate(f.s,actor,'submitMonthlyForm',{id:f.a.id,kind,source:monthlyFormSource(f.s,f.a,kind),form:{...monthlyFormValues(f.s,f.a,kind),values:values(FORM_TEMPLATE.quality,score),comment:'按当月实际表现评分'}});
}
function okr(f,score=90){mutate(f.s,f.h,'saveHrbpOkr',{id:f.a.id,source:hrbpOkrSource(f.s,f.a),score,comment:'HRBP核对OKR结果'});}
function assign(f){mutate(f.s,f.h,'assignMonthlyCollaboration',{assessmentIds:[f.a.id],reviewerIds:['xu','he']});}
function collaboration(f,score=8){
 assign(f);
 for(const personId of ['xu','he'])mutate(f.s,f.s.people.find(p=>p.id===personId),'scoreMonthlyCollaboration',{id:f.a.id,values:values(FORM_TEMPLATE.collaboration,score),comment:'按实际协作情况评分',assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:collaborationContext(f.a),moduleVersion:f.a.moduleParticipationVersion||0});
}
function complete(f){self(f);quality(f);okr(f);collaboration(f);}
const preview=f=>formPreview(f.s,f.a,f.r);
function unchangedOnReject(f,actor,body,pattern){
 const before=structuredClone(f.s);
 assert.throws(()=>mutate(f.s,actor,'setAssessmentModules',{id:f.a.id,modules:{...all,quality:false},expectedVersion:f.a.moduleParticipationVersion||0,reason:'当月免考',...body}),pattern);
 assert.deepEqual(f.s,before,'拒绝的请求不得留下项目配置、历史、通知或审计的部分修改');
}

test('只有系统管理员可调整项目，负责HRBP、直属主管和员工请求均原子拒绝',()=>{
 const f=fixture(),hrbp={id:'only-hrbp',name:'负责HRBP',dept:'人力资源部',roles:['hrbp'],active:true};
 f.s.people.push(hrbp);f.a.hrbpId=hrbp.id;
 for(const actor of [hrbp,f.m,f.e])unchangedOnReject(f,actor,{},/仅管理员/);
 setModules(f,{...all,quality:false});
 assert.equal(f.a.moduleParticipation.quality,false);
 assert.equal(f.a.moduleParticipationHistory[0].actorId,f.h.id);
});

test('修改只作用于选中员工及月份，不修改人员账号、组织角色或全局默认设置',()=>{
 const f=fixture();f.e.feishuOpenId='ou-preserved';f.e.roles=['manager'];
 mutate(f.s,f.h,'openCycle',{month:'2026-12'});
 const people=structuredClone(f.s.people),otherAssessments=structuredClone(f.s.assessments.filter(a=>a.id!==f.a.id)),scope=f.s.assessmentScope;
 setModules(f,{quality:false,collaboration:true,okr:false});
 assert.deepEqual(f.s.people,people);
 assert.deepEqual(f.s.assessments.filter(a=>a.id!==f.a.id),otherAssessments);
 assert.equal(f.s.assessmentScope,scope);
 assert.equal(f.a.status,'active');
 assert.equal(f.a.moduleParticipationVersion,1);
 assert.equal(f.a.moduleParticipationHistory[0].reason,'管理员确认当月适用项目');
});

test('空原因、错误类型、遗漏项目及未知项目均不产生部分修改',()=>{
 const invalid=[{reason:''},{reason:'   '},{reason:'过'.repeat(2001)},{modules:null},{modules:[]},{modules:{quality:false,collaboration:true}},{modules:{...all,quality:'false'}},{modules:{...all,quality:0}},{modules:{...all,extra:false}},{modules:{...all,constructor:false}},{modules:JSON.parse('{"quality":false,"collaboration":true,"okr":true,"__proto__":false}')}];
 for(const body of invalid){const f=fixture();unchangedOnReject(f,f.h,body,/调整原因|选择每个考评项目/);}
});

test('项目版本检查拒绝并发旧设置，保留最后成功设置及调整历史',()=>{
 const f=fixture();setModules(f,{...all,quality:false});
 unchangedOnReject(f,f.h,{modules:{...all,collaboration:false},expectedVersion:0},/考评项目已更新/);
 assert.equal(f.a.moduleParticipationVersion,1);
 assert.equal(f.a.moduleParticipationHistory.length,1);
});

test('已经发布及归档的结果项目不可更改',()=>{
 for(const status of ['published','archived']){
  const f=fixture();complete(f);mutate(f.s,f.h,'publish',{id:f.a.id});
  if(status==='archived')mutate(f.s,f.h,'archive',{id:f.a.id});
  unchangedOnReject(f,f.h,{},/已发布或归档/);
 }
});

test('旧任务模式和非当前评分范围不可套用单月开关',()=>{
 for(const change of [{collaborationMode:'task'},{assessmentScope:'full'}]){
  const f=fixture();Object.assign(f.a,change);unchangedOnReject(f,f.h,{},/当前月度独立评分模式/);
 }
});

test('关闭核心素质后不要求员工提交，HRBP正常分派协作并录入OKR即可完成',()=>{
 const f=fixture();setModules(f,{...all,quality:false});
 assert.equal(f.a.monthlySubmission,undefined);
 assert.equal(collaborationReady(f.a),true);
 assert(collaborationContext(f.a));
 assert.deepEqual(monthlyFormRoles(f.a,f.e),[]);
 assert.deepEqual(monthlyFormRoles(f.a,f.m),[]);
 collaboration(f);okr(f);
 const p=preview(f);
 assert.equal(p.scoringMode,'selected_modules');
 assert.deepEqual(p.disabledModules,['quality']);
 assert.deepEqual(p.moduleScores,{quality:null,collaboration:80,okr:90});
 assert.equal(p.finalScore,null);assert.equal(p.grade,null);assert.equal(p.ready,true);
 mutate(f.s,f.h,'publish',{id:f.a.id});
 assert.equal(f.a.status,'published');assert.equal(f.a.finalScore,null);
});

test('只关闭跨部门评分时仍要求员工及双方核心素质评分和HRBP的OKR',()=>{
 const f=fixture();setModules(f,{...all,collaboration:false});
 assert.equal(preview(f).ready,false);self(f);quality(f);
 assert.equal(preview(f).ready,false);assert(preview(f).blockers.some(x=>x.includes('OKR')));
 okr(f);
 assert.equal(preview(f).ready,true);
 assert.deepEqual(preview(f).moduleScores,{quality:80,collaboration:null,okr:90});
 assert.deepEqual(preview(f).disabledModules,['collaboration']);
 assert.equal(preview(f).finalScore,null);
});

test('只关闭OKR时按原方式提交自评及两类评分，保留质量和协作的百分制分数',()=>{
 const f=fixture();setModules(f,{...all,okr:false});
 self(f);quality(f);assert.equal(preview(f).ready,false);
 collaboration(f);
 const p=preview(f);assert.equal(p.ready,true);
 assert.deepEqual(p.moduleScores,{quality:80,collaboration:80,okr:null});
 assert.deepEqual(p.disabledModules,['okr']);assert.equal(p.finalScore,null);assert.equal(p.grade,null);
});

test('仅保留OKR时无需员工、主管或协作环节，缺分不会按零分完成，录入零分有效',()=>{
 const f=fixture();setModules(f,{quality:false,collaboration:false,okr:true});
 assert.equal(preview(f).ready,false);
 assert.deepEqual(preview(f).moduleScores,{quality:null,collaboration:null,okr:null});
 assert.equal(preview(f).blockers.length,1);
 okr(f,0);
 assert.equal(preview(f).ready,true);
 assert.deepEqual(preview(f).moduleScores,{quality:null,collaboration:null,okr:0});
 assert.equal(preview(f).finalScore,null);assert.equal(preview(f).grade,null);
});

test('全部关闭可由管理员发布归档免考，结果为空而不是零分，仍需已确认规则',()=>{
 const f=fixture();setModules(f,{quality:false,collaboration:false,okr:false});
 const p=preview(f);assert.equal(p.ready,true);assert.equal(p.finalScore,null);assert.equal(p.grade,null);
 assert.deepEqual(p.moduleScores,{quality:null,collaboration:null,okr:null});
 assert.deepEqual(p.disabledModules,['quality','collaboration','okr']);assert.match(p.gradeReason,/免考/);
 assert.equal(formPreview(f.s,f.a,null).ready,false);
 assert.throws(()=>mutate(f.s,{id:'outsider',name:'无关人员',roles:[]},'publish',{id:f.a.id}),/直属上级或HRBP/);
 mutate(f.s,f.h,'publish',{id:f.a.id});mutate(f.s,f.h,'archive',{id:f.a.id});
 const ar=f.s.archives.find(a=>a.employeeId===f.e.id);
 assert.equal(ar.score,null);assert.deepEqual(ar.moduleScores,p.moduleScores);
 assert.deepEqual(ar.disabledModules,p.disabledModules);
 assert.equal(ar.snapshot.assessment.calculationSnapshot.finalScore,null);
 assert.equal(ar.snapshot.assessment.monthlySubmission,undefined);
});

test('关闭项目保留所有已填内容、旧评分和私有草稿，读取时仍隔离他人评分与草稿',()=>{
 const f=fixture();complete(f);
 f.a.monthlyFormDrafts={hrbp:{actorId:f.h.id,kind:'hrbp',source:monthlyFormSource(f.s,f.a,'hrbp'),form:{values:values(FORM_TEMPLATE.quality,8.5),comment:'未提交的HRBP草稿'}}};
 f.a.pausedWorkDrafts={employee:{form:{tasks:[{title:'历史工作内容'}]}}};
 const saved=structuredClone({self:f.a.qualitySelfEvaluation,cases:f.a.qualityCases,quality:f.a.qualityEvaluations,cross:f.a.monthlyCollaborationEvaluations,okr:f.a.hrbpOkrEvaluation,paused:f.a.pausedWorkDrafts,draft:f.a.monthlyFormDrafts.hrbp.form});
 setModules(f,{quality:false,collaboration:false,okr:false});
 assert.deepEqual(f.a.qualitySelfEvaluation,saved.self);assert.deepEqual(f.a.qualityCases,saved.cases);
 assert.deepEqual(f.a.qualityEvaluations,saved.quality);assert.deepEqual(f.a.monthlyCollaborationEvaluations,saved.cross);
 assert.deepEqual(f.a.hrbpOkrEvaluation,saved.okr);assert.deepEqual(f.a.pausedWorkDrafts,saved.paused);
 assert.deepEqual(f.a.monthlyFormDrafts.hrbp.form,saved.draft);
 const employee=view(f.s,f.e,false).assessments.find(a=>a.id===f.a.id);
 assert.deepEqual(employee.monthlyFormDrafts,{});assert.deepEqual(employee.qualityEvaluations,{});
 assert.deepEqual(employee.monthlyCollaborationEvaluations,{});assert.equal(employee.hrbpOkrEvaluation,undefined);
 assert.equal(employee.pausedWorkDrafts,undefined);
});

test('服务端拒绝关闭项目的所有直接写入及统一表单绕过，保留原数据',()=>{
 const f=fixture();self(f);assign(f);setModules(f,{quality:false,collaboration:false,okr:false});
 const attempts=[
  [f.e,'saveQualitySelfEvaluation',{values:values(FORM_TEMPLATE.quality,8),cases:values(FORM_TEMPLATE.quality,'')}],
  [f.e,'saveQualityCases',{cases:values(FORM_TEMPLATE.quality,'绕过')}],
  [f.e,'submitAssessment',{}],
  [f.e,'saveMonthlyFormDraft',{kind:'employee',source:monthlyFormSource(f.s,f.a,'employee'),form:{tasks:[],qualitySelfValues:values(FORM_TEMPLATE.quality,8),cases:{}}}],
  [f.m,'submitMonthlyForm',{kind:'manager',source:monthlyFormSource(f.s,f.a,'manager'),form:{tasks:[],values:values(FORM_TEMPLATE.quality,8),comment:'绕过'}}],
  [f.m,'scoreQuality',{kind:'manager',values:values(FORM_TEMPLATE.quality,8),comment:'绕过'}],
  [f.h,'saveHrbpOkr',{source:hrbpOkrSource(f.s,f.a),score:90}],
  [f.h,'assignMonthlyCollaboration',{assessmentIds:[f.a.id],reviewerIds:['xu','he']}],
  [f.s.people.find(p=>p.id==='xu'),'scoreMonthlyCollaboration',{values:values(FORM_TEMPLATE.collaboration,8),comment:'绕过',assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:collaborationContext(f.a)}]
 ];
 for(const [actor,action,body] of attempts){
  const before=structuredClone(f.s);
  assert.throws(()=>mutate(f.s,actor,action,{id:f.a.id,...body}),/已关闭/);
  assert.deepEqual(f.s,before,action+' 被拒绝后不得改变数据');
 }
});

test('项目调整使已打开的员工、主管、HRBP和OKR表单失效，草稿内容仍保留',()=>{
 const f=fixture(),employeeSource=monthlyFormSource(f.s,f.a,'employee');
 setModules(f,{...all,okr:false});
 assert.throws(()=>mutate(f.s,f.e,'submitMonthlyForm',{id:f.a.id,kind:'employee',source:employeeSource,form:{tasks:[],qualitySelfValues:values(FORM_TEMPLATE.quality,8),cases:{}}}),/内容已更新/);
 self(f);
 const managerSource=monthlyFormSource(f.s,f.a,'manager'),hrbpSource=monthlyFormSource(f.s,f.a,'hrbp'),oldOkr=hrbpOkrSource(f.s,f.a);
 setModules(f,all);
 for(const [kind,actor,source] of [['manager',f.m,managerSource],['hrbp',f.h,hrbpSource]])assert.throws(()=>mutate(f.s,actor,'submitMonthlyForm',{id:f.a.id,kind,source,form:{tasks:[],values:values(FORM_TEMPLATE.quality,8),comment:'旧页面评分'}}),/内容已更新/);
 assert.throws(()=>mutate(f.s,f.h,'saveHrbpOkr',{id:f.a.id,source:oldOkr,score:90}),/记录或评分对象已更新/);
});

test('重新开启全部项目复用仍有效的历史评分并恢复原算法，调整历史完整保留',()=>{
 const f=fixture();complete(f);const before=preview(f),qualityScores=structuredClone(f.a.qualityEvaluations),crossScores=structuredClone(f.a.monthlyCollaborationEvaluations);
 setModules(f,{quality:false,collaboration:false,okr:false});assert.equal(preview(f).finalScore,null);
 setModules(f,all);
 assert.deepEqual(f.a.qualityEvaluations,qualityScores);assert.deepEqual(f.a.monthlyCollaborationEvaluations,crossScores);
 assert.equal(preview(f).ready,true);assert.equal(preview(f).finalScore,before.finalScore);assert.equal(preview(f).finalScore,84.9);
 assert.equal(preview(f).grade,'合格');assert.equal(f.a.moduleParticipationVersion,2);
 assert.equal(f.a.moduleParticipationHistory.length,2);
 assert.deepEqual(f.a.moduleParticipationHistory[1].previous,{quality:false,collaboration:false,okr:false});
});

test('先免核心素质完成协作，再重新开启并首次提交自评，不丢失已完成的协作评分',()=>{
 const f=fixture();setModules(f,{...all,quality:false});collaboration(f);okr(f);
 const context=collaborationContext(f.a),cross=structuredClone(f.a.monthlyCollaborationEvaluations);
 setModules(f,all);assert.equal(preview(f).ready,false);
 self(f);quality(f);
 assert.equal(collaborationContext(f.a),context);assert.deepEqual(f.a.monthlyCollaborationEvaluations,cross);
 assert.equal(preview(f).ready,true);assert.equal(preview(f).finalScore,84.9);
});

test('关闭协作消除旧评分队列和消息，重新开启保留原评分人且拒绝错误轮次和上下文',()=>{
 const f=fixture();self(f);assign(f);
 const reviewer=f.s.people.find(p=>p.id==='xu'),context=collaborationContext(f.a),assignment=f.a.collaborationAssignmentVersion;
 const originalEvent=f.s.notificationEvents.find(e=>e.kind==='monthly_collaboration'&&e.assessmentId===f.a.id&&e.recipientId===reviewer.id);
 assert(eventCurrent(f.s,originalEvent));
 setModules(f,{...all,collaboration:false});
 assert.equal(eventCurrent(f.s,originalEvent),false);assert.deepEqual(monthlyAssessmentsToRate(f.s,reviewer,f.c.id),[]);
 setModules(f,all);
 assert.deepEqual(f.a.collaborationReviewerIds,['xu','he']);assert.equal(f.a.collaborationAssignmentVersion,assignment);
 assert(monthlyAssessmentsToRate(f.s,reviewer,f.c.id).some(a=>a.id===f.a.id));
 for(const changed of [{assignmentVersion:assignment-1},{submissionId:'stale-submission'},{moduleVersion:0},{moduleVersion:undefined}])assert.throws(()=>mutate(f.s,reviewer,'scoreMonthlyCollaboration',{id:f.a.id,assignmentVersion:assignment,submissionId:context,moduleVersion:f.a.moduleParticipationVersion,values:values(FORM_TEMPLATE.collaboration,8),comment:'旧页面评分',...changed}),/评分轮次已变更|考评项目已更新/);
 assert.equal(currentMonthlyEvaluation(f.a,reviewer.id),null);
});

test('员工自己的项目免考不影响他为其他员工完成跨部门评分',()=>{
 const f=fixture();setModules(f,{quality:false,collaboration:false,okr:false});
 const otherId=f.s.assessments.find(a=>a.cycleId===f.c.id&&a.employeeId==='he').id;
 const other={...f,e:f.s.people.find(p=>p.id==='he'),get a(){return f.s.assessments.find(a=>a.id===otherId);}};
 self(other);
 mutate(f.s,f.h,'assignMonthlyCollaboration',{assessmentIds:[other.a.id],reviewerIds:['xu',f.e.id]});
 mutate(f.s,f.e,'scoreMonthlyCollaboration',{id:other.a.id,values:values(FORM_TEMPLATE.collaboration,8.3),comment:'自己的免考不影响评他人',assignmentVersion:other.a.collaborationAssignmentVersion,submissionId:collaborationContext(other.a)});
 assert.equal(currentMonthlyEvaluation(other.a,f.e.id).values[FORM_TEMPLATE.collaboration[0].key],8.3);
 assert.equal(f.s.people.find(p=>p.id===f.e.id).active,true);
 assert.deepEqual(f.a.moduleParticipation,{quality:false,collaboration:false,okr:false});
 assert.equal(other.a.moduleParticipation,undefined);
});

test('只评分模式只控制已有的核心素质与协作项目，不引入OKR或改变全局范围',()=>{
 const f=fixture('ratings_only');setModules(f,{quality:false,collaboration:true});
 collaboration(f);
 assert.equal(f.a.assessmentScope,'ratings_only');assert.equal(f.s.assessmentScope,'ratings_only');
 assert.deepEqual(f.a.moduleParticipation,{quality:false,collaboration:true});
 assert.equal(preview(f).ready,true);assert.deepEqual(preview(f).enabledModules,['collaboration']);
 assert.deepEqual(preview(f).moduleScores,{quality:null,collaboration:80,okr:null});
 assert.equal(preview(f).finalScore,null);
});

test('核心素质关闭后重复启动升级幂等，不改写项目、私有草稿或调整历史',()=>{
 const f=fixture();
 mutate(f.s,f.e,'saveMonthlyFormDraft',{id:f.a.id,kind:'employee',source:monthlyFormSource(f.s,f.a,'employee'),form:{tasks:[],qualitySelfValues:values(FORM_TEMPLATE.quality,8),cases:values(FORM_TEMPLATE.quality,'')}});
 setModules(f,{...all,quality:false});const before=structuredClone(f.s);
 assert.equal(enableQualitySelfReview(f.s,monthlyFormSource),false);
 assert.deepEqual(f.s,before);
 assert.equal(enableHrbpOkr(f.s,monthlyFormSource),false);
 assert.deepEqual(f.s,before);
});

test('已提交的旧版六项事例单保持兼容，关闭其他项目不会强迫重新自评分',()=>{
 for(const scope of ['hrbp_okr','ratings_only']){
  const f=fixture(scope);self(f);quality(f);collaboration(f);if(scope==='hrbp_okr')okr(f);
  delete f.a.qualitySelfReviewVersion;delete f.a.qualitySelfEvaluation;
  f.a.qualityCases=values(FORM_TEMPLATE.quality,'已按旧版要求填写的当月典型事例');
  assert.equal(preview(f).ready,true);
  const before=structuredClone(f.s);assert.equal(enableQualitySelfReview(f.s,monthlyFormSource),false);assert.deepEqual(f.s,before);
  setModules(f,scope==='hrbp_okr'?{...all,collaboration:false}:{quality:true,collaboration:false});
  assert.equal(preview(f).ready,true,'关闭协作不应新增旧单不适用的自评分要求');
  assert.equal(preview(f).moduleScores.quality,80);
  assert.equal(f.a.qualitySelfReviewVersion,undefined);assert.equal(f.a.qualitySelfEvaluation,undefined);
 }
});

test('保存未更改的全开配置不产生额外评分提醒，也不创建项目调整历史',()=>{
 const f=fixture();self(f);assign(f);
 const before=structuredClone(f.s.notificationEvents);
 setModules(f,all);
 assert.equal(f.a.moduleParticipationVersion,undefined);assert.equal(f.a.moduleParticipationHistory,undefined);
 assert.deepEqual(f.s.notificationEvents,before,'相同配置不应再次排队工作流通知');
 assert.equal(f.s.notificationEvents.filter(e=>e.kind==='manager_submission'&&e.assessmentId===f.a.id&&eventCurrent(f.s,e)).length,1);
});

test('关闭再开启未完成的评分项目只保留一份当前待发提醒，旧队列不会重新激活',()=>{
 const f=fixture();self(f);assign(f);
 const oldEvents=f.s.notificationEvents.filter(e=>e.assessmentId===f.a.id);
 assert(oldEvents.some(e=>e.kind==='manager_submission'&&eventCurrent(f.s,e)));
 assert(oldEvents.some(e=>e.kind==='hrbp_quality'&&eventCurrent(f.s,e)));
 setModules(f,{quality:false,collaboration:false,okr:false});
 assert(oldEvents.every(e=>!eventCurrent(f.s,e)));
 setModules(f,all);
 const current=f.s.notificationEvents.filter(e=>e.assessmentId===f.a.id&&eventCurrent(f.s,e));
 for(const [kind,recipientId] of [['manager_submission',f.m.id],['hrbp_quality',f.h.id],['monthly_collaboration','xu'],['monthly_collaboration','he'],['hrbp_okr',f.h.id]])assert.equal(current.filter(e=>e.kind===kind&&e.recipientId===recipientId).length,1,kind+' 每个职责只能有一份当前待发提醒');
 assert(oldEvents.every(e=>!eventCurrent(f.s,e)),'旧版本的未发送通知不能在重新开启后重新激活');
 quality(f);okr(f);collaboration(f);
 assert.equal(f.s.notificationEvents.filter(e=>e.assessmentId===f.a.id&&eventCurrent(f.s,e)).length,0);
});

test('撤回评分只清空启用项目，关闭项目的原评分及轮次保持完整',()=>{
 for(const disabled of ['quality','collaboration','okr','all']){
  const f=fixture();complete(f);
  const modules=disabled==='all'?{quality:false,collaboration:false,okr:false}:{...all,[disabled]:false};
  setModules(f,modules);
  const saved={quality:structuredClone(f.a.qualityEvaluations),cross:structuredClone(f.a.monthlyCollaborationEvaluations),okr:structuredClone(f.a.hrbpOkrEvaluation),qualityRound:f.a.qualityScoringRound,assignmentVersion:f.a.collaborationAssignmentVersion};
  mutate(f.s,f.h,'clearScores',{id:f.a.id,reason:'仅重评启用项目'});
  assert.deepEqual(f.a.moduleParticipation,modules);
  if(!modules.quality){assert.deepEqual(f.a.qualityEvaluations,saved.quality);assert.equal(f.a.qualityScoringRound,saved.qualityRound);}else assert.deepEqual(f.a.qualityEvaluations,{});
  if(!modules.collaboration){assert.deepEqual(f.a.monthlyCollaborationEvaluations,saved.cross);assert.equal(f.a.collaborationAssignmentVersion,saved.assignmentVersion);}else assert.deepEqual(f.a.monthlyCollaborationEvaluations,{});
  if(!modules.okr)assert.deepEqual(f.a.hrbpOkrEvaluation,saved.okr);else assert.equal(f.a.hrbpOkrEvaluation,undefined);
 }
});

test('HRBP退回员工补充及重新提交不清除关闭项目的历史分数，开启后只复用有效来源',()=>{
 const f=fixture();complete(f);setModules(f,{quality:true,collaboration:false,okr:false});
 const saved={cross:structuredClone(f.a.monthlyCollaborationEvaluations),okr:structuredClone(f.a.hrbpOkrEvaluation),assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:f.a.monthlySubmission.id};
 mutate(f.s,f.h,'hrbpReturnAssessment',{id:f.a.id,submissionId:saved.submissionId,reason:'补充本月核心素质说明'});
 assert.equal(f.a.monthlySubmission.status,'returned');assert.deepEqual(f.a.qualityEvaluations,{});
 assert.deepEqual(f.a.monthlyCollaborationEvaluations,saved.cross);assert.deepEqual(f.a.hrbpOkrEvaluation,saved.okr);assert.equal(f.a.collaborationAssignmentVersion,saved.assignmentVersion);
 assert.deepEqual(f.a.reassessmentHistory[0].monthlyCollaborationEvaluations,saved.cross);
 self(f);quality(f);
 assert.deepEqual(f.a.monthlyCollaborationEvaluations,saved.cross);assert.deepEqual(f.a.hrbpOkrEvaluation,saved.okr);assert.equal(preview(f).ready,true);
 setModules(f,all);
 assert.equal(preview(f).ready,false,'员工重新提交后原协作评分上下文已经过期，不能悄悄用于新的总分');
 assert.equal(currentMonthlyEvaluation(f.a,'xu'),null);
 assert.deepEqual(f.a.monthlyCollaborationEvaluations,saved.cross,'过期的关闭项目评分仍须保留');
 collaboration(f);assert.equal(preview(f).ready,true);
});

test('核心素质关闭时不能把考核退回员工，管理员也不能误走补充自评流程',()=>{
 const f=fixture();complete(f);setModules(f,{...all,quality:false});
 for(const action of ['hrbpReturnAssessment','returnAssessment']){
  const before=structuredClone(f.s);
  assert.throws(()=>mutate(f.s,f.h,action,{id:f.a.id,submissionId:f.a.monthlySubmission.id,reason:'不应退回关闭项目'}),/核心素质已关闭/);
  assert.deepEqual(f.s,before);
 }
});

test('退回补充后管理员关闭核心素质，HRBP可直接完成保留的OKR与协作流程',()=>{
 const f=fixture();complete(f);
 const submissionId=f.a.monthlySubmission.id;
 mutate(f.s,f.h,'hrbpReturnAssessment',{id:f.a.id,submissionId,reason:'先退回核对本月自评'});
 assert.equal(f.a.monthlySubmission.status,'returned');assert.equal(f.a.hrbpOkrEvaluation,undefined);
 assert.throws(()=>okr(f,92),/等待员工补充/);
 setModules(f,{...all,quality:false});
 assert.equal(collaborationReady(f.a),true);
 okr(f,92);collaboration(f);
 assert.equal(f.a.monthlySubmission.id,submissionId);assert.equal(f.a.monthlySubmission.status,'returned','关闭核心素质不伪造员工重新提交');
 assert.deepEqual(preview(f).moduleScores,{quality:null,collaboration:80,okr:92});
 assert.equal(preview(f).ready,true);
 mutate(f.s,f.h,'publish',{id:f.a.id});assert.equal(f.a.status,'published');
});

test('API按真实管理员身份和工作区CAS保存，旧版本与伪造管理员均不能覆盖配置',async()=>{
 const f=fixture(),env=await adapters(resolve('work/module-participation-'+crypto.randomUUID()));
 try{
  let row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,f.s);
  row=await readStore(env.DB,'company',false);
  const before=structuredClone(row.state),body={id:f.a.id,modules:{...all,quality:false},expectedVersion:0,reason:'仅此员工本月免核心素质'};
  const post=(actor,revision,extra={})=>api(new Request('https://test.local/api/setAssessmentModules',{method:'POST',headers:{'content-type':'application/json','x-demo-user':f.h.id},body:JSON.stringify({...body,revision,...extra})}),env,{key:'company',userId:actor,demo:false});
  assert.equal((await post(f.e.id,row.revision)).status,403);
  assert.deepEqual((await readStore(env.DB,'company',false)).state,before);
  assert.equal((await post(f.h.id,row.revision-1)).status,409);
  assert.deepEqual((await readStore(env.DB,'company',false)).state,before);
  const saved=await post(f.h.id,row.revision);assert.equal(saved.status,200,JSON.stringify(await saved.json()));
  const after=await readStore(env.DB,'company',false),changed=after.state.assessments.find(a=>a.id===f.a.id);
  assert.deepEqual(changed.moduleParticipation,{...all,quality:false});assert.equal(changed.moduleParticipationVersion,1);
  assert.deepEqual(after.state.people,before.people);
  assert.deepEqual(after.state.assessments.filter(a=>a.id!==f.a.id),before.assessments.filter(a=>a.id!==f.a.id));
  assert.equal((await post(f.h.id,row.revision,{modules:all,expectedVersion:1})).status,409);
  assert.equal((await post(f.h.id,after.revision,{modules:all,expectedVersion:0})).status,409);
  assert.deepEqual((await readStore(env.DB,'company',false)).state,after.state);
 }finally{env.sql.close();}
});
