import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {emptyState} from '../lib/performance.mjs';
import {FORM_TEMPLATE,FORM_TYPE} from '../lib/form-engine.mjs';
import {cycleProgress,cyclePendingFor,cycleReportSheets} from '../lib/cycle-progress.mjs';
import {addMessageEvent,eventCurrent,monthlyRecipients,appMessageCard} from '../lib/app-events.mjs';
import {manualNudgePlan,scoringNudgePlan,personNudgePlan,scoringNudgeItems} from '../lib/manual-nudges.mjs';
import {ADMIN_DIGEST_POLICY_ID} from '../lib/admin-digest.mjs';
import {applicationMessaging} from '../local/application-messaging.mjs';
import {cycleReporting,reportSignature} from '../local/cycle-reporting.mjs';
import {performanceReports} from '../lib/performance-report.mjs';
import {resultHistory} from '../lib/result-history.mjs';

const at=new Date('2026-12-03T01:00:00Z');
const cfg={workflowEnabled:true,monthlyEnabled:true,adminDigestEnabled:true,hour:9};
const vals=(items,value)=>Object.fromEntries(items.map(i=>[i.key,value]));
function fixture(){
 const s=emptyState(),P=(id,roles=[])=>({id,name:id,dept:'部门'+id,roles,active:true,feishuOpenId:'ou_'+id});
 s.people=[P('employee1'),P('employee2'),P('manager',['manager']),P('hrbp',['hrbp']),P('admin',['admin']),P('reviewer1'),P('reviewer2')];
 for(const p of s.people.filter(p=>p.id.startsWith('employee')))Object.assign(p,{managerId:'manager',hrbpId:'hrbp'});
 s.cycles=[{id:'c11',month:'2026-11',due:'2026-12-07',ruleId:'r1',remindersEnabled:true,calendarConfirmed:true}];
 s.rules=[{id:'r1',type:FORM_TYPE,name:'本地测试规则',weights:{...FORM_TEMPLATE.referenceWeights},collaborationMode:'monthly',collaborationScorer:'reviewers',qualityScorer:'manager_hrbp',bonusEnabled:false}];
 for(const id of ['employee1','employee2']){
  const cases=vals(FORM_TEMPLATE.quality,'');
  s.assessments.push({id:'a-'+id,cycleId:'c11',employeeId:id,employeeName:id,department:'部门'+id,managerId:'manager',hrbpId:'hrbp',status:'active',formVersion:FORM_TYPE,assessmentScope:'hrbp_okr',collaborationMode:'monthly',goalVersion:1,qualitySelfReviewVersion:1,qualityCases:cases,qualitySelfEvaluation:{actorId:id,values:vals(FORM_TEMPLATE.quality,8),reasons:{...cases}},qualityEvaluations:{},hrbpOkrEvaluation:{score:80,actorId:'hrbp'},monthlySubmission:{id:'sub-'+id,status:'submitted'},collaborationReviewerIds:['reviewer1','reviewer2'],collaborationAssignmentVersion:1,monthlyCollaborationEvaluations:{},components:{}});
 }
 const person=id=>s.people.find(p=>p.id===id),form=id=>s.assessments.find(a=>a.employeeId===id);
 return {s,person,form,admin:person('admin')};
}
function published(a,status='published'){
 a.status=status;a.finalScore=80;a.grade='合格';a.publishedAt='2026-12-02T02:00:00Z';a.calculationSnapshot={okr:8,collaboration:8,quality:80,work:80,bonus:0,finalScore:80};
}
function memoryEnv(s){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE workspaces(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL)');
 sql.prepare('INSERT INTO workspaces VALUES(?,?,?,?)').run('company',0,JSON.stringify(s),at.toISOString());
 return {sql,DB:{prepare:q=>({bind:(...args)=>({first:async()=>sql.prepare(q).get(...args)||null,run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})})})}};
}

test('停用、暂缓或移出名单的未发布单不进入进度和责任人待办，读取不修改原填写评分',()=>{
 for(const change of [f=>f.person('employee1').active=false,f=>f.person('employee1').assessmentPaused=true,f=>f.s.rosterExclusions=[{cycleId:'c11',personId:'employee1'}]]){
  const f=fixture();change(f);const before=structuredClone(f.s),r=cycleProgress(f.s,'c11');
  assert.deepEqual(r.rows.map(x=>x.employeeId),['employee2']);assert.equal(r.counts.total,1);assert.equal(r.counts.unfinished,1);
  for(const recipient of ['manager','hrbp','reviewer1','reviewer2'])assert(cyclePendingFor(r,recipient).every(x=>x.assessmentId==='a-employee2'));
  assert.deepEqual(f.s,before);
 }
});

