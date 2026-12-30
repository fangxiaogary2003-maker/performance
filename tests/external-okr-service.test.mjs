import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {externalOkrService,EXTERNAL_OKR_SOURCE} from '../local/external-okr-service.mjs';
import {EXTERNAL_OKR_FIELD_IDS} from '../lib/external-okr-parser.mjs';
import {emptyState,readStore,writeStore} from '../lib/performance.mjs';

const fields=Object.entries(EXTERNAL_OKR_FIELD_IDS).map(([name,field_id])=>({field_id,field_name:name}));
const formula=n=>({type:2,value:[n]});
const row=(id='rec_one',openId='ou_employee')=>({record_id:id,fields:{owner:[{id:openId,name:'测试客服'}],period:{type:1,value:[{type:'text',text:'2026年11月'}]},periodSelect:'2026年11月',weight:1,score:formula(85),timeliness:8,quality:9,excluded:false,pending:false,recordType:'月度考核',scope:formula(1)}});
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
async function fixture({demo=false,when='2026-12-10T01:00:00Z',applySnapshot,confirmRecord,unlockRecord,sourceConfig,snapshotReader}={}){
 const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE workspaces(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL)');
 const DB={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)||null;},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}};}};}};}};
 const env={DB},s=emptyState();s.people=[{id:'admin',name:'管理员',roles:['admin'],active:true},{id:'employee',name:'客服',roles:[],active:true,departmentId:EXTERNAL_OKR_SOURCE.departmentId}];s.assessments=[{id:'assessment',employeeId:'employee',hrbpOkrEvaluation:{score:99},status:'active',departmentId:EXTERNAL_OKR_SOURCE.departmentId}];
 const initial=await readStore(DB,'company',false);await writeStore(DB,'company',initial.revision,s);
 let date=new Date(when),failure=false,version=85,recordPages=1,fieldPages=1,duplicatePage=false,recordsHook=null;
 const calls=[];
 const transport=async(url,options)=>{
  const parsed=new URL(url),body=options.body?JSON.parse(options.body):null;calls.push({url:parsed,body,method:options.method});
  if(parsed.hostname==='accounts.feishu.cn')return response({code:0,access_token:'PRIVATE_TEST_TOKEN',expires_in:7200});
  if(failure)return response({code:99991672,msg:'must not echo arbitrary upstream text PRIVATE_TEST_TOKEN'},403);
  if(parsed.pathname.endsWith('/fields')){
   const page=parsed.searchParams.get('page_token');
   return response({code:0,data:{items:fieldPages>1?(page?fields.slice(5):fields.slice(0,5)):fields,has_more:fieldPages>1&&!page,...(!page&&fieldPages>1?{page_token:'fields-2'}:{})}});
  }
  if(parsed.pathname.endsWith('/records/search')){
   if(recordsHook)await recordsHook();
   const page=parsed.searchParams.get('page_token'),r=row(page?'rec_two':'rec_one',page?'ou_other':'ou_employee');r.fields.score=formula(version);r.fields.timeliness=version/10;r.fields.quality=version/10;
   return response({code:0,data:{items:[r],has_more:recordPages>1&&(!page||duplicatePage),...(recordPages>1&&(!page||duplicatePage)?{page_token:'records-2'}:{})}});
  }
  throw new Error('unexpected request');
 };
 const apply=applySnapshot||((state,snapshot)=>{let updated=0;for(const entry of snapshot.entries){const a=state.assessments[0];if(a.externalOkr?.fingerprint!==entry.fingerprint&&entry.openId==='ou_employee'){a.externalOkr={...entry,sourceId:snapshot.sourceId};updated++;}}return {changed:!!updated,updated};});
 const service=externalOkrService(sql,{env,appId:'cli_test',appSecret:'PRIVATE_TEST_SECRET',demo,clock:()=>date,fetch:transport,sourceConfig,snapshotReader,applySnapshot:apply,confirmRecord:confirmRecord||((state,actor,assessment,{fingerprint})=>{assert.equal(assessment.externalOkr.fingerprint,fingerprint);assessment.confirmedBy=actor.id;}),unlockRecord:unlockRecord||((state,actor,assessment,{reason})=>{assessment.reason=reason;delete assessment.confirmedBy;})});
 return {sql,DB,service,calls,close:()=>sql.close(),time:value=>date=new Date(value),fail:value=>failure=value,version:value=>version=value,onRecords:hook=>recordsHook=hook,pagination:(f,r,duplicate=false)=>{fieldPages=f;recordPages=r;duplicatePage=duplicate;},read:()=>readStore(DB,'company',false),async mutate(fn){const {state,revision}=await readStore(DB,'company',false);fn(state);await writeStore(DB,'company',revision,state);}};
}
test('新接入默认关闭，只有有效管理员可显式启用；状态不暴露凭证',async()=>{
 const f=await fixture();try{
  assert.equal(f.service.status().enabled,false);assert.equal((await f.service.tick()).reason,'disabled');
  await assert.rejects(()=>f.service.enable('employee'),/仅系统管理员/);assert.equal(f.calls.length,0);
  await f.service.enable('admin');assert.equal(f.service.status().enabled,true);assert.equal(f.service.status().config.departmentId,EXTERNAL_OKR_SOURCE.departmentId);
  const value=JSON.stringify(f.service.status());assert(!value.includes('PRIVATE_TEST_SECRET'));assert(!value.includes('PRIVATE_TEST_TOKEN'));
 }finally{f.close();}
});
test('完整读取字段与所有月份分页，隐藏字段也投影，更新仅写正式工作区且保留原HRBP记录',async()=>{
 const f=await fixture();try{
  f.pagination(2,2);await f.service.enable('admin');const before=await f.read(),result=await f.service.sync({force:true,actorId:'admin'}),after=await f.read();
  assert.equal(result.summary.entries,2);assert.equal(after.revision,before.revision+1);assert.equal(after.state.assessments[0].externalOkr.score,85);assert.equal(after.state.assessments[0].hrbpOkrEvaluation.score,99);
  const requests=f.calls.filter(c=>c.url.pathname.endsWith('/records/search'));assert.equal(requests.length,2);assert(requests.every(c=>!Object.hasOwn(c.body,'view_id')&&c.body.field_names.includes('timeliness')));assert.equal(requests[1].url.searchParams.get('page_token'),'records-2');
  const firstRevision=after.revision;await f.service.sync({force:true});assert.equal((await f.read()).revision,firstRevision);
 }finally{f.close();}
});
test('北京时间9点后每天成功一次，失败15分钟后重试，重启保留当天成功状态',async()=>{
 const f=await fixture({when:'2026-12-10T00:59:00Z'});try{
  await f.service.enable('admin');assert.equal((await f.service.tick()).reason,'not_due');assert.equal(f.calls.length,0);
  f.time('2026-12-10T01:00:00Z');f.fail(true);assert((await f.service.tick()).failed);const count=f.calls.length;
  f.time('2026-12-10T01:14:59Z');assert.equal((await f.service.tick()).reason,'retry_wait');assert.equal(f.calls.length,count);
  f.time('2026-12-10T01:15:00Z');f.fail(false);await f.service.tick();assert.equal(f.service.status().lastSuccessDate,'2026-12-10');
  const after=f.calls.length;await f.service.tick();assert.equal(f.calls.length,after);
  const restarted=externalOkrService(f.sql,{env:{DB:f.DB},clock:()=>new Date('2026-12-10T05:00:00Z')});assert.equal(restarted.status().lastSuccessDate,'2026-12-10');assert.equal((await restarted.tick()).reason,'not_due');
  f.time('2026-12-11T01:00:00Z');await f.service.tick();assert(f.calls.length>after);
 }finally{f.close();}
});
test('上游权限错误或分页重复完全不写入，也不返回接口响应中的敏感文本',async()=>{
 const f=await fixture();try{
  await f.service.enable('admin');const before=await f.read();f.fail(true);await assert.rejects(()=>f.service.sync({force:true}),/99991672/);assert.equal((await f.read()).revision,before.revision);assert(!JSON.stringify(f.service.status()).includes('PRIVATE_TEST_TOKEN'));
  f.fail(false);f.pagination(1,2,true);await assert.rejects(()=>f.service.sync({force:true}),/分页异常/);assert.equal((await f.read()).revision,before.revision);
 }finally{f.close();}
});
test('确认必须先重新取源；来源已变化时拒绝旧指纹，管理员停用后不能确认或解锁',async()=>{
 const f=await fixture();try{
  await f.service.enable('admin');await f.service.sync({force:true});const digest=(await f.read()).state.assessments[0].externalOkr.fingerprint;
  f.version(90);await assert.rejects(()=>f.service.confirm('admin','assessment',digest));assert.equal((await f.read()).state.assessments[0].confirmedBy,undefined);
  const current=(await f.read()).state.assessments[0].externalOkr.fingerprint;await f.service.confirm('admin','assessment',current);assert.equal((await f.read()).state.assessments[0].confirmedBy,'admin');
  await f.service.unlock('admin','assessment','重新核对');assert.equal((await f.read()).state.assessments[0].reason,'重新核对');
  await f.mutate(s=>s.people[0].active=false);await assert.rejects(()=>f.service.confirm('admin','assessment',current),/停用/);await assert.rejects(()=>f.service.unlock('admin','assessment','核对'),/停用/);
 }finally{f.close();}
});
test('演示模式不连接真实数据，试点工作区不能确认正式来源',async()=>{
 const f=await fixture({demo:true});try{await assert.rejects(()=>f.service.enable('admin'),/演示/);await assert.rejects(()=>f.service.sync({force:true}),/演示/);assert.equal(f.calls.length,0);}finally{f.close();}
 const p=await fixture();try{await p.mutate(s=>s.pilotWorkspace={active:true});await assert.rejects(()=>p.service.enable('admin'),/正式公司工作区/);assert.equal(p.calls.length,0);}finally{p.close();}
});
test('同步期间并发修改触发CAS重读，保留新写入并只用同一个完整来源快照重试',async()=>{
 let f,retried=false,applied=0;
 f=await fixture({async applySnapshot(s,snapshot){
  applied++;
  if(!retried){retried=true;await f.mutate(latest=>latest.assessments[0].concurrentNote='刚刚保存的员工填报');}
  s.assessments[0].externalOkr=snapshot.entries[0];return {changed:true,updated:1};
 }});
 try{await f.service.enable('admin');await f.service.sync({force:true});const latest=await f.read();assert.equal(applied,2);assert.equal(latest.state.assessments[0].concurrentNote,'刚刚保存的员工填报');assert.equal(latest.state.assessments[0].externalOkr.score,85);assert.equal(f.calls.filter(c=>c.url.pathname.endsWith('/records/search')).length,1);}finally{f.close();}
});
test('手动同步在取源结束后再次校验当前管理员权限，停用后不落库',async()=>{
 const f=await fixture();try{
  await f.service.enable('admin');const before=await f.read();f.onRecords(()=>f.mutate(s=>s.people[0].active=false));
  await assert.rejects(()=>f.service.sync({force:true,actorId:'admin'}),/停用/);const latest=await f.read();assert.equal(latest.revision,before.revision+1);assert.equal(latest.state.assessments[0].externalOkr,undefined);
 }finally{f.close();}
});
test('确认与解锁同时校验当前员工和本月考核的客服部门，防止调出部门后确认旧分',async()=>{
 for(const target of ['employee','assessment']){
  const f=await fixture();try{
   await f.service.enable('admin');await f.service.sync({force:true});const digest=(await f.read()).state.assessments[0].externalOkr.fingerprint;
   await f.mutate(s=>{(target==='employee'?s.people[1]:s.assessments[0]).departmentId='another-department';});
   await assert.rejects(()=>f.service.confirm('admin','assessment',digest),/部门范围/);
   await assert.rejects(()=>f.service.unlock('admin','assessment','核对部门'),/部门范围/);
   assert.equal((await f.read()).state.assessments[0].confirmedBy,undefined);
  }finally{f.close();}
 }
});

