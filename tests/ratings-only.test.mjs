import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,demoState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {enableRatingsOnly,isRatingsOnly} from '../lib/assessment-scope.mjs';
import {monthlyFormSource,monthlyFormValues} from '../lib/monthly-form.mjs';
import {cycleProgress,cycleReportSheets} from '../lib/cycle-progress.mjs';
import {appMessageCard,eventCurrent} from '../lib/app-events.mjs';
import {managerQualityEvents} from '../lib/quality-review.mjs';
import {formSheets,formPdfLines} from '../lib/form-export.mjs';
import {workbookBytes} from '../lib/exports.mjs';
const vals=(items,n)=>Object.fromEntries(items.map(i=>[i.key,n]));
function fixture(){const s=emptyState();s.people=demoState().people;const [employee,manager,hr]=s.people;enableQualitySelfReview(s,monthlyFormSource);enableRatingsOnly(s,monthlyFormSource);mutate(s,hr,'openCycle',{month:'2026-11'});const id=s.assessments.find(a=>a.employeeId===employee.id).id;mutate(s,hr,'saveFormRule',{name:'两项独立测试规则',approvalReference:'虚构测试，两个模块不合成总分',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:true,confirmed:true});const rule=s.rules.at(-1),c=s.cycles[0];mutate(s,hr,'bindRule',{cycleId:c.id,ruleId:rule.id});mutate(s,hr,'confirmCalendar',{cycleId:c.id});return {s,employee,manager,hr,id,c,rule,get a(){return s.assessments.find(a=>a.id===id);}};}
const input=()=>({qualitySelfValues:vals(FORM_TEMPLATE.quality,8),cases:vals(FORM_TEMPLATE.quality,'虚构自评原因')});
const body=(f,kind,form)=>({id:f.id,kind,source:monthlyFormSource(f.s,f.a,kind),form});
const submit=f=>mutate(f.s,f.employee,'submitMonthlyForm',body(f,'employee',input()));
function score(f,kind,n){const form=monthlyFormValues(f.s,f.a,kind);form.values=vals(FORM_TEMPLATE.quality,n);form.comment='独立评分依据';mutate(f.s,kind==='manager'?f.manager:f.hr,'submitMonthlyForm',body(f,kind,form));}
function cross(f){mutate(f.s,f.hr,'assignMonthlyCollaboration',{assessmentIds:[f.id],reviewerIds:['xu','he']});for(const [id,n] of [['xu',5],['he',9]])mutate(f.s,f.s.people.find(p=>p.id===id),'scoreMonthlyCollaboration',{id:f.id,values:vals(FORM_TEMPLATE.collaboration,n),comment:'虚构跨部门评分',assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:f.a.monthlySubmission.id});}
test('两项模式无需工作事项即可自评提交，并向实际上级及HRBP生成评分待办',()=>{const f=fixture();assert(isRatingsOnly(f.a));assert.deepEqual(monthlyFormValues(f.s,f.a,'employee').tasks,[]);submit(f);assert.equal(f.s.tasks.length,0);assert.equal(f.a.monthlySubmission.status,'submitted');assert(f.s.notificationEvents.some(e=>e.kind==='manager_submission'&&e.recipientId===f.manager.id));assert(f.s.notificationEvents.some(e=>e.kind==='hrbp_quality'&&e.recipientId===f.hr.id));assert.equal(managerQualityEvents(f.s).length,0);});
test('六项原因和自评分仍为必填，草稿不完整可保存但不能越过自评环节',()=>{const f=fixture(),draft=input();draft.qualitySelfValues.q1='';mutate(f.s,f.employee,'saveMonthlyFormDraft',body(f,'employee',draft));assert.equal(f.a.monthlyFormDrafts.employee.form.qualitySelfValues.q1,'');assert.throws(()=>mutate(f.s,f.employee,'submitMonthlyForm',body(f,'employee',draft)),/自评分/);assert.equal(f.a.monthlySubmission,undefined);});
test('工作事项和加分接口停用；恶意提交隐藏工作字段不能建立或修改任务',()=>{const f=fixture();for(const action of ['createTask','requestGoalConfirmation','requestBonus'])assert.throws(()=>mutate(f.s,f.employee,action,{id:f.id,assessmentId:f.id}),/暂停/);const form={...input(),tasks:[{id:'new-forbidden',weight:100,title:'隐藏任务'}]};mutate(f.s,f.employee,'submitMonthlyForm',body(f,'employee',form));assert.equal(f.s.tasks.length,0);});
test('综合素质沿用主管60%和HRBP40%，跨部门两人取平均，各自100分且不生成总分或总体等级',()=>{const f=fixture();submit(f);score(f,'manager',8);score(f,'hrbp',6);cross(f);const p=formPreview(f.s,f.a,f.rule);assert.equal(p.ready,true);assert.deepEqual(p.moduleScores,{quality:72,collaboration:70});assert.equal(p.finalScore,null);assert.equal(p.referenceTotal,null);assert.equal(p.grade,null);assert.equal(p.work,null);assert.equal(p.okr,null);});
test('综合素质或跨部门任何一人漏评都不能发布，不把缺失分数当成0分',()=>{const f=fixture();submit(f);score(f,'manager',8);assert.throws(()=>mutate(f.s,f.hr,'publish',{id:f.id}),/HRBP|跨部门/);score(f,'hrbp',6);assert.throws(()=>mutate(f.s,f.hr,'publish',{id:f.id}),/跨部门/);cross(f);assert.equal(formPreview(f.s,f.a,f.rule).ready,true);});
test('管理员正常发布及归档双模块结果，无关人员不得发布，总分为空仍视为完整完成',()=>{const f=fixture();submit(f);score(f,'manager',8);score(f,'hrbp',6);cross(f);assert.throws(()=>mutate(f.s,{id:'outsider',name:'无关人员',roles:[]},'publish',{id:f.id}),/负责该员工的HRBP/);mutate(f.s,f.hr,'publish',{id:f.id});assert.equal(f.a.status,'published');assert.equal(f.a.finalScore,null);assert.deepEqual(f.a.calculationSnapshot.moduleScores,{quality:72,collaboration:70});mutate(f.s,f.hr,'archive',{id:f.id});assert.equal(f.s.archives[0].assessmentScope,'ratings_only');assert.equal(f.s.archives[0].moduleScores.quality,72);assert(cycleProgress(f.s,f.c.id).rows.find(r=>r.id===f.id).published);});
test('进度与日报没有工作目标、任务评分或加分卡点，全部流程完成后仍能停止日报',()=>{const f=fixture();f.s.assessments=[f.a];let report=cycleProgress(f.s,f.c.id);assert(report.rows[0].pending.some(p=>p.key==='quality_self'));assert(!report.rows[0].pending.some(p=>/goals|task_score|weights|bonus/.test(p.key)));submit(f);score(f,'manager',8);score(f,'hrbp',6);cross(f);assert(cycleProgress(f.s,f.c.id).allScored);mutate(f.s,f.hr,'publish',{id:f.id});report=cycleProgress(f.s,f.c.id);assert(report.allPublished);assert.equal(report.counts.unfinished,0);const sheets=cycleReportSheets(report);assert(sheets[0][1][0].includes('综合素质（100分）'));assert(!JSON.stringify(sheets).includes('目标权重'));});
test('暂停时保留历史任务和私有工作草稿；已发布单不改动；重复升级不重复修改',()=>{const f=fixture();delete f.s.assessmentScope;delete f.a.assessmentScope;f.s.tasks.push({id:'history-work',assessmentId:f.id,title:'保留的历史工作',weight:40,status:'planned',attachments:[],versions:[],reviews:[]});f.a.monthlyFormDrafts={employee:{actorId:f.employee.id,source:monthlyFormSource(f.s,f.a,'employee'),form:{...input(),tasks:[{title:'私有工作草稿'}]}}};f.s.assessments.push({...structuredClone(f.a),id:'published-old',status:'published',finalScore:91});const saved=JSON.stringify(f.s.assessments.at(-1)),tasks=JSON.stringify(f.s.tasks);assert(enableRatingsOnly(f.s,monthlyFormSource));assert.equal(JSON.stringify(f.s.tasks),tasks);assert.equal(JSON.stringify(f.s.assessments.at(-1)),saved);assert.equal(f.a.pausedWorkDrafts.employee.form.tasks[0].title,'私有工作草稿');assert.deepEqual(f.a.monthlyFormDrafts.employee.form.tasks,[]);const visible=view(f.s,f.manager,false);assert(!JSON.stringify(visible).includes('私有工作草稿'));assert.equal(visible.tasks.length,0);assert.equal(enableRatingsOnly(f.s,monthlyFormSource),false);});
test('退回、重提、清空正式评分不改写被暂停的历史工作内容或任务评分',()=>{const f=fixture();const t={id:'history',assessmentId:f.id,title:'历史内容',weight:42,status:'planned',managerEvaluation:{timeliness:3,quality:4},selfEvaluation:{timeliness:5,quality:6},collaborationEvaluations:{},attachments:[],versions:[],reviews:[]};f.s.tasks.push(t);const original=JSON.stringify(t);submit(f);score(f,'manager',8);mutate(f.s,f.manager,'returnAssessment',{id:f.id,reason:'补充说明'});assert.equal(JSON.stringify(t),original);submit(f);mutate(f.s,f.manager,'clearScores',{id:f.id,reason:'重新评分'});assert.equal(JSON.stringify(t),original);assert(f.s.notificationEvents.some(e=>e.id.startsWith('manager_rescore:')&&e.recipientId===f.manager.id));});
test('跨部门评分人仍须不同且来自异部门，访问仅限本人待办并不返回隐藏工作内容',()=>{const f=fixture();submit(f);assert.throws(()=>mutate(f.s,f.hr,'assignMonthlyCollaboration',{assessmentIds:[f.id],reviewerIds:[f.manager.id,'xu']}),/部门/);cross(f);const viewer=f.s.people.find(p=>p.id==='xu'),a=view(f.s,viewer,false).assessments.find(a=>a.id===f.id);assert(isRatingsOnly(a));assert.equal(a.qualityCases,undefined);assert.equal(a.qualitySelfEvaluation,undefined);assert.equal(view(f.s,viewer,false).tasks.length,0);});
test('导出的XLSX和PDF只列两模块及原因，保留两项分数，不出现空总分误写为0分',()=>{const f=fixture();submit(f);score(f,'manager',8);score(f,'hrbp',6);cross(f);mutate(f.s,f.hr,'publish',{id:f.id});mutate(f.s,f.hr,'archive',{id:f.id});const ar=f.s.archives[0],sheets=formSheets(ar);assert(!sheets.some(([n])=>n==='原表OKR明细'||n==='加分与审批'));assert(JSON.stringify(sheets).includes('暂不合成'));assert(formPdfLines(ar).join('\n').includes('72 / 100'));const xlsx=new TextDecoder().decode(workbookBytes(ar));assert(!xlsx.includes('任务明细'));assert(xlsx.includes('暂不合成总分'));});
test('正常流程测试邀请不要求工作事项，包含真实角色说明且不会跳过HRBP分派',()=>{const f=fixture();f.s.pilotWorkspace={id:'pilot-scope-test',title:'两项全流程测试',active:true};const card=appMessageCard(f.s,{kind:'pilot_invitation',assessmentId:f.id,recipientId:f.employee.id},'https://example.com/performance?pilot=pilot-scope-test'),text=JSON.stringify(card);assert(text.includes('综合素质六项自评分'));assert(text.includes('跨部门评分人由HRBP指定'));assert(text.includes('不合成总分'));assert(text.includes('测试直属上级：'+f.manager.name));assert(eventCurrent(f.s,{kind:'pilot_invitation',assessmentId:f.id,recipientId:f.employee.id}));});