test('停用所有状态均退出当前进度，原已发布归档结果仍可从历史查询与旧汇总读取',()=>{
 for(const status of ['published','archived']){
  const f=fixture();published(f.form('employee2'),status);f.person('employee1').active=false;
  const r=cycleProgress(f.s,'c11');
  assert.equal(r.counts.total,1);assert.equal(r.counts.completed,1);assert.equal(r.counts.unfinished,0);assert.equal(r.allPublished,true);assert.equal(r.allScored,true);
  assert.equal(r.rows[0].employeeId,'employee2');assert.equal(r.rows[0].score,80);assert(JSON.stringify(cycleReportSheets(r)).includes('employee2'));assert(!JSON.stringify(cycleReportSheets(r)).includes('employee1'));
  const sql=new DatabaseSync(':memory:');try{
   const reporting=cycleReporting(sql);reporting.sync(f.s);const version=reporting.status(f.s,'c11').versions[0],frozen=structuredClone(reporting.version(version.id));
   f.person('employee2').active=false;const before=structuredClone(f.s),now=cycleProgress(f.s,'c11');
   assert.equal(now.rows.length,0);assert.equal(now.counts.inactive,2);assert.equal(now.counts.total,0);assert.equal(now.counts.unfinished,0);
   assert.equal(performanceReports(f.s,f.admin).cycles[0].records.find(a=>a.id==='a-employee2').scores.total,80);
   assert.equal(resultHistory(f.s,f.admin).find(a=>a.id==='a-employee2').scores.total,80);
   reporting.sync(f.s);assert.deepEqual(reporting.version(version.id),frozen);assert.deepEqual(f.s,before);
  }finally{sql.close();}
 }
});

test('免考保留导出行但不阻碍当前进度、责任人待办或日报，只有免考时不生成新完成表',()=>{
 const f=fixture();f.form('employee1').moduleParticipation={quality:false,collaboration:false,okr:false};published(f.form('employee2'));
 const r=cycleProgress(f.s,'c11');assert.equal(r.rows.length,2);assert.equal(r.counts.total,1);assert.equal(r.counts.exempt,1);assert.equal(r.allPublished,true);assert.equal(r.allScored,true);
 assert.equal(cyclePendingFor(r,'manager').length,0);
 const digest=JSON.stringify(appMessageCard(f.s,{kind:'cycle_digest',cycleId:'c11',recipientId:'admin',month:'2026-11',date:'2026-12-03'},'https://example.test/performance'));assert(!digest.includes('employee1'));
 f.person('employee2').active=false;const sql=new DatabaseSync(':memory:');try{
  const service=cycleReporting(sql,{clock:()=>new Date('2026-12-03T09:00:00Z')}),onlyExempt=cycleProgress(f.s,'c11');
  assert.equal(onlyExempt.rows.length,1);assert.equal(onlyExempt.counts.total,0);assert.equal(onlyExempt.counts.exempt,1);assert.equal(onlyExempt.allPublished,false);assert.deepEqual(service.adminScheduled(f.s),[]);
  service.sync(f.s);assert.equal(service.status(f.s,'c11').versions.length,0);
 }finally{sql.close();}
});

test('只停用评分负责人时正常员工仍在流程，待办转管理员核对而非隐去员工',()=>{
 const f=fixture();f.person('manager').active=false;
 const r=cycleProgress(f.s,'c11');assert.equal(r.counts.total,2);
 for(const row of r.rows){assert(row.pending.some(x=>x.key==='manager_quality:owner'&&x.role==='admin'));assert(row.pending.some(x=>x.key==='hrbp_quality'&&x.role==='hrbp'));}
 assert.equal(cyclePendingFor(r,'manager').length,0);assert.equal(cyclePendingFor(r,'hrbp').length,2);
});

test('停用后已排队给主管、HRBP和跨部门评分人的当前事件全部作废，恢复账号后原单可继续',()=>{
 const f=fixture(),a=f.form('employee1');
 const events=[
  {id:'manager-old',kind:'manager_submission',recipientId:'manager',submissionId:a.monthlySubmission.id,moduleVersion:0},
  {id:`hrbp_quality:${a.id}:${a.monthlySubmission.id}:0:hrbp`,kind:'hrbp_quality',recipientId:'hrbp',submissionId:a.monthlySubmission.id,qualityRound:0},
  {id:'cross-old',kind:'monthly_collaboration',recipientId:'reviewer1',submissionId:a.monthlySubmission.id,assignmentVersion:1,moduleVersion:0},
  {id:'okr-old',kind:'hrbp_okr',recipientId:'hrbp'}
 ].map(e=>({...e,assessmentId:a.id}));
 delete a.hrbpOkrEvaluation;
 for(const e of events)assert.equal(eventCurrent(f.s,e),true,e.kind);
 const original=structuredClone(a);f.person('employee1').active=false;
 for(const e of events)assert.equal(eventCurrent(f.s,e),false,e.kind);
 const beforeEvents=f.s.notificationEvents;addMessageEvent(f.s,{id:'do-not-queue',kind:'manager_submission',assessmentId:a.id,recipientId:'manager'});assert.equal(f.s.notificationEvents,beforeEvents);
 f.person('employee1').active=true;
 for(const e of events)assert.equal(eventCurrent(f.s,e),true,e.kind);
 assert.deepEqual(a,original);
});

