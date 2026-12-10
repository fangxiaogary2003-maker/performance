import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {emptyState,demoState,mutate,api,readStore,writeStore} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {adapters} from '../local/adapter.mjs';
import {applicationMessaging} from '../local/application-messaging.mjs';
import {manualNudgePlan} from '../lib/manual-nudges.mjs';
import {eventCurrent,appMessageCard} from '../lib/app-events.mjs';
function fixture(){const s=emptyState();s.people=demoState().people;for(const p of s.people)p.feishuOpenId='ou_'+p.id;enableHrbpOkr(s);const h=s.people.find(p=>p.id==='chen');mutate(s,h,'openCycle',{month:'2026-11'});return {s,h,e:s.people[0],c:s.cycles[0],config:{workflowEnabled:true,formalLaunchDate:'2026-12-01'}};}
test('仅催促当月有效未提交员工，排除已提交、已发布、停用及暂缓员工，不向评分人催促',()=>{const f=fixture(),now=new Date('2026-12-01T02:00:00Z'),plan=()=>manualNudgePlan(f.s,f.h,f.c.id,'company',f.config,[],now);assert.equal(plan().eligible.length,2);f.s.assessments[0].monthlySubmission={status:'submitted'};assert.deepEqual(plan().eligible.map(p=>p.employeeId),['he']);f.s.people.find(p=>p.id==='he').assessmentPaused=true;assert.equal(plan().eligible.length,0);});
test('非管理员拒绝，未到正式启用日期不发送，试跑可即时发送，缺绑定或关闭推送均排除',()=>{const f=fixture(),now=new Date('2026-11-24T02:00:00Z');assert.throws(()=>manualNudgePlan(f.s,f.e,f.c.id,'company',f.config,[],now),/管理员/);assert.equal(manualNudgePlan(f.s,f.h,f.c.id,'company',f.config,[],now).eligible.length,0);f.s.pilotWorkspace={active:true};assert.equal(manualNudgePlan(f.s,f.h,f.c.id,'pilot-demo',f.config,[],now).eligible.length,2);delete f.e.feishuOpenId;assert.equal(manualNudgePlan(f.s,f.h,f.c.id,'pilot-demo',f.config,[],now).eligible.length,1);assert.equal(manualNudgePlan(f.s,f.h,f.c.id,'pilot-demo',{workflowEnabled:false},[],now).eligible.length,0);});
test('发送时再次检查已提交状态，卡片不带填写正文，保留月份和工作区链接',()=>{const f=fixture(),a=f.s.assessments[0],e={kind:'manual_nudge',assessmentId:a.id,recipientId:a.employeeId,cycleId:a.cycleId,month:'2026-11'};assert(eventCurrent(f.s,e));const card=appMessageCard(f.s,e,'https://example.test/performance/?pilot=pilot-demo'),url=new URL(card.elements[1].actions[0].url);assert.equal(url.searchParams.get('pilot'),'pilot-demo');assert.equal(url.searchParams.get('month'),'2026-11');assert(JSON.stringify(card).includes('填写催促'));a.monthlySubmission={status:'submitted'};assert(!eventCurrent(f.s,e));});
test('API预览不发送、确认后定向发送，连续点击及跨30分钟边界不会重复，旧版本与普通员工拒绝',async(t)=>{t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-01T02:29:58Z')});const f=fixture(),env=await adapters(resolve('work/nudge-'+crypto.randomUUID()));let now=new Date('2026-12-01T02:29:58Z');const calls=[],client={async send(id,card){calls.push({id,card});return 'om_'+calls.length;}};const service=applicationMessaging(env.sql,{env,client,base:'https://example.test/performance',appId:'fake',clock:()=>now});service.save({configRevision:0,workflowEnabled:true,monthlyEnabled:false,adminDigestEnabled:false,hour:9,formalLaunchDate:'2026-12-01'},'chen');env.APP_MESSAGING={...service,kick(){}};try{let initial=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',initial.revision,f.s);const get=actor=>api(new Request('https://example.test/api/cycle-reports/nudge-preview?cycleId='+f.c.id),env,{key:'company',userId:actor,demo:false}),post=async(actor='chen',revision=null)=>{const row=await readStore(env.DB,'company',false);return api(new Request('https://example.test/api/cycle-reports/nudge',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({revision:revision??row.revision,cycleId:f.c.id})}),env,{key:'company',userId:actor,demo:false});};assert.equal((await get('lin')).status,403);assert.equal((await get('chen')).status,200);assert.equal(calls.length,0);assert.equal((await post('lin')).status,403);assert.equal((await post('chen',-1)).status,409);const response=await post();assert.equal(response.status,200);assert.equal((await response.json()).requested,2);assert.equal(calls.length,2);assert(calls.every(c=>['ou_lin','ou_he'].includes(c.id)));now=new Date('2026-12-01T02:30:01Z');assert.equal((await (await post()).json()).requested,0);assert.equal(calls.length,2);const row=await readStore(env.DB,'company',false);row.state.assessments[0].monthlySubmission={status:'submitted'};await writeStore(env.DB,'company',row.revision,row.state);now=new Date('2026-12-01T03:00:00Z');assert.equal((await (await post()).json()).requested,1);assert.equal(calls.at(-1).id,'ou_he');}finally{env.sql.close();}});

test('单独催办：HRBP只能催办自己负责的员工，催办发给该员工当前环节的责任人；进度汇总只含管辖员工',async()=>{
 const {personNudgePlan}=await import('../lib/manual-nudges.mjs');const {scopedProgress,cycleProgress}=await import('../lib/cycle-progress.mjs');
 const f=fixture(),now=new Date('2026-12-03T02:00:00Z'),cfg={workflowEnabled:true};
 const a=f.s.assessments[0],other=f.s.assessments.find(x=>x.hrbpId!==a.hrbpId);
 const hr=f.s.people.find(p=>p.id===a.hrbpId);hr.roles=[...new Set([...hr.roles,'hrbp'])];hr.roles=hr.roles.filter(r=>r!=='admin');
 const plan=personNudgePlan(f.s,hr,a.cycleId,a.id,'company',cfg,[],now);
 assert.equal(plan.employee,a.employeeName);assert.deepEqual(plan.eligible.map(p=>p.recipientId),[a.employeeId]);assert.equal(plan.eligible[0].relation,'员工本人');
 if(other)assert.throws(()=>personNudgePlan(f.s,hr,other.cycleId,other.id,'company',cfg,[],now),/负责的员工/);
 assert.throws(()=>personNudgePlan(f.s,f.e.id===a.employeeId?f.e:f.s.people.find(p=>p.id===a.employeeId),a.cycleId,a.id,'company',cfg,[],now),/负责的员工/);
 const e={kind:'manual_nudge_person',cycleId:a.cycleId,month:'2026-11',assessmentId:a.id,recipientId:a.employeeId,requestedBy:hr.id};
 assert(eventCurrent(f.s,e));const card=JSON.stringify(appMessageCard(f.s,e,'https://example.test/performance'));assert(card.includes('考核催办'));assert(card.includes(hr.name));
 (f.s.notificationEvents||=[]).push({...e,at:'2026-12-03T01:55:00Z'});assert.equal(personNudgePlan(f.s,hr,a.cycleId,a.id,'company',cfg,[],now).skipped.find(p=>p.recipientId===a.employeeId).reason,'30分钟内已催办，请稍后再试');
 a.monthlySubmission={status:'submitted'};assert(!eventCurrent(f.s,e));
 const full=cycleProgress(f.s,a.cycleId),mine=scopedProgress(full,r=>f.s.assessments.find(x=>x.id===r.id)?.hrbpId===hr.id);
 assert(mine.rows.every(r=>f.s.assessments.find(x=>x.id===r.id).hrbpId===hr.id));assert.equal(mine.counts.total,mine.rows.length);assert.deepEqual(mine.globalIssues,[]);
});

test('HRBP接口：进度汇总只返回管辖员工；单独催办经飞书卡片发给责任人，催办他人员工被拒绝',async(t)=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-03T02:00:00Z')});
 const f=fixture(),lin=f.s.assessments.find(a=>a.employeeId==='lin'),he=f.s.assessments.find(a=>a.employeeId==='he'),xu=f.s.people.find(p=>p.id==='xu');
 xu.roles=[...new Set([...(xu.roles||[]),'hrbp'])].filter(r=>r!=='admin');lin.hrbpId='xu';he.hrbpId='chen';
 const env=await adapters(resolve('work/person-nudge-'+crypto.randomUUID())),calls=[],client={async send(id,card){calls.push({id,card});return 'om_'+calls.length;}};
 const service=applicationMessaging(env.sql,{env,client,base:'https://example.test/performance',appId:'fake',clock:()=>new Date('2026-12-03T02:00:00Z')});service.save({configRevision:0,workflowEnabled:true,monthlyEnabled:false,adminDigestEnabled:false,hour:9},'chen');env.APP_MESSAGING={...service,kick(){}};
 try{const row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,f.s);calls.length=0;
  const get=(who,path)=>api(new Request('https://example.test/api/'+path),env,{key:'company',userId:who,demo:false});
  const post=async(who,path,body)=>{const {revision}=await readStore(env.DB,'company',false);return api(new Request('https://example.test/api/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...body,revision})}),env,{key:'company',userId:who,demo:false});};
  let r=await get('xu','cycle-reports?cycleId='+f.c.id),x=await r.json();assert.equal(r.status,200,x.error);assert.equal(x.scope,'hrbp');assert.deepEqual(x.progress.rows.map(r=>r.employeeId),['lin']);assert.deepEqual(x.versions,[]);
  r=await get('chen','cycle-reports?cycleId='+f.c.id);x=await r.json();assert.equal(x.scope,'company');assert(x.progress.rows.length>=2);
  assert.equal((await get('lin','cycle-reports?cycleId='+f.c.id)).status,403);
  r=await post('xu','cycle-reports/nudge-person',{cycleId:f.c.id,assessmentId:he.id});assert.equal(r.status,403);
  r=await post('xu','cycle-reports/nudge-person',{cycleId:f.c.id,assessmentId:lin.id});x=await r.json();assert.equal(r.status,200,x.error);assert.equal(x.requested,1);
  const nudges=calls.filter(c=>JSON.stringify(c.card).includes('考核催办'));assert.deepEqual(nudges.map(c=>c.id),['ou_lin']);
  const s=(await readStore(env.DB,'company',false)).state;assert(s.audit.some(a=>a.action==='单独催办员工考核流程'&&a.actorId==='xu'));
  r=await post('xu','cycle-reports/nudge-person',{cycleId:f.c.id,assessmentId:lin.id});x=await r.json();assert.equal(x.requested,0);
 }finally{service.close?.();}
});
