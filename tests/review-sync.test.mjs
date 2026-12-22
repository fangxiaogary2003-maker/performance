import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {demoState} from '../lib/performance.mjs';
import {departmentReviews} from '../local/department-reviews.mjs';
import {sheets,readLeadSheet,leadSnapshot} from '../local/review-sheets.mjs';
import {reviewSync} from '../local/review-sync.mjs';
import {feishuClient} from '../local/feishu-client.mjs';
import {applyExternalOkrSnapshot,confirmExternalOkr} from '../lib/external-okr.mjs';
import {externalOkrRegistry} from '../local/external-okr-registry.mjs';

const source=sheets.get('design'),owner='ou_test',f=source.fields;
const row=()=>({owner:[{id:owner}],period:'2026年11月',weight:1,other:'项目',time:8.2,quality:9,included:'纳入',managerTime:null,managerQuality:null,score:'0'});
function mockBase(rows,profile=source){
 const fields=Object.entries(profile.fields).map(([key,id])=>({id,type:'number',name:({managerTime:'上级时效评分',managerQuality:'上级质量评分'})[key]||key}));
 const calls=[],writes=[];
 const state={rows,rev:1,calls,writes};
 const transport=async(url,opts)=>{
  const u=new URL(url);
  calls.push([opts.method,u.pathname]);
  const response=data=>Response.json({code:0,data});
  if(u.host==='accounts.feishu.cn')return Response.json({code:0,access_token:'stub',scope:'base:record:update'});
  if(u.pathname.endsWith('/tables'))return response({tables:[{id:profile.tableId,rev:state.rev}]});
  if(u.pathname.endsWith('/fields'))return response({fields,total:fields.length});
  if(u.pathname.endsWith('/records'))return response({fields:fields.map(t=>t.name),field_id_list:fields.map(t=>t.id),field_type_list:fields.map(t=>t.type),rev:state.rev,timezone:'Asia/Shanghai',has_more:false,
    record_id_list:rows.map((_,i)=>'rec'+i),data:rows.map(r=>Object.keys(profile.fields).map(k=>r[k]??null))});
  assert.equal(opts.method,'PATCH');
  assert.equal(u.pathname,'/open-apis'+profile.path+'/records/rec0');
  const body=JSON.parse(opts.body);
  writes.push(body);
  if(state.denied)return Response.json({code:91403},{status:403});
  if(!state.stale){
    const r=rows[0];
    for(const k of ['managerTime','managerQuality'])if(profile.fields[k] in body)r[k]=body[profile.fields[k]];
    r.score=String((r.managerTime+r.managerQuality)*5*r.weight);
    state.rev++;
  }
  if(state.timeout)throw Error('lost response');
  return response({});
 };
 const client=feishuClient({appId:'test',appSecret:'mock',transport});
 return Object.assign(state,{client,transport});
}
function prepare(t){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec('CREATE TABLE workspaces(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL)');
 const s=demoState(),month='2026-11',p=s.people.find(p=>p.id==='lin');
 Object.assign(p,{dept:'设计组',departmentPath:source.departmentPath,departmentId:source.departmentId,feishuOpenId:owner});
 s.cycles[0].month=month;
 const a=s.assessments.find(a=>a.employeeId===p.id&&a.cycleId===s.cycles[0].id);
 Object.assign(a,{department:p.dept,departmentPath:p.departmentPath,departmentId:p.departmentId,assessmentScope:'hrbp_okr',status:'active'});
 const saveState=s=>sql.prepare('INSERT OR REPLACE INTO workspaces VALUES(?,?,?,?)').run('company',1,JSON.stringify(s),'now');
 saveState(s);
 const current=()=>JSON.parse(sql.prepare('SELECT payload FROM workspaces').get().payload);
 const env={DB:{prepare(q){return {bind(...args){return {async first(){return sql.prepare(q).get(...args);},async run(){return {meta:sql.prepare(q).run(...args)};}};}};}}};
 const reviews=departmentReviews(sql,{connected:true});
 reviews.seed([{id:'design',name:'设计部',owner:p.name,ownerId:p.id,month,record:{tasks:[{id:'legacy',title:'项目',weight:100}],ratings:{}}}]);
 const base=mockBase([row()]);
 const registry=externalOkrRegistry(sql,{env,appId:'test',appSecret:'mock',fetch:base.transport,sources:[source],
   snapshotReaders:{[source.sourceId]:reviews.readFormal},applySnapshot:applyExternalOkrSnapshot,confirmRecord:confirmExternalOkr});
 sql.prepare('INSERT INTO external_okr_settings VALUES(?,?)').run(source.sourceId,'{"enabled":true}');
 const run=()=>reviewSync({reviews,registry,client:base.client});
 const worker=run();reviews.onRating(()=>{});
 const get=()=>reviews.list(current(),s.people.find(u=>u.id==='zhou'),month).departments[0];
 const save=(body,user='zhou')=>reviews.save(user,{month,id:'design',version:get().version,...body});
 const rate=(time,quality,note='')=>save({action:'rate',ratings:[{id:'legacy',time,quality,note}]});
 const formal=()=>current().assessments.find(b=>b.id===a.id).externalOkr;
 return {sql,registry,base,reviews,worker,run,rate,save,get,current,saveState,formal,s,a,tick:()=>worker.run('design',true)};
}
test('飞书录入后自动读回，来源更新不覆盖已确认的个人分数',async t=>{
 const {tick,base,get,formal,registry,a,rate}=prepare(t);
 Object.assign(base.rows[0],{managerTime:7,managerQuality:10,score:'85'});
 await tick();
 assert.equal(get().summary.total,85);assert.equal(formal().score,85);assert.equal(formal().state,'pending');
 const version=get().version;await tick();assert.equal(get().version,version);
 await registry.confirm('chen',a.id,formal().fingerprint);
 Object.assign(base.rows[0],{managerTime:6,score:'80'});await tick();
 assert.equal(formal().score,85);assert.equal(get().editable,false);
 assert.throws(()=>rate(9,9),/无权/);assert.equal(base.writes.length,0);
});
test('待归组负责人沿用飞书键，调组不增加评分版本或影响双向同步和锁定',async t=>{
 const {tick,get,rate,base,formal,save,registry,a}=prepare(t);
 await tick();
 const original=get();
 assert.equal(original.group,null);
 assert.equal(save({action:'add',ownerIds:['lin'],group:'品牌事业部'},'chen').id,'design');
 assert.equal(get().version,original.version);
 assert.deepEqual(get().record,original.record);
 rate(8,9);
 const pending=get().version;
 save({action:'regroup',group:'业务中心',groupRevision:1},'chen');
 assert.equal(get().version,pending);
 await tick();
 assert.equal(get().group,'业务中心');
 assert.deepEqual(base.writes,[{[f.managerTime]:8,[f.managerQuality]:9}]);
 assert.equal(formal().score,85);
 await registry.confirm('chen',a.id,formal().fingerprint);
 save({action:'regroup',group:null,groupRevision:2},'chen');
 assert.equal(get().group,null);
 assert.equal(get().sync.locked,true);
 assert.throws(()=>rate(9,9),/无权/);
});
test('草稿跨重启续传，零分有效，回读后只更新个人待确认分，评语永不写入原表',async t=>{
 const {tick,get,rate,base,formal,run,reviews}=prepare(t);
 await tick();rate(0,null,'草稿');await tick();
 assert.equal(base.writes.length,0);assert.equal(get().record.ratings.legacy.time,0);
 rate(0,8,'仅本地');await run().run('design');reviews.onRating(()=>{});
 assert.deepEqual(base.writes,[{[f.managerTime]:0,[f.managerQuality]:8}]);
 assert.equal(get().record.ratings.legacy.note,'仅本地');assert.equal(formal().score,40);
 assert.equal(get().record.tasks[0].pending,undefined);
 rate(0,8,'新评语');await tick();assert.equal(base.writes.length,1);
 assert.throws(()=>rate(null,8),/清空/);
});
test('两端改动不同列可合并，同列冲突等待明确选择，禁止静默覆盖',async t=>{
 const {tick,base,rate,get,save}=prepare(t);
 Object.assign(base.rows[0],{managerTime:7,managerQuality:8,score:'75'});await tick();
 rate(9,8);base.rows[0].managerQuality=10;await tick();
 assert.deepEqual(base.writes,[{[f.managerTime]:9}]);assert.equal(get().summary.total,95);
 rate(6,10);base.rows[0].managerTime=5;await tick();
 assert.ok(get().record.tasks[0].pending.conflict);assert.equal(base.writes.length,1);
 save({action:'resolve',taskId:'legacy',keep:'local'});await tick();assert.equal(base.rows[0].managerTime,6);
 rate(9,10);base.rows[0].managerTime=4;await tick();
 save({action:'resolve',taskId:'legacy',keep:'sheet'});await tick();
 assert.equal(get().record.ratings.legacy.time,4);assert.equal(base.writes.length,2);
});
test('用户无权指定原表地址，人员、月份、权限、状态变动均停止写回',async t=>{
 const {tick,base,save,s,saveState,a}=prepare(t);
 await tick();assert.throws(()=>save({action:'import',input:'bad'}),/原表/);
 assert.throws(()=>save({action:'rate',ratings:[{id:'recX',quality:5}]}),/任务/);
 save({action:'rate',ratings:[{id:'legacy',time:6,quality:6,sourceUrl:'https://example.com'}]});
 s.people.find(p=>p.id==='lin').managerId='other';saveState(s);await tick();
 s.people.find(p=>p.id==='lin').managerId='zhou';a.status='published';saveState(s);await tick();
 a.status='active';saveState(s);base.rows[0].period='2026年12月';await tick();
 base.rows[0].period='2026年11月';base.rows[0].owner=[{id:'someone_else'}];await tick();
 assert.equal(base.writes.length,0);
});
test('已写回但丢失响应时通过下一次读取恢复，不重复写入',async t=>{
 const {tick,base,rate,formal}=prepare(t);
 await tick();rate(9,8);base.timeout=true;assert.ok((await tick()).failed);
 assert.equal(formal().score,null);await tick();assert.equal(formal().score,85);assert.equal(base.writes.length,1);
});
test('写入被拒或读回不一致均保留队列，恢复后核对，未完成时阻止确认',async t=>{
 const {tick,base,rate,formal,reviews,s,a,get}=prepare(t);
 await tick();rate(10,10);base.denied=true;await tick();assert.ok(get().sync.error);
 assert.throws(()=>reviews.beforeConfirm(s,a),/草稿/);
 base.denied=false;base.stale=true;await tick();assert.ok(get().record.tasks[0].pending);assert.equal(formal().score,null);
 base.stale=false;await tick();assert.equal(formal().score,100);assert.equal(get().sync.error,undefined);
});
test('五张表按身份、月份和考核标记过滤，跨年可读，未评分不能把公式零值当作实际零分',async()=>{
 for(const profile of sheets.values()){
  const r={...row(),period:profile.key==='design'?'2027年1月':['2027年1月'],included:profile.key==='design'?'纳入':'1',test:'0',status:'总任务可评分',key:'AI|2027',recordType:['月度考核'],month:'2027年1月'};
  const base=mockBase([r,{...r,included:'0'},{...r,owner:[]},{...r,owner:[{id:owner},{id:'x'}]}],profile);
  const sheet=await readLeadSheet(profile,owner,base.client.readReview);
  assert.equal(sheet.months.get('2027-01').tasks.length,1);
  const entry=leadSnapshot(sheet,owner,profile.sourceId,'now').entries[0];
  assert.equal(entry.score,null);assert.equal(entry.ratedCount,0);
 }
});
test('权重缺失或公式滞后不能提供虚假总分，管理员原有手工分不被新来源接管',async t=>{
 const {tick,base,formal,a,saveState,s}=prepare(t);
 Object.assign(base.rows[0],{managerTime:10,managerQuality:10,score:'98'});
 await tick();assert.equal(formal().score,null);assert.match(formal().problems.join(),/公式/);
 base.rows[0].weight=null;await tick();assert.equal(formal().score,null);
 a.hrbpOkrEvaluation={score:87,actorId:a.hrbpId};saveState(s);await tick();assert.equal(formal(),undefined);
});

test('写回确认不打断下一次编辑，同一任务外部改分仍拒绝过期覆盖',async t=>{
 const {tick,base,rate,get,save}=prepare(t);
 await tick();
 const {version}=rate(8,7);
 await tick();assert.ok(get().version>version);
 save({version,action:'rate',ratings:[{id:'legacy',time:9,quality:7}]});
 await tick();const stale=get().version;
 base.rows[0].managerTime=5;await tick();
 assert.throws(()=>save({version:stale,action:'rate',ratings:[{id:'legacy',time:9,quality:6}]}),e=>e.status===409);
 assert.equal(get().record.ratings.legacy.time,5);
});
test('定时刷新检查版本，遇来源变化重读，未改动不重复写入',async t=>{
 const {worker,base,formal}=prepare(t);
 await worker.run('design');
 const n=base.calls.length;await worker.run('design');assert.equal(base.calls.length,n+1);
 Object.assign(base.rows[0],{managerTime:10,managerQuality:7,score:'85'});base.rev++;
 await worker.run('design');assert.equal(formal().score,85);assert.equal(base.writes.length,0);
});