test('一键及单独催办均排除停用目标，旧单人/批量催办事件只保留有效员工事项',()=>{
 const f=fixture(),a=f.form('employee1');
 f.person('employee1').active=false;
 const plan=scoringNudgePlan(f.s,f.admin,'c11','company',cfg,[],at,'quality');
 assert.equal(plan.pendingForms,1);assert(plan.eligible.every(x=>x.items.every(i=>i.assessmentId==='a-employee2')));
 assert.equal(eventCurrent(f.s,{kind:'manual_nudge_quality',cycleId:'c11',assessmentId:a.id,assessmentIds:[a.id],recipientId:'manager'}),false);
 assert(scoringNudgeItems(f.s,'c11','manager','manual_nudge_quality').every(i=>i.assessmentId==='a-employee2'));
 const mixed={kind:'manual_nudge_quality',cycleId:'c11',month:'2026-11',assessmentId:a.id,assessmentIds:[a.id,'a-employee2'],recipientId:'manager'};
 assert.equal(eventCurrent(f.s,mixed),true);const card=JSON.stringify(appMessageCard(f.s,mixed,'https://example.test/performance'));assert(card.includes('employee2'));assert(!card.includes('employee1'));
 assert.equal(eventCurrent(f.s,{kind:'manual_nudge_person',cycleId:'c11',assessmentId:a.id,recipientId:'manager'}),false);
 const before=structuredClone(f.s);assert.throws(()=>personNudgePlan(f.s,f.admin,'c11',a.id,'company',cfg,[],at),e=>e.status===409&&/停用/.test(e.message));assert.deepEqual(f.s,before);
 for(const row of f.s.assessments)delete row.monthlySubmission;
 assert.deepEqual(manualNudgePlan(f.s,f.admin,'c11','company',cfg,[],at).eligible.map(x=>x.employeeId),['employee2']);
});

test('旧月度提醒和17点日报按有效目标重算：全停用月份无待办、不发完成表或日报',()=>{
 const f=fixture();for(const id of ['employee1','employee2'])f.person(id).active=false;
 const s=structuredClone(f.s),sql=new DatabaseSync(':memory:');try{
  const service=cycleReporting(sql,{clock:()=>new Date('2026-12-03T09:00:00Z')});
  assert.equal(cycleProgress(f.s,'c11').counts.total,0);assert.deepEqual(monthlyRecipients(f.s,{assessmentMonth:'2026-11',stage:{day:4}}),[]);
  assert.deepEqual(service.scheduled(f.s),[]);assert.deepEqual(service.adminScheduled(f.s),[]);service.sync(f.s);assert.equal(service.status(f.s,'c11').versions.length,0);
  assert.equal(eventCurrent(f.s,{kind:'monthly',cycleId:'c11',recipientId:'manager'}),false);
  assert.equal(eventCurrent(f.s,{kind:'cycle_digest',workspaceId:'company',policyId:ADMIN_DIGEST_POLICY_ID,cycleId:'c11',recipientId:'admin'}),false);
  assert.deepEqual(f.s,s);
 }finally{sql.close();}
});

test('汇总版本指纹忽略停用未发布单的变化，恢复账号时原单重新进入有效范围',()=>{
 const f=fixture();published(f.form('employee2'));f.person('employee1').active=false;
 const first=reportSignature(f.s,'c11','complete');f.form('employee1').hrbpOkrEvaluation.score=35;assert.equal(reportSignature(f.s,'c11','complete'),first);
 f.person('employee1').active=true;assert.notEqual(reportSignature(f.s,'c11','complete'),first);assert.equal(cycleProgress(f.s,'c11').counts.total,2);assert.equal(cycleProgress(f.s,'c11').allPublished,false);
});

test('真正出队前再次复核停用状态：已有待发卡片取消，不调用飞书客户端',async()=>{
 const f=fixture(),a=f.form('employee1');f.person('employee1').active=false;f.person('employee2').active=false;
 const env=memoryEnv(f.s),calls=[],svc=applicationMessaging(env.sql,{env,appId:'fake',base:'https://example.test/performance',clock:()=>at,client:{async send(...args){calls.push(args);return 'om_fake';}}});
 try{
  svc.save({configRevision:0,...cfg},'admin');
  const e={id:'queued-before-disable',kind:'manager_submission',assessmentId:a.id,recipientId:'manager',submissionId:a.monthlySubmission.id,moduleVersion:0};
  env.sql.prepare('INSERT INTO app_message_outbox(id,workspace_id,kind,recipient_id,recipient_open_id,payload,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(e.id,'company',e.kind,e.recipientId,'ou_manager',JSON.stringify(e),'queued',at.toISOString(),at.toISOString());
  await svc.flush();assert.equal(calls.length,0);assert.equal(env.sql.prepare('SELECT status FROM app_message_outbox WHERE id=?').get(e.id).status,'cancelled');
 }finally{env.sql.close();}
});
