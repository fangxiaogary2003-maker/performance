import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {externalOkrRegistry} from '../local/external-okr-registry.mjs';
import {EXTERNAL_OKR_SOURCE} from '../local/external-okr-service.mjs';
import {EXTERNAL_OKR_FIELD_IDS} from '../lib/external-okr-parser.mjs';
import {applyExternalOkrSnapshot,confirmExternalOkr,reopenExternalOkr} from '../lib/external-okr.mjs';
import {emptyState,readStore,writeStore,api} from '../lib/performance.mjs';

// Both fixtures deliberately use the known CSR schema. They prove coordinator
// isolation, without making assumptions about the separately configured IP schema.
const sources=[
 {...EXTERNAL_OKR_SOURCE,appToken:'test_customer_base',tableId:'tbl_test_customer',viewId:'vew_test_customer',departmentId:'department-customer',departmentPath:'测试中心 > 客服组',sourceUrl:'https://example.test/customer'},
 {...EXTERNAL_OKR_SOURCE,schemaProfile:'customer-service-tasks',sourceId:'intellectual-property-okr-test',sourceName:'知识产权测试表',appToken:'test_ip_base',tableId:'tbl_test_ip',viewId:'vew_test_ip',departmentId:'department-ip',departmentPath:'测试中心 > 知识产权部',sourceUrl:'https://example.test/ip'}
];
const fields=Object.entries(EXTERNAL_OKR_FIELD_IDS).map(([field_name,field_id])=>({field_id,field_name}));
const response=data=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};

async function fixture({beforeApply}={}){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE workspaces(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL)');
 const DB={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)||null;},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}};}};}};}};
 const state=emptyState();state.cycles=[{id:'cycle',month:'2026-11'}];
 state.people=[{id:'admin',name:'管理员',roles:['admin'],active:true},...sources.map((source,i)=>({id:'employee-'+i,name:'同名测试员工',roles:[],active:true,dept:source.departmentPath.split(' > ').at(-1),departmentId:source.departmentId,departmentPath:source.departmentPath,feishuOpenId:'ou_test_employee_'+i})),{id:'unrelated',name:'其他员工',roles:[],active:true}];
 state.assessments=sources.map((source,i)=>({id:'assessment-'+i,employeeId:'employee-'+i,employeeName:'同名测试员工',cycleId:'cycle',status:'active',assessmentScope:'hrbp_okr',collaborationMode:'monthly',departmentId:source.departmentId,departmentPath:source.departmentPath,hrbpOkrEvaluation:{actorId:'original-hrbp',score:63+i},qualityEvaluations:{manager:{values:{initiative:8}}}}));
 const initial=await readStore(DB,'company',false);await writeStore(DB,'company',initial.revision,state);
 let date=new Date('2026-12-11T01:00:00Z'),recordsHook=null;
 const scores=[88,92],calls=[],applied=new Map();
 const transport=async(url,options)=>{
  const parsed=new URL(url),body=options.body?JSON.parse(options.body):null;
  calls.push({path:parsed.pathname,body});
  if(parsed.hostname==='accounts.feishu.cn')return response({code:0,access_token:'TEST_ONLY_TOKEN',expires_in:7200});
  assert.equal(parsed.hostname,'open.feishu.cn');
  const i=sources.findIndex(source=>parsed.pathname.includes('/apps/'+source.appToken+'/tables/'+source.tableId+'/'));
  assert.notEqual(i,-1,'请求必须使用该来源自己的base和table');
  if(parsed.pathname.endsWith('/fields'))return response({code:0,data:{items:fields,has_more:false}});
  assert(parsed.pathname.endsWith('/records/search'));
  assert.equal(body.view_id,sources[i].viewId,'不能沿用其他来源视图');
  assert(body.field_names.includes('score'));
  if(recordsHook)await recordsHook(i);
  // A stray other-department row cannot cause cross-department binding.
  const items=[0,1].map(owner=>{const score=owner===i?scores[i]:12;return {record_id:'record-'+i+'-'+owner,fields:{owner:[{id:'ou_test_employee_'+owner,name:'同名测试员工'}],period:{type:1,value:[{type:'text',text:'2026年11月'}]},periodSelect:'2026年11月',weight:1,score:{type:2,value:[score]},timeliness:score/10,quality:score/10,excluded:false,pending:false,recordType:'月度考核',scope:{type:2,value:[1]}}};});
  return response({code:0,data:{items,has_more:false}});
 };
 const registry=externalOkrRegistry(sql,{env:{DB},sources,appId:'test-app',appSecret:'TEST_ONLY_SECRET',clock:()=>date,fetch:transport,async applySnapshot(s,snapshot,config,at){applied.set(config.sourceId,(applied.get(config.sourceId)||0)+1);if(beforeApply)await beforeApply(s,snapshot,config);return applyExternalOkrSnapshot(s,snapshot,config,at);},confirmRecord:confirmExternalOkr,unlockRecord:reopenExternalOkr});
 const change=async fn=>{const {state,revision}=await readStore(DB,'company',false);fn(state);await writeStore(DB,'company',revision,state);};
 return {sql,DB,registry,scores,calls,applied,change,read:async()=>(await readStore(DB,'company',false)).state,onRecords:fn=>recordsHook=fn,time:value=>date=new Date(value),enable:async()=>{for(const source of sources)await registry.forSource(source.sourceId).enable('admin');},close:()=>sql.close()};
}

