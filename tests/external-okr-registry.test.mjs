import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {externalOkrRegistry} from '../local/external-okr-registry.mjs';
import {EXTERNAL_OKR_SOURCE} from '../local/external-okr-service.mjs';
import {emptyState,readStore,writeStore} from '../lib/performance.mjs';
import {AppError} from '../lib/errors.mjs';

const sources=[{sourceId:'customer-service-okr',sourceName:'客服组'},{sourceId:'intellectual-property-okr',sourceName:'知识产权部门'}];
async function fixture({demo=false,sourceList=sources}={}){
 const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE workspaces(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL)');
 const DB={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)||null;},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}};}};}};}};
 const state=emptyState();state.people=[{id:'admin',name:'管理员',active:true,roles:['admin']},{id:'hrbp',name:'HRBP',active:true,roles:['hrbp']}];
 state.assessments=[{id:'customer-form',employeeId:'c',status:'active',externalOkr:{sourceId:sources[0].sourceId}},{id:'ip-form',employeeId:'i',status:'active',externalOkr:{sourceId:sources[1].sourceId}}];
 const init=await readStore(DB,'company',false);await writeStore(DB,'company',init.revision,state);
 const calls=[],created=[],instances=new Map();let hook=null;
 const factory=(receivedSql,options)=>{
  assert.equal(receivedSql,sql);created.push(options);const id=options.sourceConfig.sourceId;
  const call=async(method,args)=>{calls.push({sourceId:id,method,args});if(hook)await hook(id,method,args);return {sourceId:id,method};};
  const service={sync:options=>call('sync',options),confirm:(...args)=>call('confirm',args),unlock:(...args)=>call('unlock',args),status:()=>({enabled:true}),tick:()=>call('tick',null)};instances.set(id,service);return service;
 };
 const registry=externalOkrRegistry(sql,{env:{DB},sources:sourceList,serviceFactory:factory,demo,appId:'test-app',appSecret:'secret-not-to-persist'});
 const read=async()=>(await readStore(DB,'company',false)).state;
 const change=async f=>{const {state,revision}=await readStore(DB,'company',false);f(state);await writeStore(DB,'company',revision,state);};
 return {sql,DB,registry,calls,created,instances,read,change,setHook:h=>hook=h,close:()=>sql.close()};
}

test('默认只注册原客服来源，源ID不迁移；重复来源在创建任何服务前拒绝',()=>{
 const sql=new DatabaseSync(':memory:'),created=[],DB={};
 try{
  const registry=externalOkrRegistry(sql,{env:{DB},serviceFactory:(s,o)=>{created.push(o);return {status:()=>({enabled:false}),tick:async()=>({skipped:true})};}});
  assert.equal(created.length,1);assert.equal(created[0].sourceConfig.sourceId,EXTERNAL_OKR_SOURCE.sourceId);assert.equal(registry.status().sources[0].sourceId,'customer-service-okr');
  let n=0;assert.throws(()=>externalOkrRegistry(sql,{env:{DB},sources:[sources[0],sources[0]],serviceFactory:()=>{n++;}}),/标识重复/);assert.equal(n,0);
  assert.throws(()=>registry.forSource('not-registered'),/尚未配置/);
 }finally{sql.close();}
});

test('按考核单绑定的来源同步、确认和解锁，客户端伪造来源参数不能路由到其他服务',async()=>{
 const f=await fixture();try{
  await f.registry.sync({force:true,actorId:'admin',assessmentId:'ip-form',sourceId:'customer-service-okr',sourceConfig:sources[0]});
  await f.registry.confirm('admin','customer-form','current-fingerprint');await f.registry.unlock('admin','ip-form','复核后重开');
  assert.deepEqual(f.calls,[{sourceId:sources[1].sourceId,method:'sync',args:{force:true,actorId:'admin',assessmentId:'ip-form'}},{sourceId:sources[0].sourceId,method:'confirm',args:['admin','customer-form','current-fingerprint']},{sourceId:sources[1].sourceId,method:'unlock',args:['admin','ip-form','复核后重开']}]);
  assert.equal(f.created[0].env.DB,f.DB);assert.equal(f.created[1].appId,'test-app');assert.equal(f.created[1].sourceConfig.sourceId,sources[1].sourceId);
 }finally{f.close();}
});

