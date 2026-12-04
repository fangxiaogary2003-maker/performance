import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,demoState,mutate} from '../lib/performance.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {enableHrbpOkr,enableRatingsOnly} from '../lib/assessment-scope.mjs';
import {QUALITY_SELF_REASON_POLICY,qualitySelfReasonKind,qualitySelfItemComplete,qualitySelfReviewComplete,enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource,monthlyFormValues} from '../lib/monthly-form.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {employeeTodo} from '../lib/employee-todos.mjs';
import {cycleProgress} from '../lib/cycle-progress.mjs';
import {hrbpQualityEvents} from '../lib/quality-review.mjs';
import {eventCurrent} from '../lib/app-events.mjs';
import {formSheets,formPdfLines} from '../lib/form-export.mjs';

const quality=FORM_TEMPLATE.quality;
const values=(items,value)=>Object.fromEntries(items.map(i=>[i.key,value]));
const middleValues=()=>Object.fromEntries(quality.map((i,n)=>[i.key,[7.5,8,8.8,8.9,7.5,8.9][n]]));
const blankReasons=()=>values(quality,'');

function fixture(scope='hrbp_okr',{selfReview=true}={}){
 const s=emptyState();s.people=demoState().people;
 const [employee,manager,hrbp]=s.people;
 if(selfReview)enableQualitySelfReview(s,monthlyFormSource);
 if(scope==='hrbp_okr')enableHrbpOkr(s,monthlyFormSource);
 if(scope==='ratings_only')enableRatingsOnly(s,monthlyFormSource);
 mutate(s,hrbp,'openCycle',{month:'2026-11'});
 const id=s.assessments.find(a=>a.employeeId===employee.id).id;s.assessments=s.assessments.filter(a=>a.id===id);
 mutate(s,hrbp,'saveFormRule',{name:'条件说明回归测试规则',approvalReference:'仅虚构数据测试',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 const cycle=s.cycles[0],rule=s.rules.at(-1);mutate(s,hrbp,'bindRule',{cycleId:cycle.id,ruleId:rule.id});mutate(s,hrbp,'confirmCalendar',{cycleId:cycle.id});
 return {s,scope,id,employee,manager,hrbp,cycle,rule,get a(){return s.assessments.find(a=>a.id===id);}};
}
function workRow(id='new-conditional-work'){
 return {id,title:'虚构工作事项',objective:'O1',description:'测试完整月度工作流程',standard:'按期完成虚构交付',due:'2026-11-30',weight:100,result:'已完成虚构交付并同步进度',remark:'',selfTimeliness:8,selfQuality:8};
}
function employeeForm(f,selfValues=middleValues(),cases=blankReasons()){
 const tasks=f.scope==='full'?[workRow(f.s.tasks.find(t=>t.assessmentId===f.id)?.id)]:[];
 return {tasks,qualitySelfValues:selfValues,cases};
}
const body=(f,kind,form)=>({id:f.id,kind,source:monthlyFormSource(f.s,f.a,kind),form});
const submit=(f,form=employeeForm(f))=>mutate(f.s,f.employee,'submitMonthlyForm',body(f,'employee',form));
const saveSelf=(f,selfValues=middleValues(),cases=blankReasons())=>mutate(f.s,f.employee,'saveQualitySelfEvaluation',{id:f.id,values:selfValues,cases});
function rate(f,kind){
 const form=monthlyFormValues(f.s,f.a,kind);form.values=values(quality,8);form.comment='独立评价，员工自评仅作参考';
 for(const row of form.tasks)Object.assign(row,{timeliness:8,quality:8,comment:'依原交付标准评分'});
 mutate(f.s,kind==='manager'?f.manager:f.hrbp,'submitMonthlyForm',body(f,kind,form));
}
function finishRatings(f){
 rate(f,'manager');rate(f,'hrbp');
 if(f.scope==='hrbp_okr')mutate(f.s,f.hrbp,'saveHrbpOkr',{id:f.id,source:hrbpOkrSource(f.s,f.a),score:90,comment:'HRBP独立录入'});
 mutate(f.s,f.hrbp,'assignMonthlyCollaboration',{assessmentIds:[f.id],reviewerIds:['xu','he']});
 for(const id of ['xu','he'])mutate(f.s,f.s.people.find(p=>p.id===id),'scoreMonthlyCollaboration',{id:f.id,values:values(FORM_TEMPLATE.collaboration,8),comment:'虚构协作评价',assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:f.a.monthlySubmission.id});
}

test('7.5本身选填而9分本身必填，不先四舍五入分数来决定说明要求',()=>{
 assert.equal(typeof QUALITY_SELF_REASON_POLICY,'string');
 for(const score of [7.5,7.5001,8,8.8,8.9,8.9999]){assert.equal(qualitySelfReasonKind(score),null);assert(qualitySelfItemComplete(score,''));assert(qualitySelfItemComplete(score,'  '));}
 for(const score of [0,7.4,7.49,7.4999]){assert.equal(qualitySelfReasonKind(score),'low');assert(!qualitySelfItemComplete(score,''));assert(qualitySelfItemComplete(score,'说明当月具体事项和低分原因'));}
 for(const score of [9,9.0001,9.01,9.1,10]){assert.equal(qualitySelfReasonKind(score),'high');assert(!qualitySelfItemComplete(score,''));assert(qualitySelfItemComplete(score,'列出超过标准的具体支撑事项'));}
});

test('非法或缺失自评分不能因原因选填而被当成已完成',()=>{
 for(const score of ['',null,undefined,'8',true,NaN,Infinity,-1,10.01])assert(!qualitySelfItemComplete(score,'已填写说明'));
 const f=fixture();for(const score of ['',null,undefined,'8',NaN,Infinity,-1,11]){const next=middleValues();next.q1=score;const before=JSON.stringify(f.s);assert.throws(()=>saveSelf(f,next,blankReasons()));assert.equal(JSON.stringify(f.s),before);}
});

test('选填说明仍校验文字类型与4000字限制，必填说明不接受空白',()=>{
 for(const reason of [null,undefined,9,{},[]])assert(!qualitySelfItemComplete(8,reason));
 assert(qualitySelfItemComplete(8,'文'.repeat(4000)));assert(!qualitySelfItemComplete(8,'文'.repeat(4001)));
 assert(qualitySelfItemComplete(9.1,'文'.repeat(4000)));assert(!qualitySelfItemComplete(9.1,'  '));assert(!qualitySelfItemComplete(7.4,'\n\t'));
 for(const reason of [9,{},[],'文'.repeat(4001)]){const f=fixture(),cases={...blankReasons(),q6:reason},before=JSON.stringify(f.s);assert.throws(()=>saveSelf(f,middleValues(),cases));assert.equal(JSON.stringify(f.s),before);}
});

test('中间分数可省略说明字段，保存时统一为六个空字符串且自评完整',()=>{
 const f=fixture();saveSelf(f,middleValues(),{});assert.deepEqual(f.a.qualityCases,blankReasons());assert.deepEqual(f.a.qualitySelfEvaluation.reasons,blankReasons());assert(qualitySelfReviewComplete(f.a));
});

test('完成状态仍检查自评归属、说明一致性与说明长度，不能篡改已有记录蒙混提交',()=>{
 const f=fixture();saveSelf(f);const valid=structuredClone(f.a);assert(qualitySelfReviewComplete(valid));
 for(const change of [a=>a.qualitySelfEvaluation.actorId='other',a=>a.qualityCases.q1='与已保存自评不一致',a=>a.qualitySelfEvaluation.values.q1='8',a=>a.qualitySelfEvaluation.values.q1=9,a=>{a.qualityCases.q1='文'.repeat(4001);a.qualitySelfEvaluation.reasons.q1=a.qualityCases.q1;},a=>delete a.qualityCases.q1]){const a=structuredClone(valid);change(a);assert(!qualitySelfReviewComplete(a));}
});

test('达到9分和低于7.5分每一项都独立必填，拒绝时不产生部分保存、历史或通知',()=>{
 for(const item of quality)for(const score of [9,9.1,7.4]){
  const f=fixture(),selfValues=middleValues();selfValues[item.key]=score;const before=JSON.stringify(f.s);
  assert.throws(()=>submit(f,employeeForm(f,selfValues,blankReasons())),e=>e.message.includes(item.name)&&(score>=9?e.message.includes('9分'):e.message.includes('低于7.5')));
  assert.equal(JSON.stringify(f.s),before);assert.equal(f.a.qualitySelfEvaluation,undefined);assert.equal(f.a.monthlySubmission,undefined);
 }
});

test('最后一项必填说明缺失也原子拒绝完整工作表，不遗留工作事项或队列消息',()=>{
 const f=fixture('full'),selfValues=middleValues();selfValues.q6=9;const before=JSON.stringify(f.s);assert.throws(()=>submit(f,employeeForm(f,selfValues,blankReasons())),/9分/);assert.equal(JSON.stringify(f.s),before);assert.equal(f.s.tasks.length,0);assert.equal((f.s.notificationEvents||[]).length,0);
});

test('未完成的高低分说明可保存草稿，但草稿不能触发评分或代替正式提交',()=>{
 const f=fixture(),selfValues={q1:9,q2:7.4},draft={tasks:[],qualitySelfValues:selfValues,cases:{}};mutate(f.s,f.employee,'saveMonthlyFormDraft',body(f,'employee',draft));
 assert.equal(f.a.monthlyFormDrafts.employee.form.qualitySelfValues.q1,9);assert.equal(f.a.monthlyFormDrafts.employee.form.cases.q1,'');assert.equal(f.a.qualitySelfEvaluation,undefined);assert.equal((f.s.notificationEvents||[]).length,0);
 const before=JSON.stringify(f.s);assert.throws(()=>submit(f,draft));assert.equal(JSON.stringify(f.s),before);assert.equal(hrbpQualityEvents(f.s).length,0);
});

test('仅高低分填写具体说明即可提交，处于选填区间的四项可继续留空',()=>{
 const f=fixture(),selfValues=middleValues(),cases=blankReasons();selfValues.q1=9;selfValues.q6=7.4;cases.q1='  主动解决跨团队风险，提前完成约定以外的交付。  ';cases.q6='  交接信息不完整导致返工，需要补齐检查清单。  ';submit(f,employeeForm(f,selfValues,cases));assert(qualitySelfReviewComplete(f.a));assert.equal(f.a.qualityCases.q1,cases.q1.trim());assert.equal(f.a.qualityCases.q6,cases.q6.trim());assert.equal(f.a.qualityCases.q2,'');assert.equal(f.a.monthlySubmission.status,'submitted');
});

test('主动填写的选填说明保留，分数跨越阈值时不自动删除员工已填内容',()=>{
 const f=fixture(),selfValues=middleValues(),cases={...blankReasons(),q1:'  自愿补充的具体协作事例  '};saveSelf(f,selfValues,cases);assert.equal(f.a.qualityCases.q1,'自愿补充的具体协作事例');
 const high={...selfValues,q1:9.1};saveSelf(f,high,{...f.a.qualityCases});assert.equal(f.a.qualityCases.q1,'自愿补充的具体协作事例');
 saveSelf(f,{...selfValues,q1:8.9},{...f.a.qualityCases});assert.equal(f.a.qualityCases.q1,'自愿补充的具体协作事例');assert.equal(f.a.qualitySelfEvaluationHistory.length,2);assert(qualitySelfReviewComplete(f.a));
});

test('已保存的中间分改成高分却未补事项时拒绝，原先自评分和说明保持不变',()=>{
 const f=fixture();saveSelf(f);const before=JSON.stringify(f.s);assert.throws(()=>saveSelf(f,{...middleValues(),q1:9},blankReasons()),/9分/);assert.equal(JSON.stringify(f.s),before);assert(qualitySelfReviewComplete(f.a));
});

test('完整月度模式的员工待办及进度不再把选填空白误报为缺事例',()=>{
 const f=fixture('full'),row=workRow();mutate(f.s,f.employee,'createTask',{assessmentId:f.id,...row});const task=f.s.tasks[0];mutate(f.s,f.employee,'saveTaskSelf',{id:task.id,result:row.result,remark:'',timeliness:8,quality:8});saveSelf(f);
 assert.equal(employeeTodo(f.a,f.s.tasks,f.employee).stage,'submit');const progress=cycleProgress(f.s,f.cycle.id).rows.find(r=>r.id===f.id);assert(progress.pending.some(p=>p.key==='monthly_submit'));assert(!progress.pending.some(p=>p.key==='cases'||p.key==='quality_self'||p.key==='policy'));
 mutate(f.s,f.employee,'submitAssessment',{id:f.id});assert.equal(f.a.monthlySubmission.status,'submitted');
});

for(const scope of ['hrbp_okr','full','ratings_only'])test(scope+'：六项7.5至不足9分不填说明仍可走完评分、发布与归档',()=>{
 const f=fixture(scope);submit(f);assert(qualitySelfReviewComplete(f.a));assert.deepEqual(f.a.qualityCases,blankReasons());assert.equal(employeeTodo(f.a,f.s.tasks,f.employee).stage,'submitted');
 assert(f.s.notificationEvents.some(e=>e.kind==='manager_submission'&&eventCurrent(f.s,e)));assert(hrbpQualityEvents(f.s).some(e=>eventCurrent(f.s,e)));
 finishRatings(f);const preview=formPreview(f.s,f.a,f.rule);assert.equal(preview.ready,true);assert.deepEqual(preview.blockers,[]);assert.equal(preview.quality,80);
 assert.equal(preview.finalScore,scope==='ratings_only'?null:scope==='hrbp_okr'?84.9:80);
 const progress=cycleProgress(f.s,f.cycle.id).rows.find(r=>r.id===f.id);assert(progress.scoringReady);assert(!progress.pending.some(p=>p.role==='employee'||p.key==='policy'));
 mutate(f.s,f.hrbp,'publish',{id:f.id});mutate(f.s,f.hrbp,'archive',{id:f.id});const archive=f.s.archives[0];assert.deepEqual(archive.snapshot.assessment.qualityCases,blankReasons());assert.deepEqual(archive.snapshot.assessment.qualitySelfEvaluation.values,middleValues());
 const qualitySheet=formSheets(archive).find(([name])=>name==='核心素质六项')[1];assert.equal(qualitySheet[1][3],'');assert.equal(qualitySheet[1][4],7.5);assert(formPdfLines(archive).some(line=>line.includes('自评 7.5')));
 const frozen=JSON.stringify(f.s);assert.throws(()=>saveSelf(f,values(quality,10),values(quality,'归档后不能写入')),e=>e.status===409);assert.equal(JSON.stringify(f.s),frozen);
});

test('选填空白只影响材料要求，员工自评分不进入正式评分加权',()=>{
 const f=fixture();submit(f);finishRatings(f);const initial=formPreview(f.s,f.a,f.rule);
 f.a.qualitySelfEvaluation.values=values(quality,0);f.a.qualityCases=values(quality,'记录低分的具体事项与原因');f.a.qualitySelfEvaluation.reasons=structuredClone(f.a.qualityCases);assert(qualitySelfReviewComplete(f.a));const low=formPreview(f.s,f.a,f.rule);
 assert.equal(low.finalScore,initial.finalScore);assert.equal(low.quality,initial.quality);assert.equal(low.grade,initial.grade);
});

test('员工提交后说明与自评分继续锁定，不能用选填规则绕过退回流程',()=>{
 const f=fixture();submit(f);const before=JSON.stringify(f.s);assert.throws(()=>saveSelf(f,middleValues(),values(quality,'提交后修改')),e=>e.status===409);assert.throws(()=>mutate(f.s,f.employee,'saveMonthlyFormDraft',body(f,'employee',employeeForm(f))),e=>e.status===409);assert.throws(()=>mutate(f.s,f.employee,'saveQualityCases',{id:f.id,cases:blankReasons()}),e=>e.status===409);assert.equal(JSON.stringify(f.s),before);
});

test('退回重评后中间区间的空白说明可原样重提，生成新一轮评分通知',()=>{
 const f=fixture();submit(f);finishRatings(f);const oldId=f.a.monthlySubmission.id;mutate(f.s,f.hrbp,'hrbpReturnAssessment',{id:f.id,submissionId:oldId,reason:'补充后重新评价'});const form=monthlyFormValues(f.s,f.a,'employee');assert.deepEqual(form.cases,blankReasons());submit(f,form);assert.notEqual(f.a.monthlySubmission.id,oldId);assert(qualitySelfReviewComplete(f.a));assert(f.s.notificationEvents.some(e=>e.kind==='manager_submission'&&eventCurrent(f.s,e)));assert(hrbpQualityEvents(f.s).some(e=>eventCurrent(f.s,e)));
});

test('旧版未启用员工自评的单据继续要求六项典型事例',()=>{
 const f=fixture('full',{selfReview:false}),before=JSON.stringify(f.s);assert.throws(()=>submit(f,employeeForm(f)),/完整说明/);assert.equal(JSON.stringify(f.s),before);
 assert.throws(()=>mutate(f.s,f.employee,'saveQualityCases',{id:f.id,cases:blankReasons()}),/完整说明/);
 f.a.qualityCases={...values(quality,'旧版完整事例'),q1:''};assert.throws(()=>mutate(f.s,f.manager,'scoreQuality',{id:f.id,kind:'manager',values:values(quality,8),comment:'独立评分依据'}),/典型事例/);assert(formPreview(f.s,f.a,f.rule).blockers.some(b=>b.includes(quality[0].name)&&b.includes('事例')));
});

test('当前自评单的旧说明编辑入口可保存选填空白，但仍使旧自评失效并要求重提',()=>{
 const f=fixture();submit(f,employeeForm(f,middleValues(),values(quality,'原有自愿说明')));const oldEvents=hrbpQualityEvents(f.s);mutate(f.s,f.manager,'saveQualityCases',{id:f.id,cases:blankReasons()});assert.deepEqual(f.a.qualityCases,blankReasons());assert.equal(f.a.monthlySubmission.status,'returned');assert(!qualitySelfReviewComplete(f.a));assert(oldEvents.every(e=>!eventCurrent(f.s,e)));assert.deepEqual(f.a.qualitySelfEvaluationHistory.at(-1).values,middleValues());const form=monthlyFormValues(f.s,f.a,'employee');form.qualitySelfValues=middleValues();submit(f,form);assert(qualitySelfReviewComplete(f.a));assert.equal(f.a.monthlySubmission.status,'submitted');
});
