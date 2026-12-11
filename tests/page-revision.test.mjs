import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {revisionFetch,STALE_MESSAGE,retryable} from '../lib/page-revision.mjs';
import {emptyState,mutate,api,readStore,writeStore} from '../lib/performance.mjs';
import {adapters} from '../local/adapter.mjs';

const conflict=rev=>new Response(JSON.stringify({error:'页面已过期，请刷新后重试',code:'PAGE_REVISION_CONFLICT',currentRevision:rev}),{status:409});
test('页面过期：可安全重试的操作自动用最新版本号重试一次，并通知页面刷新',async()=>{
 const calls=[];let stale=0;const fetchImpl=async(url,init)=>{calls.push(JSON.parse(init.body).revision);return calls.length===1?conflict(9):new Response('{"ok":true}',{status:200});};
 const r=await revisionFetch('/performance/api/publishResults',{method:'POST',body:JSON.stringify({ids:['a'],revision:3})},{fetchImpl,notify:()=>stale++});
 assert.equal(r.status,200);assert.deepEqual(calls,[3,9]);assert(stale>=1);
});
test('页面过期：其他操作不自动重试，刷新页面并给出明确提示；其他错误原样返回',async()=>{
 let n=0,stale=0;const r=await revisionFetch('/api/clearScores',{method:'POST',body:JSON.stringify({revision:1})},{fetchImpl:async()=>{n++;return conflict(5);},notify:()=>stale++});
 assert.equal(n,1);assert.equal(stale,1);assert.equal(r.status,409);assert.equal((await r.json()).error,STALE_MESSAGE);
 const other=await revisionFetch('/api/publish',{method:'POST',body:'{"revision":1}'},{fetchImpl:async()=>new Response('{"error":"考核已经发布或归档，不能修改"}',{status:409}),notify:()=>stale++});
 assert.equal((await other.json()).error,'考核已经发布或归档，不能修改');assert.equal(stale,1);
 assert(retryable('/x/api/cycle-reports/nudge-person'));assert(retryable('/api/importHrbpOkr'));assert(!retryable('/api/hrbpReturnAssessment'));
 for(const a of ['setDepartment','setPersonRelations','setRosterParticipation','setAssessmentModules','enrollCycle'])assert(retryable('/performance/api/'+a),a);
});
test('服务端：版本号冲突的 409 返回当前版本号，用它重试即可成功',async()=>{
 const env=await adapters(resolve('work/revision-'+crypto.randomUUID()));
 try{const row=await readStore(env.DB,'company',false),s=emptyState();s.people=[{id:'admin',name:'管理员',dept:'总经办',roles:['admin'],active:true}];
  await writeStore(env.DB,'company',row.revision,s);const {revision}=await readStore(env.DB,'company',false);
  const post=(path,body)=>api(new Request('https://t.local/api/'+path,{method:'POST',body:JSON.stringify(body)}),env,{key:'company',userId:'admin',demo:false});
  assert.equal((await post('openCycle',{month:'2026-11',revision})).status,200);
  const stale=await post('openCycle',{month:'2026-12',revision});assert.equal(stale.status,409);const x=await stale.json();
  assert.equal(x.code,'PAGE_REVISION_CONFLICT');assert.equal(x.currentRevision,revision+1);
  assert.equal((await post('openCycle',{month:'2026-12',revision:x.currentRevision})).status,200);
 }finally{env.sql.close();}
});
test('架构管理保存遇到页面过期时自动重试成功；名单重复移出等真实冲突仍被服务端拒绝',async()=>{
 const env=await adapters(resolve('work/revision-org-'+crypto.randomUUID()));
 try{const row=await readStore(env.DB,'company',false),s=emptyState();s.people=[{id:'admin',name:'管理员',dept:'总经办',roles:['admin'],active:true},{id:'e1',name:'员工',dept:'客服部',roles:[],active:true,managerId:'admin',hrbpId:'admin'}];
  await writeStore(env.DB,'company',row.revision,s);const start=(await readStore(env.DB,'company',false)).revision;
  const fetchImpl=(url,init)=>api(new Request('https://t.local'+url,{method:'POST',body:init.body}),env,{key:'company',userId:'admin',demo:false});
  const post=(path,body)=>revisionFetch('/api/'+path,{method:'POST',body:JSON.stringify({...body,revision:start})},{fetchImpl,notify:()=>{}});
  assert.equal((await post('openCycle',{month:'2026-11'})).status,200,'first write at the current revision');
  const c=(await readStore(env.DB,'company',false)).state.cycles[0];
  // Page still holds the old revision: an enrollCycle (retryable) succeeds after one automatic retry.
  assert.equal((await post('enrollCycle',{cycleId:c.id})).status,200);
  const r1=await post('setRosterParticipation',{cycleId:c.id,personId:'e1',include:false,reason:'本期不考核'});assert.equal(r1.status,200);
  const r2=await post('setRosterParticipation',{cycleId:c.id,personId:'e1',include:false,reason:'本期不考核'});assert.equal(r2.status,409);assert.match((await r2.json()).error,/已移出/);
 }finally{env.sql.close();}
});