test('真实双来源独立启用、按自己的表和视图读取，同名和其他部门记录不串单',async()=>{
 const f=await fixture();try{
  await f.registry.forSource(sources[0].sourceId).enable('admin');
  const first=await f.registry.tick();assert.equal(first.sources[1].reason,'disabled');
  let state=await f.read();assert.equal(state.assessments[0].externalOkr.score,88);assert.equal(state.assessments[1].externalOkr,undefined);
  const customerBefore=structuredClone(state.assessments[0]);
  await f.registry.forSource(sources[1].sourceId).enable('admin');
  const second=await f.registry.tick();assert.equal(second.sources[0].reason,'not_due');
  state=await f.read();assert.deepEqual(state.assessments[0],customerBefore);assert.equal(state.assessments[1].externalOkr.score,92);
  assert.deepEqual(state.assessments.map(a=>a.externalOkr.sourceId),sources.map(source=>source.sourceId));
  assert.deepEqual(state.assessments.map(a=>a.hrbpOkrEvaluation.score),[63,64]);
  assert(f.registry.status().sources.every(source=>source.lastSuccessDate==='2026-12-11'));
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM external_okr_settings').get().n,2);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM external_okr_sync_state').get().n,2);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM external_okr_sync_locks').get().n,0);
 }finally{f.close();}
});

test('一来源存在同步锁不会锁住另一来源，也不改写原来源记录',async()=>{
 const f=await fixture();try{
  await f.enable();await f.registry.tick();const before=await f.read();
  f.sql.prepare('INSERT INTO external_okr_sync_locks(id,nonce,expires) VALUES(?,?,?)').run(sources[0].sourceId,'held-by-other-process',Date.parse('2026-12-11T01:10:00Z'));
  f.scores[0]=99;f.scores[1]=76;
  await assert.rejects(()=>f.registry.sync({force:true,actorId:'admin',assessmentId:'assessment-0'}),e=>e.status===409);
  await f.registry.sync({force:true,actorId:'admin',assessmentId:'assessment-1'});
  const state=await f.read();assert.deepEqual(state.assessments[0],before.assessments[0]);assert.equal(state.assessments[1].externalOkr.score,76);
  const lock=f.sql.prepare('SELECT id,nonce FROM external_okr_sync_locks').all();assert.deepEqual(lock.map(row=>({...row})),[{id:sources[0].sourceId,nonce:'held-by-other-process'}]);
 }finally{f.close();}
});

test('管理员确认锁定客服分数后，翌日双来源更新仍保留锁定记录和原手填分数',async()=>{
 const f=await fixture();try{
  await f.enable();await f.registry.tick();let state=await f.read();
  await f.registry.confirm('admin','assessment-0',state.assessments[0].externalOkr.fingerprint);
  state=await f.read();const frozen=structuredClone(state.assessments[0]);assert.equal(frozen.externalOkr.state,'confirmed');
  f.scores[0]=99;f.scores[1]=78;f.time('2026-12-12T01:00:00Z');
  const result=await f.registry.tick();assert(result.sources.every(source=>!source.failed));
  state=await f.read();assert.deepEqual(state.assessments[0],frozen);assert.equal(state.assessments[1].externalOkr.score,78);assert.equal(state.assessments[1].externalOkr.state,'pending');
  const other=structuredClone(state.assessments[1]);
  await f.registry.unlock('admin','assessment-0','重新核对客服来源');await f.registry.sync({force:true,actorId:'admin',assessmentId:'assessment-0'});
  state=await f.read();assert.equal(state.assessments[0].externalOkr.score,99);assert.equal(state.assessments[0].externalOkr.state,'pending');assert.deepEqual(state.assessments[1],other);
  assert.deepEqual(state.assessments.map(a=>a.hrbpOkrEvaluation.score),[63,64]);
 }finally{f.close();}
});