test('针对单张表手动同步在读取前及CAS前核对来源，绑定变化不写旧源快照',async()=>{
 const f=await fixture();try{
  await f.service.enable('admin');await f.service.sync({force:true});
  const count=f.calls.length;
  await assert.rejects(()=>f.service.sync({force:true,actorId:'admin',assessmentId:'missing'}),/不存在/);assert.equal(f.calls.length,count);
  f.version(90);f.onRecords(()=>f.mutate(s=>s.assessments[0].externalOkr.sourceId='another-source'));
  await assert.rejects(()=>f.service.sync({force:true,actorId:'admin',assessmentId:'assessment'}),/未绑定当前/);
  const {state}=await f.read();assert.equal(state.assessments[0].externalOkr.sourceId,'another-source');assert.equal(state.assessments[0].externalOkr.score,85);
 }finally{f.close();}
});

test('新来源没有读取器时拒绝同步，不继承客服表字段、视图或部门；独立读取器不经旧接口',async()=>{
 const sourceConfig={sourceId:'new-source',sourceName:'独立来源',appToken:'new-base',tableId:'new-table',departmentId:'new-department'};
 const missing=await fixture({sourceConfig});try{
  const config=missing.service.status().config;assert.equal(config.viewId,undefined);assert.equal(config.departmentPath,undefined);
  await missing.service.enable('admin');await assert.rejects(()=>missing.service.sync({force:true}),/独立读取规则/);assert.equal(missing.calls.length,0);
 }finally{missing.close();}
 let read=0;
 const custom=await fixture({sourceConfig,snapshotReader:async({source,renewLock,clock})=>{read++;renewLock();assert.equal(source.viewId,undefined);return {sourceId:source.sourceId,entries:[],fetchedAt:clock().toISOString(),recordCount:0,excludedRecordCount:0};}});
 try{await custom.service.enable('admin');await custom.service.sync({force:true});assert.equal(read,1);assert.equal(custom.calls.length,0);}finally{custom.close();}
});