test('工作台发布：HRBP经接口发布评分已齐的结果，系统生成员工通知并以本人飞书邮箱发送结果邮件',async()=>{
 const {resolve}=await import('node:path');const {adapters}=await import('../local/adapter.mjs');const {api,readStore,writeStore}=await import('../lib/performance.mjs');const {resultMailService,MAIL_SCOPE}=await import('../local/result-mail.mjs');
 const f=fixture();submit(f);score(f,'manager',8);score(f,'hrbp',6);cross(f);
 f.s.people.find(p=>p.id===f.hr.id).feishuOpenId='ou_mgr';f.s.people.find(p=>p.id===f.employee.id).email='employee@example.com';
 const env=await adapters(resolve('work/publish-'+crypto.randomUUID()));
 try{
  const row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,f.s);
  const sent=[];const transport=async(url,o)=>{const ok=d=>({ok:true,status:200,json:async()=>d});
   if(url.includes('/oauth/token'))return ok({access_token:'uat',expires_in:7200,scope:MAIL_SCOPE});if(url.includes('/user_info'))return ok({code:0,data:{open_id:'ou_mgr'}});
   if(url.includes('/messages/send')){sent.push(JSON.parse(o.body));return ok({code:0,data:{message_id:'m'+sent.length}});}throw Error(url);};
  env.RESULT_MAIL=resultMailService({appId:'cli',appSecret:'sec',base:'https://example.test/performance',transport});
  const call=async(userId,path,body)=>{const {revision}=await readStore(env.DB,'company',false);return api(new Request('https://example.test/api/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...body,revision})}),env,{key:'company',userId,demo:false});};
  // A cross-department reviewer is not allowed to publish.
  let r=await call('xu','publishResults',{ids:[f.id]});assert.equal(r.status,403,JSON.stringify(await r.clone().json()));
  // The direct manager scores but no longer publishes.
  r=await call(f.manager.id,'publishResults',{ids:[f.id]});assert.equal(r.status,403);
  // Without mailbox authorization the result is published, the mail is recorded as not sent.
  const state=new URL(env.RESULT_MAIL.begin(f.hr.id,'/performance/')).searchParams.get('state');
  r=await call(f.hr.id,'publishResults',{ids:[f.id]});let x=await r.json();assert.equal(r.status,200,x.error);
  assert.equal(x.outcome[0].ok,true);assert.equal(x.mail[0].status,'not_authorized');assert.equal(sent.length,0);
  let s=(await readStore(env.DB,'company',false)).state,a=s.assessments.find(a=>a.id===f.id);
  assert.equal(a.status,'published');assert.equal(a.publishedBy,f.hr.id);assert.equal(a.resultMail.status,'not_authorized');
  assert(s.notificationEvents.some(e=>e.kind==='result_published'&&e.recipientId===f.employee.id));
  // After authorizing, the publisher resends; the mail goes to the employee with the full detail.
  await env.RESULT_MAIL.complete(state,'code',f.hr.id,s.people.find(p=>p.id===f.hr.id));
  r=await call(f.hr.id,'sendResultMail',{ids:[f.id]});x=await r.json();assert.equal(x.mail[0].status,'sent');
  assert.equal(sent.length,1);assert.deepEqual(sent[0].to,[{mail_address:'employee@example.com',name:f.employee.name}]);assert.match(sent[0].body_plain_text,/综合素质：72/);
  s=(await readStore(env.DB,'company',false)).state;a=s.assessments.find(a=>a.id===f.id);assert.equal(a.resultMail.status,'sent');assert.equal(a.resultMailHistory.length,2);
  // Test email goes only to the publisher's own mailbox and saves nothing; others cannot send it.
  r=await call(f.hr.id,'testResultMail',{});assert.equal(r.status,409);
  const row2=await readStore(env.DB,'company',false);row2.state.people.find(p=>p.id===f.hr.id).email='mgr@example.com';await writeStore(env.DB,'company',row2.revision,row2.state);
  const before=(await readStore(env.DB,'company',false)).revision;
  r=await call(f.hr.id,'testResultMail',{});x=await r.json();assert.equal(r.status,200,x.error);assert.equal(x.status,'sent');
  assert.equal(sent.length,2);assert.deepEqual(sent[1].to,[{mail_address:'mgr@example.com',name:f.hr.name}]);assert.match(sent[1].subject,/测试邮件/);assert.doesNotMatch(sent[1].body_plain_text,/综合素质/);
  assert.equal((await readStore(env.DB,'company',false)).revision,before);
  r=await call(f.employee.id,'testResultMail',{});assert.equal(r.status,403);
  // The employee sees the new result until confirming it.
  const {view}=await import('../lib/performance.mjs');assert.equal(view(s,s.people.find(p=>p.id===f.employee.id),false).results.find(x=>x.id===f.id).unread,true);
  r=await call(f.employee.id,'ackResult',{id:f.id});assert.equal(r.status,200);
  s=(await readStore(env.DB,'company',false)).state;assert.equal(view(s,s.people.find(p=>p.id===f.employee.id),false).results.find(x=>x.id===f.id).unread,false);
  // Publishing the same person again is refused.
  r=await call(f.hr.id,'publishResults',{ids:[f.id]});assert.equal(r.status,409);
 }finally{env.sql.close();}
});

test('一键催办评分人：跨部门评分只催未评的指定评分人，综合素质只催未评的上级和HRBP；评完后催办卡片失效',async()=>{
 const {scoringNudgePlan}=await import('../lib/manual-nudges.mjs');
 const f=fixture();const admin=f.s.people.find(p=>p.roles.includes('admin'));for(const p of f.s.people)p.feishuOpenId='ou_'+p.id;
 const cfg={workflowEnabled:true},plan=t=>scoringNudgePlan(f.s,admin,f.c.id,'company',cfg,[],new Date('2026-12-03T02:00:00Z'),t);
 assert.equal(plan('quality').eligible.length,0);assert.equal(plan('collaboration').eligible.length,0);
 submit(f);
 assert.deepEqual(plan('quality').eligible.map(p=>p.recipientId).sort(),[f.manager.id,f.hr.id].sort());
 mutate(f.s,f.hr,'assignMonthlyCollaboration',{assessmentIds:[f.id],reviewerIds:['xu','he']});
 let collab=plan('collaboration');assert.deepEqual(collab.eligible.map(p=>p.recipientId).sort(),['he','xu']);assert.equal(collab.eligible[0].items[0].employee,f.employee.name);
 mutate(f.s,f.s.people.find(p=>p.id==='xu'),'scoreMonthlyCollaboration',{id:f.id,values:vals(FORM_TEMPLATE.collaboration,8),comment:'虚构',assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:f.a.monthlySubmission.id});
 collab=plan('collaboration');assert.deepEqual(collab.eligible.map(p=>p.recipientId),['he']);
 const e={id:'n1',kind:'manual_nudge_collab',cycleId:f.c.id,month:'2026-11',assessmentId:f.id,assessmentIds:[f.id],recipientId:'he'};
 assert.equal(eventCurrent(f.s,e),true);const card=JSON.stringify(appMessageCard(f.s,e,'https://example.test/performance'));assert(card.includes('跨部门评分催办'));assert(card.includes(f.employee.name));
 assert.equal(eventCurrent(f.s,{...e,recipientId:'xu'}),false);
 score(f,'manager',8);assert.deepEqual(plan('quality').eligible.map(p=>p.recipientId),[f.hr.id]);
 const q={id:'n2',kind:'manual_nudge_quality',cycleId:f.c.id,month:'2026-11',assessmentId:f.id,assessmentIds:[f.id],recipientId:f.hr.id};assert.equal(eventCurrent(f.s,q),true);assert(JSON.stringify(appMessageCard(f.s,q,'https://example.test/performance')).includes('综合素质评分催办'));
 score(f,'hrbp',7);assert.equal(eventCurrent(f.s,q),false);assert.equal(plan('quality').eligible.length,0);
 // Non-admins are refused; recipients without Feishu binding are skipped, not sent.
 assert.throws(()=>scoringNudgePlan(f.s,f.manager,f.c.id,'company',cfg,[],new Date(),'collaboration'),/管理员/);
 delete f.s.people.find(p=>p.id==='he').feishuOpenId;collab=plan('collaboration');assert.equal(collab.eligible.length,0);assert.equal(collab.skipped[0].reason,'尚未绑定飞书账号');
 // A recent nudge to the same reviewer is held back for 30 minutes.
 f.s.people.find(p=>p.id==='he').feishuOpenId='ou_he';f.s.notificationEvents.push({...e,at:'2026-12-03T01:50:00Z'});assert.equal(plan('collaboration').skipped[0].reason,'30分钟内已催办，请稍后再试');
});

test('一键催办接口：预览不发送；确认后经飞书个人卡片发给未完成跨部门评分的评分人，并记录操作',async(t)=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-03T02:00:00Z')});
 const {resolve}=await import('node:path');const {adapters}=await import('../local/adapter.mjs');const {applicationMessaging}=await import('../local/application-messaging.mjs');const {api,readStore,writeStore}=await import('../lib/performance.mjs');
 const f=fixture();for(const p of f.s.people)p.feishuOpenId='ou_'+p.id;submit(f);mutate(f.s,f.hr,'assignMonthlyCollaboration',{assessmentIds:[f.id],reviewerIds:['xu','he']});
 const admin=f.s.people.find(p=>p.roles.includes('admin'));const env=await adapters(resolve('work/score-nudge-'+crypto.randomUUID()));const calls=[],client={async send(id,card){calls.push({id,card});return 'om_'+calls.length;}};
 const service=applicationMessaging(env.sql,{env,client,base:'https://example.test/performance',appId:'fake',clock:()=>new Date('2026-12-03T02:00:00Z')});service.save({configRevision:0,workflowEnabled:true,monthlyEnabled:false,adminDigestEnabled:false,hour:9},admin.id);env.APP_MESSAGING={...service,kick(){}};
 try{const row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,f.s);calls.length=0;
  let r=await api(new Request('https://example.test/api/cycle-reports/nudge-preview?cycleId='+f.c.id+'&target=collaboration'),env,{key:'company',userId:admin.id,demo:false});let x=await r.json();assert.equal(r.status,200,x.error);assert.deepEqual(x.eligible.map(p=>p.recipientId).sort(),['he','xu']);assert.equal(calls.length,0);
  r=await api(new Request('https://example.test/api/cycle-reports/nudge-preview?cycleId='+f.c.id+'&target=quality'),env,{key:'company',userId:f.employee.id,demo:false});assert.equal(r.status,403);
  const rev=(await readStore(env.DB,'company',false)).revision;
  r=await api(new Request('https://example.test/api/cycle-reports/nudge',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({revision:rev,cycleId:f.c.id,target:'collaboration'})}),env,{key:'company',userId:admin.id,demo:false});x=await r.json();assert.equal(r.status,200,x.error);assert.equal(x.requested,2);
  const nudges=calls.filter(c=>JSON.stringify(c.card).includes('跨部门评分催办'));assert.deepEqual(nudges.map(c=>c.id).sort(),['ou_he','ou_xu']);assert(!calls.some(c=>JSON.stringify(c.card).includes('综合素质评分催办')));
  const s=(await readStore(env.DB,'company',false)).state;assert(s.audit.some(a=>a.action==='一键催办跨部门评分'));
 }finally{service.close?.();}
});

test('负责该员工的HRBP（非管理员）可以发布评分已齐的结果；不负责的HRBP不能发布',()=>{
 const f=fixture();submit(f);score(f,'manager',8);score(f,'hrbp',6);cross(f);
 const hrbp=f.s.people.find(p=>p.id===f.a.hrbpId);assert(hrbp,'fixture has an HRBP');
 const asHrbp={...hrbp,roles:['hrbp']},other={id:'other-hrbp',name:'其他HRBP',roles:['hrbp'],active:true};
 assert.throws(()=>mutate(f.s,other,'publish',{id:f.id}),/负责该员工的HRBP/);
 mutate(f.s,asHrbp,'publish',{id:f.id});assert.equal(f.a.status,'published');assert.equal(f.a.publishedBy,hrbp.id);
});