test('双来源并发CAS重读保留第三方修改及另一来源评分，不重复取源或提交审计',{timeout:5000},async()=>{
 const arrived=new Map(sources.map(source=>[source.sourceId,deferred()])),release=deferred(),seen=new Set();
 const f=await fixture({async beforeApply(s,snapshot,config){if(seen.has(config.sourceId))return;seen.add(config.sourceId);arrived.get(config.sourceId).resolve();await release.promise;}});
 try{
  await f.enable();const pending=sources.map(source=>f.registry.forSource(source.sourceId).sync({force:true,actorId:'admin'}));
  await Promise.all([...arrived.values()].map(item=>item.promise));
  await f.change(state=>{state.people.find(person=>person.id==='unrelated').position='刚保存的员工资料';state.assessments[0].concurrentNote='刚保存的填报内容';});
  release.resolve();await Promise.all(pending);
  const state=await f.read();assert.equal(state.people.find(person=>person.id==='unrelated').position,'刚保存的员工资料');assert.equal(state.assessments[0].concurrentNote,'刚保存的填报内容');
  assert.deepEqual(state.assessments.map(a=>a.externalOkr.score),[88,92]);assert.deepEqual(state.assessments.map(a=>a.externalOkr.sourceId),sources.map(source=>source.sourceId));
  assert(sources.every(source=>f.applied.get(source.sourceId)>=2));assert.equal(state.audit.filter(event=>event.action==='syncExternalOkr').length,2);
  assert.equal(f.calls.filter(call=>call.path.endsWith('/records/search')).length,2);assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM external_okr_sync_locks').get().n,0);
 }finally{release.resolve();f.close();}
});

test('手动同步在取源前及CAS写入前复核目标绑定，变更后不能刷新旧来源评分',async()=>{
 const f=await fixture();try{
  await f.enable();await f.registry.tick();let state=await f.read();const before=structuredClone(state),requests=f.calls.length;
  await assert.rejects(()=>f.registry.forSource(sources[1].sourceId).sync({force:true,actorId:'admin',assessmentId:'assessment-0'}),e=>[403,409].includes(e.status));
  assert.equal(f.calls.length,requests,'错误来源必须在读取飞书之前拒绝');
  f.scores[0]=99;
  f.onRecords(async i=>{if(i===0)await f.change(state=>{state.assessments[0].externalOkr.sourceId=sources[1].sourceId;});});
  await assert.rejects(()=>f.registry.sync({force:true,actorId:'admin',assessmentId:'assessment-0'}),e=>e.status===409);
  state=await f.read();assert.equal(state.assessments[0].externalOkr.score,88);assert.equal(state.assessments[0].externalOkr.sourceId,sources[1].sourceId);assert.deepEqual(state.assessments[1],before.assessments[1]);assert.deepEqual(state.audit,before.audit);
 }finally{f.close();}
});

test('真实API把body.id交给注册表，伪造sourceId和sourceConfig不能刷新另一来源',async()=>{
 const f=await fixture();try{
  await f.enable();await f.registry.tick();f.scores[0]=99;f.scores[1]=79;
  const env={DB:f.DB,EXTERNAL_OKR:f.registry},identity={key:'company',userId:'admin',demo:false};
  const post=body=>api(new Request('https://local.test/api/forceSyncExternalOkr',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),env,identity);
  const before=f.calls.length;
  const missing=await post({sourceId:sources[1].sourceId});assert.equal(missing.status,400);assert.equal(f.calls.length,before);
  const result=await post({id:'assessment-1',sourceId:sources[0].sourceId,sourceConfig:{...sources[0],departmentId:sources[1].departmentId}});
  assert.equal(result.status,200);assert.equal((await result.json()).ok,true);
  const requests=f.calls.slice(before).filter(call=>call.path.endsWith('/records/search'));assert.equal(requests.length,1);assert(requests[0].path.includes('/tables/'+sources[1].tableId+'/'));
  const state=await f.read();assert.deepEqual(state.assessments.map(a=>a.externalOkr.score),[88,79]);assert.deepEqual(state.assessments.map(a=>a.externalOkr.sourceId),sources.map(source=>source.sourceId));
 }finally{f.close();}
});