test('自动发现绑定仅在整源成功后持久化，重新创建服务仍沿用稳定月份字段ID',async()=>{
 const binding={tableId:'tbl_january',month:'2027-01',fieldIds:{owner:'fld_owner',period:'fld_period'}};
 let read=0;
 const sourceConfig={sourceId:'discovery-test',appToken:'test',tableId:'test',departmentId:'test'};
 const f=await fixture({sourceConfig,snapshotReader:async({previousBindings,source,clock})=>{assert.deepEqual(previousBindings,read++===0?[]:[binding]);return {sourceId:source.sourceId,entries:[],fetchedAt:clock().toISOString(),discoveredBindings:[binding],discoveryWarnings:[],tables:[]};}});
 try{
  await f.service.enable('admin');await f.service.sync({force:true});assert.deepEqual(f.service.status().discoveredBindings,[binding]);
  const restarted=externalOkrService(f.sql,{env:{DB:f.DB},sourceConfig,snapshotReader:async({previousBindings,source,clock})=>{assert.deepEqual(previousBindings,[binding]);return {sourceId:source.sourceId,entries:[],fetchedAt:clock().toISOString(),discoveredBindings:[{...binding,month:'2027-02'}]};},applySnapshot(){throw Error('simulated CAS business failure');}});
  await assert.rejects(()=>restarted.sync({force:true}),/simulated/);assert.deepEqual(restarted.status().discoveredBindings,[binding]);
  await f.service.sync({force:true});assert.equal(read,2);
 }finally{f.close();}
});

test('保持联动的固定来源约15分钟读取，不受当天已成功限制，失败后退避',async()=>{
 const f=await fixture({sourceConfig:{...EXTERNAL_OKR_SOURCE,refreshMinutes:15}});
 try{
  await f.service.enable('admin');await f.service.tick();const n=f.calls.length;assert(n>0);
  f.time('2026-12-10T01:14:59Z');assert.equal((await f.service.tick()).reason,'not_due');assert.equal(f.calls.length,n);
  f.time('2026-12-10T01:15:00Z');f.fail(true);assert.equal((await f.service.tick()).failed,true);
  f.time('2026-12-10T01:29:59Z');assert.equal((await f.service.tick()).reason,'retry_wait');
  f.time('2026-12-10T01:30:00Z');f.fail(false);f.version(90);await f.service.tick();
  assert.equal(f.service.status().lastSuccessAt,'2026-12-10T01:30:00.000Z');
 }finally{f.close();}
});
