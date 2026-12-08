import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {emptyState,demoState,mutate,api,readStore,writeStore,view} from '../lib/performance.mjs';
import {adapters} from '../local/adapter.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource,monthlyFormValues,monthlyFormEditSource} from '../lib/monthly-form.mjs';
import {hrbpOkrSource,hrbpOkrEditSource} from '../lib/hrbp-okr-source.mjs';
import {monthlyCollaborationSource} from '../lib/monthly-collaboration.mjs';
import {collaborationContext} from '../lib/module-policy.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';

const vals=(items,value)=>Object.fromEntries(items.map(item=>[item.key,value]));
function fixture(){
 const s=emptyState();s.people=demoState().people;
 enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);
 const admin=s.people.find(p=>p.id==='chen');mutate(s,admin,'openCycle',{month:'2026-11'});
 mutate(s,admin,'saveFormRule',{name:'本地并发测试规则',approvalReference:'仅本地自动测试',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 mutate(s,admin,'bindRule',{cycleId:s.cycles[0].id,ruleId:s.rules.at(-1).id});mutate(s,admin,'confirmCalendar',{cycleId:s.cycles[0].id});
 return {s,admin,id:s.assessments.find(a=>a.employeeId==='lin').id,otherId:s.assessments.find(a=>a.employeeId==='he').id};
}
const assessment=(s,id)=>s.assessments.find(a=>a.id===id);
function employeeBody(s,id,score=8){const a=assessment(s,id);return {id,kind:'employee',source:monthlyFormSource(s,a,'employee'),editSource:monthlyFormEditSource(s,a,'employee'),form:{tasks:[],qualitySelfValues:vals(FORM_TEMPLATE.quality,score),cases:vals(FORM_TEMPLATE.quality,'')}};}
function qualityBody(s,id,kind,score=8){const a=assessment(s,id);return {id,kind,source:monthlyFormSource(s,a,kind),editSource:monthlyFormEditSource(s,a,kind),form:{...monthlyFormValues(s,a,kind),values:vals(FORM_TEMPLATE.quality,score),comment:'本地并发质量评价'}};}
function crossBody(s,id,actor,score=8){const a=assessment(s,id);return {id,values:vals(FORM_TEMPLATE.collaboration,score),comment:'本地并发协作评价',assignmentVersion:a.collaborationAssignmentVersion,submissionId:collaborationContext(a),moduleVersion:a.moduleParticipationVersion||0,evaluationSource:monthlyCollaborationSource(a,actor)};}
function submitted(f){
 const a=assessment(f.s,f.id);mutate(f.s,f.s.people.find(p=>p.id===a.employeeId),'submitMonthlyForm',employeeBody(f.s,a.id));
 mutate(f.s,f.admin,'assignMonthlyCollaboration',{assessmentIds:[a.id],reviewerIds:['xu','he']});
}
async function setup(f,{prepareSubmission}={}){
 const env=await adapters(resolve('work/submission-concurrency-'+crypto.randomUUID()));let prepared=0;
 env.APP_MESSAGING={async prepareSubmission(){prepared++;await prepareSubmission?.(env,prepared);},kick(){}};
 const first=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',first.revision,f.s);
 const read=()=>readStore(env.DB,'company',false);
 async function edit(change){const row=await read();change(row.state);await writeStore(env.DB,'company',row.revision,row.state);return read();}
 async function post(actor,path,body,revision){
  const response=await api(new Request('https://local.test/api/'+path,{method:'POST',headers:{'content-type':'application/json','x-demo-user':'chen'},body:JSON.stringify({...body,revision})}),env,{key:'company',userId:actor,demo:false});
  return {status:response.status,body:await response.json()};
 }
 return {env,read,edit,post,prepared:()=>prepared,close:()=>env.sql.close()};
}
function ok(response){assert.equal(response.status,200,JSON.stringify(response.body));}
async function unchangedOnReject(x,actor,path,body,revision,status=409){const before=await x.read(),response=await x.post(actor,path,body,revision);assert.equal(response.status,status,JSON.stringify(response.body));assert.deepEqual(await x.read(),before);return response;}

test('不同员工从相同旧页面保存及提交，不因其他员工更新工作区版本而失效',async()=>{
 const f=fixture(),x=await setup(f);try{
  const row=await x.read(),lin=employeeBody(row.state,f.id),he=employeeBody(row.state,f.otherId);
  ok(await x.post('he','saveMonthlyFormDraft',he,row.revision));
  ok(await x.post('lin','submitMonthlyForm',lin,row.revision));
  const saved=await x.read();assert.equal(assessment(saved.state,f.id).monthlySubmission.status,'submitted');
  assert.equal(assessment(saved.state,f.otherId).monthlyFormDrafts.employee.actorId,'he');assert.equal(x.prepared(),1);
 }finally{x.close();}
});

test('同一员工双标签页保存草稿和提交均检查本人草稿版本，失败时保留最新草稿',async()=>{
 const f=fixture(),x=await setup(f);try{
  const row=await x.read(),body=employeeBody(row.state,f.id);
  ok(await x.post('lin','saveMonthlyFormDraft',body,row.revision));
  const current=await x.read();await unchangedOnReject(x,'lin','saveMonthlyFormDraft',{...body,form:{...body.form,qualitySelfValues:vals(FORM_TEMPLATE.quality,7)}},current.revision);
  await unchangedOnReject(x,'lin','submitMonthlyForm',body,current.revision);
  const fresh=employeeBody(current.state,f.id);ok(await x.post('lin','submitMonthlyForm',fresh,current.revision));
  const saved=await x.read();assert.equal(assessment(saved.state,f.id).monthlySubmission.status,'submitted');assert.equal(assessment(saved.state,f.id).qualitySelfEvaluation.values.q1,8);
 }finally{x.close();}
});

test('两位跨部门评分人打开同一版本页面，可先后独立提交且保留彼此分数',async()=>{
 const f=fixture();submitted(f);const x=await setup(f);try{
  const row=await x.read(),first=crossBody(row.state,f.id,'xu',7),second=crossBody(row.state,f.id,'he',9);
  ok(await x.post('xu','scoreMonthlyCollaboration',first,row.revision));ok(await x.post('he','scoreMonthlyCollaboration',second,row.revision));
  const a=assessment((await x.read()).state,f.id);assert.equal(a.monthlyCollaborationEvaluations.xu.values.c1,7);assert.equal(a.monthlyCollaborationEvaluations.he.values.c1,9);
 }finally{x.close();}
});

test('真实并行的独立跨部门评分通过CAS重读合并，不丢失任一评分或审计',async()=>{
 const f=fixture();submitted(f);const x=await setup(f);try{
  const row=await x.read(),responses=await Promise.all(['xu','he'].map((actor,index)=>x.post(actor,'scoreMonthlyCollaboration',crossBody(row.state,f.id,actor,7+index),row.revision)));
  responses.forEach(ok);const saved=await x.read(),a=assessment(saved.state,f.id);assert.deepEqual(Object.keys(a.monthlyCollaborationEvaluations).sort(),['he','xu']);
  assert.equal(saved.revision,row.revision+2);assert.equal(saved.state.audit.filter(e=>e.action==='scoreMonthlyCollaboration').length,2);
 }finally{x.close();}
});

test('同一评分人双标签页或并行提交不能用旧内容覆盖已经保存的本人成绩',async()=>{
 const f=fixture();submitted(f);const x=await setup(f);try{
  const row=await x.read(),body=crossBody(row.state,f.id,'xu',7);
  ok(await x.post('xu','scoreMonthlyCollaboration',body,row.revision));
  const current=await x.read();await unchangedOnReject(x,'xu','scoreMonthlyCollaboration',{...body,values:vals(FORM_TEMPLATE.collaboration,3)},current.revision);
  const refreshed=crossBody(current.state,f.id,'xu',8),results=await Promise.all([x.post('xu','scoreMonthlyCollaboration',refreshed,current.revision),x.post('xu','scoreMonthlyCollaboration',{...refreshed,values:vals(FORM_TEMPLATE.collaboration,9)},current.revision)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 }finally{x.close();}
});

test('同一员工的主管和HRBP可同时独立评分，旧标签页不能覆盖同一身份的最新评分',async()=>{
 const f=fixture();submitted(f);const x=await setup(f);try{
  const row=await x.read(),manager=qualityBody(row.state,f.id,'manager',7),hrbp=qualityBody(row.state,f.id,'hrbp',9);
  (await Promise.all([x.post('zhou','submitMonthlyForm',manager,row.revision),x.post('chen','submitMonthlyForm',hrbp,row.revision)])).forEach(ok);
  const current=await x.read(),a=assessment(current.state,f.id);assert.equal(a.qualityEvaluations.manager.values.q1,7);assert.equal(a.qualityEvaluations.hrbp.values.q1,9);
  await unchangedOnReject(x,'zhou','submitMonthlyForm',{...manager,form:{...manager.form,values:vals(FORM_TEMPLATE.quality,1)}},current.revision);
 }finally{x.close();}
});

test('HRBP的OKR不受其他员工保存影响，同一OKR的旧版本仍不得覆盖新分数',async()=>{
 const f=fixture(),x=await setup(f);try{
  const row=await x.read(),body={id:f.id,source:hrbpOkrSource(row.state,assessment(row.state,f.id)),editSource:hrbpOkrEditSource(row.state,assessment(row.state,f.id)),score:90,comment:'测试OKR'};
  ok(await x.post('he','saveMonthlyFormDraft',employeeBody(row.state,f.otherId),row.revision));
  ok(await x.post('chen','saveHrbpOkr',body,row.revision));
  const current=await x.read();await unchangedOnReject(x,'chen','saveHrbpOkr',{...body,score:20},current.revision);
  assert.equal(assessment(current.state,f.id).hrbpOkrEvaluation.score,90);
 }finally{x.close();}
});

test('改派、退回重提、模块关闭和发布后的旧跨部门表单均拒绝且不改写状态',async()=>{
 for(const transition of ['reassign','resubmit','disable','publish']){
  const f=fixture();submitted(f);const x=await setup(f);try{
   const old=await x.read(),body=crossBody(old.state,f.id,'xu');
   await x.edit(s=>{
    const a=assessment(s,f.id),h=s.people.find(p=>p.id==='chen'),e=s.people.find(p=>p.id==='lin');
    if(transition==='reassign')mutate(s,h,'assignMonthlyCollaboration',{assessmentIds:[a.id],reviewerIds:['he','chen'],reason:'本地改派'});
    if(transition==='resubmit'){mutate(s,h,'hrbpReturnAssessment',{id:a.id,submissionId:a.monthlySubmission.id,reason:'本地退回'});mutate(s,e,'submitMonthlyForm',employeeBody(s,a.id));}
    if(transition==='disable')mutate(s,h,'setAssessmentModules',{id:a.id,modules:{quality:true,collaboration:false,okr:true},expectedVersion:0,reason:'本地关闭'});
    if(transition==='publish'){
     for(const [kind,actor] of [['manager','zhou'],['hrbp','chen']])mutate(s,s.people.find(p=>p.id===actor),'submitMonthlyForm',qualityBody(s,a.id,kind));
     mutate(s,h,'saveHrbpOkr',{id:a.id,source:hrbpOkrSource(s,a),score:90});
     for(const actor of ['xu','he'])mutate(s,s.people.find(p=>p.id===actor),'scoreMonthlyCollaboration',crossBody(s,a.id,actor));
     mutate(s,h,'publish',{id:a.id});
    }
   });
   await unchangedOnReject(x,'xu','scoreMonthlyCollaboration',body,(await x.read()).revision,transition==='reassign'?403:409);
  }finally{x.close();}
 }
});

test('旧全局版本不绕过评分身份、停用账号、未来版本或其他管理操作的版本校验',async()=>{
 const f=fixture();submitted(f);const x=await setup(f);try{
  const row=await x.read(),body=crossBody(row.state,f.id,'xu');
  await x.edit(s=>{s.people.find(p=>p.id==='he').name='本地无关姓名更新';});
  await unchangedOnReject(x,'lin','scoreMonthlyCollaboration',body,(await x.read()).revision,403);
  await unchangedOnReject(x,'xu','scoreMonthlyCollaboration',body,(await x.read()).revision+1,409);
  await unchangedOnReject(x,'chen','setAssessmentModules',{id:f.id,modules:{quality:false,collaboration:true,okr:true},expectedVersion:0,reason:'不能放宽管理入口'},row.revision,409);
  await x.edit(s=>{s.people.find(p=>p.id==='xu').active=false;});
  await unchangedOnReject(x,'xu','scoreMonthlyCollaboration',body,row.revision,403);
 }finally{x.close();}
});

test('员工异步核对上级期间他人保存，重读后安全重试且只持久化一次提交与通知',async()=>{
 const f=fixture(),x=await setup(f,{async prepareSubmission(env,attempt){
  if(attempt!==1)return;
  const live=await readStore(env.DB,'company',false);live.state.people.find(p=>p.id==='he').name='并发保存的独立姓名';
  await writeStore(env.DB,'company',live.revision,live.state);
 }});try{
  const row=await x.read();ok(await x.post('lin','submitMonthlyForm',employeeBody(row.state,f.id),row.revision));
  const saved=await x.read(),a=assessment(saved.state,f.id);assert.equal(saved.state.people.find(p=>p.id==='he').name,'并发保存的独立姓名');assert.equal(a.monthlySubmission.status,'submitted');
  assert.equal(x.prepared(),2);assert.equal(saved.revision,row.revision+2);
  assert.equal(saved.state.audit.filter(e=>e.action==='submitAssessment'&&e.target===a.id).length,1);
  assert.equal(saved.state.notificationEvents.filter(e=>e.kind==='manager_submission'&&e.assessmentId===a.id).length,1);
  assert.equal(saved.state.notificationEvents.filter(e=>e.kind==='hrbp_quality'&&e.assessmentId===a.id).length,1);
 }finally{x.close();}
});

test('升级前无个人记录令牌的未评分旧跨部门页面可首次提交，但不能跨版本覆盖本人成绩',async()=>{
 const f=fixture();submitted(f);const x=await setup(f);try{
  const row=await x.read(),body=crossBody(row.state,f.id,'xu',8);delete body.evaluationSource;delete body.moduleVersion;
  await x.edit(s=>{s.people.find(p=>p.id==='he').name='其他员工独立更新';});
  ok(await x.post('xu','scoreMonthlyCollaboration',body,row.revision));
  await unchangedOnReject(x,'xu','scoreMonthlyCollaboration',{...body,values:vals(FORM_TEMPLATE.collaboration,2)},row.revision);
  const a=assessment((await x.read()).state,f.id);assert.equal(a.monthlyCollaborationEvaluations.xu.values.c1,8);
 }finally{x.close();}
});

test('即使两次评分时间戳完全相同，完整个人记录令牌仍拒绝旧标签页覆盖已变更分数',async()=>{
 const f=fixture();submitted(f);const a=assessment(f.s,f.id),actor=f.s.people.find(p=>p.id==='xu');
 mutate(f.s,actor,'scoreMonthlyCollaboration',crossBody(f.s,f.id,'xu',7));a.monthlyCollaborationEvaluations.xu.at='2026-12-08T02:10:00.000Z';
 const x=await setup(f);try{
  const row=await x.read(),body=crossBody(row.state,f.id,'xu',1),stamp=assessment(row.state,f.id).monthlyCollaborationEvaluations.xu.at;
  await x.edit(s=>{const evaluation=assessment(s,f.id).monthlyCollaborationEvaluations.xu;evaluation.values=vals(FORM_TEMPLATE.collaboration,9);evaluation.comment='同一毫秒内保存的新评价';});
  const current=await x.read();assert.equal(assessment(current.state,f.id).monthlyCollaborationEvaluations.xu.at,stamp);
  await unchangedOnReject(x,'xu','scoreMonthlyCollaboration',body,current.revision);
  assert.equal(assessment((await x.read()).state,f.id).monthlyCollaborationEvaluations.xu.values.c1,9);
 }finally{x.close();}
});

test('并发校验令牌不进入审计，主管旧私有草稿不会随最终提交泄露到操作记录',async()=>{
 const f=fixture();submitted(f);const privateText='仅主管草稿可见的旧意见，不能写进公开审计';
 const draft=qualityBody(f.s,f.id,'manager');draft.form.comment=privateText;
 mutate(f.s,f.s.people.find(p=>p.id==='zhou'),'saveMonthlyFormDraft',draft);
 const x=await setup(f);try{
  const row=await x.read(),body=qualityBody(row.state,f.id,'manager');body.form.comment='最终确认提交的评分意见';
  assert(body.editSource.includes(privateText),'本次确实校验包含旧私有草稿的个人记录令牌');
  ok(await x.post('zhou','submitMonthlyForm',body,row.revision));
  const current=await x.read();ok(await x.post('xu','scoreMonthlyCollaboration',crossBody(current.state,f.id,'xu'),current.revision));
  const saved=await x.read(),audit=JSON.stringify(saved.state.audit);assert(!audit.includes(privateText));assert(!audit.includes('editSource'));assert(!audit.includes('evaluationSource'));
  assert(saved.state.audit.some(e=>e.action==='submitMonthlyForm'&&e.details?.form?.comment==='最终确认提交的评分意见'));
  assert(saved.state.audit.some(e=>e.action==='scoreMonthlyCollaboration'&&e.details?.comment==='本地并发协作评价'));
 }finally{x.close();}
});

 test('更换评分负责人后不读取前任私有草稿，服务端记录令牌与新负责人可见表单一致',async()=>{
 const f=fixture();submitted(f);const a=assessment(f.s,f.id);a.monthlyFormDrafts={manager:{actorId:'former-manager',kind:'manager',source:monthlyFormSource(f.s,a,'manager'),form:{comment:'前任未公开的私有草稿'},updatedAt:'2026-12-08T01:00:00Z'}};
 const x=await setup(f);try{
  const row=await x.read(),person=row.state.people.find(p=>p.id==='zhou'),visible=view(row.state,person,false),projected=visible.assessments.find(a=>a.id===f.id),editSource=monthlyFormEditSource(visible,projected,'manager');
  assert.equal(editSource,monthlyFormEditSource(row.state,assessment(row.state,f.id),'manager'));assert(!editSource.includes('前任未公开'));
  await x.edit(s=>{s.people.find(p=>p.id==='he').name='其他人的无关修改';});
  const body=qualityBody(row.state,f.id,'manager');body.editSource=editSource;ok(await x.post('zhou','submitMonthlyForm',body,row.revision));
  assert.equal(assessment((await x.read()).state,f.id).qualityEvaluations.manager.actorId,'zhou');
 }finally{x.close();}
});