test('每次操作都重新核对管理员和来源，缺单号、未绑定、未知来源均不调用任何服务',async()=>{
 const f=await fixture();try{
  await assert.rejects(()=>f.registry.sync({actorId:'admin'}),e=>e.status===400);
  await assert.rejects(()=>f.registry.sync({actorId:'hrbp',assessmentId:'ip-form'}),e=>e.status===403);
  await assert.rejects(()=>f.registry.confirm('admin','missing','fingerprint'),e=>e.status===404);
  await f.change(s=>{delete s.assessments[1].externalOkr;});await assert.rejects(()=>f.registry.unlock('admin','ip-form','原因'),e=>e.status===409);
  await f.change(s=>{s.assessments[1].externalOkr={sourceId:'unregistered'};});await assert.rejects(()=>f.registry.confirm('admin','ip-form','fingerprint'),e=>e.status===409);assert.deepEqual(f.calls,[]);
  await f.change(s=>{s.assessments[1].externalOkr={sourceId:sources[1].sourceId};});await f.registry.sync({actorId:'admin',assessmentId:'ip-form'});
  await f.change(s=>{s.people[0].roles=[];});await assert.rejects(()=>f.registry.confirm('admin','ip-form','fingerprint'),e=>e.status===403);
  await f.change(s=>{s.people[0].roles=['admin'];s.people[0].active=false;});await assert.rejects(()=>f.registry.unlock('admin','ip-form','原因'),e=>e.status===403);
  assert.equal(f.calls.length,1);
 }finally{f.close();}
});

test('来源选择后绑定改变由底层新读取校验拒绝，不自动重试另一来源',async()=>{
 const f=await fixture();try{
  f.setHook(async(id,method,args)=>{if(method!=='confirm')return;await f.change(s=>{s.assessments.find(a=>a.id===args[1]).externalOkr.sourceId=sources[0].sourceId;});const s=await f.read();if(s.assessments.find(a=>a.id===args[1]).externalOkr.sourceId!==id)throw new AppError('来源绑定已变化，请刷新',409);});
  await assert.rejects(()=>f.registry.confirm('admin','ip-form','fingerprint'),e=>e.status===409&&/来源绑定/.test(e.message));assert.equal(f.calls.length,1);assert.equal(f.calls[0].sourceId,sources[1].sourceId);
 }finally{f.close();}
});

test('后台按源顺序同步，一个来源抛错或返回failed不阻断其他来源',async()=>{
 const f=await fixture();try{
  f.setHook(async(id,method)=>{if(method==='tick'&&id===sources[0].sourceId)throw Error('PRIVATE_UPSTREAM_RESPONSE');});
  let result=await f.registry.tick();assert.deepEqual(f.calls.map(c=>c.sourceId),sources.map(s=>s.sourceId));assert.equal(result.sources[0].failed,true);assert.equal(result.sources[1].method,'tick');assert(!JSON.stringify(result).includes('PRIVATE_UPSTREAM_RESPONSE'));
  f.calls.length=0;f.instances.get(sources[0].sourceId).tick=async()=>({failed:true,error:'来源尚未就绪'});result=await f.registry.tick();assert.equal(result.sources[0].failed,true);assert.equal(result.sources[1].sourceId,sources[1].sourceId);
  assert.equal(f.registry.status().sources.length,2);assert.equal(f.registry.forSource(sources[0].sourceId),f.instances.get(sources[0].sourceId));
 }finally{f.close();}
});

test('演示环境拒绝真实调用，后台也不执行注入服务的同步动作',async()=>{
 const f=await fixture({demo:true});try{
  await assert.rejects(()=>f.registry.sync({actorId:'admin',assessmentId:'ip-form'}),e=>e.status===409);
  await assert.rejects(()=>f.registry.confirm('admin','ip-form','fingerprint'),e=>e.status===409);
  await assert.rejects(()=>f.registry.unlock('admin','ip-form','原因'),e=>e.status===409);
  assert((await f.registry.tick()).sources.every(s=>s.skipped&&s.reason==='demo'));assert.deepEqual(f.calls,[]);assert(f.created.every(o=>o.demo===true));
 }finally{f.close();}
});
