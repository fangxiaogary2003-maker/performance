import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AppError} from '../lib/errors.mjs';
import {readDepartmentOkrSnapshot} from '../local/department-okr-reader.mjs';
import {COMPLEX_OKR_PROFILES} from '../lib/seven-complex-okr.mjs';
import {STANDARD_OKR_PROFILES} from '../lib/seven-standard-okr.mjs';

const clone=value=>structuredClone(value);
function fixture({family='standard',profileKey='product',profileOverrides,split=2000,cataloguePageSize=300,extraTables=0}={}){
 const base=(family==='complex'?COMPLEX_OKR_PROFILES:STANDARD_OKR_PROFILES)[profileKey],profile={...clone(base),...(profileOverrides?clone(profileOverrides):{})},types=profile.types||profile.expectedTypes;
 const source={sourceId:'test-'+profileKey,sourceName:'测试部门',family,profileKey,appToken:'base_test',tableId:base.tableId,timezone:'Asia/Shanghai',...(profileOverrides?{profileOverrides}: {})};
 const fields=Object.entries(profile.fieldIds).map(([role,id])=>({id,name:role,type:types[role]}));
 const makeRow=(id,month,score=85)=>{
  const roles={owner:profile.ownerKind==='mappedSelect'?['员工甲']:[{id:'ou_employee',name:'员工甲'}],period:types.period==='select'?[month]:month,weight:profile.weightDivisor||1,timeliness:types.timeliness==='text'?'8':8,quality:types.quality==='text'?'9':9,score:types.score==='number'?score/(profile.scoreMultiplier||10):String(score/(profile.scoreMultiplier||10)),singleScore:8.5,excluded:false,completion:'评分完成',included:profileKey==='ai'?'1':family==='complex'?'纳入':'1',status:'总任务可评分',key:(profileKey==='ai'?'AI':'PRIO')+'|'+month+'|foreign_app_id|类别',parent:null};
  return {record_id:id,fields:Object.fromEntries(Object.entries(profile.fieldIds).map(([role,fieldId])=>[fieldId,roles[role]??null]))};
 };
 const rows=[makeRow('rec_nov','2026年11月'),makeRow('rec_jan','2027年1月')],calls=[],catalogue=[{id:source.tableId,name:'完整绩效明细',rev:42},...Array.from({length:extraTables},(_,i)=>({id:'tbl_extra_'+i,name:'无关表'+i,rev:1}))];let hook=null,renewed=0,clockCalls=0;
 const request=async(path,body)=>{
  assert.equal(body,undefined);const url=new URL('https://open.feishu.cn/open-apis'+path);calls.push(url);let data;
  const offset=Number(url.searchParams.get('offset')||0);
  if(url.pathname.endsWith('/tables'))data={tables:clone(catalogue.slice(offset,offset+cataloguePageSize)),total:catalogue.length};
  else if(url.pathname.endsWith('/fields'))data={fields:clone(fields),total:fields.length};
  else{
   assert(url.pathname.includes('/tables/'+source.tableId+'/records'));assert(!url.searchParams.has('view_id'));const projection=url.searchParams.getAll('field_id');assert.deepEqual(projection,Object.values(profile.fieldIds));
   const selected=rows.slice(offset,offset+split),byId=new Map(fields.map(f=>[f.id,f]));
   data={fields:projection.map(id=>byId.get(id).name),field_id_list:projection,field_type_list:projection.map(id=>byId.get(id).type),record_id_list:selected.map(r=>r.record_id),data:selected.map(r=>projection.map(id=>r.fields[id])),rev:42,timezone:'Asia/Shanghai',has_more:offset+selected.length<rows.length,query_context:{record_scope:'all_records',field_scope:'selected_fields'}};
  }
  const result={code:0,data};if(hook)await hook({url,result,calls});return result;
 };
 return {source,profile,fields,rows,calls,catalogue,onRead:fn=>hook=fn,get renewed(){return renewed;},get clockCalls(){return clockCalls;},read:overrides=>readDepartmentOkrSnapshot({source,request,renewLock:()=>{renewed++;},clock:()=>{clockCalls++;return new Date('2031-08-20T01:00:00Z');},...overrides})};
}

test('standard和complex各模板全期读齐，使用明示年份并输出统一表跨月元数据',async()=>{
 for(const [family,profileKey]of [['standard','product'],['standard','website'],['standard','planning'],['complex','ai'],['complex','mo']]){
  const f=fixture({family,profileKey,split:1}),snapshot=await f.read();
  assert.equal(snapshot.sourceId,f.source.sourceId);assert.equal(snapshot.fetchedAt,'2031-08-20T01:00:00.000Z');assert.equal(f.clockCalls,1);
  assert.deepEqual(snapshot.entries.map(e=>[e.openId,e.month,e.score]),[['ou_employee','2026-11',85],['ou_employee','2027-01',85]]);
  assert.deepEqual(snapshot.tables,[{tableId:f.source.tableId,rev:42,recordCount:2,excludedRecordCount:0,months:['2026-11','2027-01']}]);
  assert.equal(f.calls.filter(c=>c.pathname.endsWith('/records')).length,2);assert(f.calls[0].pathname.endsWith('/tables'));assert(f.calls.at(-1).pathname.endsWith('/tables'));
 }
});

test('静态可信补充配置可绑定已核实select身份及单位；profile和source不受读取影响',async()=>{
 const overrides={ownerMap:{'员工甲':{openId:'ou_employee',name:'员工甲'}},scoreMultiplier:10,blockedReason:null},f=fixture({profileKey:'warehouse',profileOverrides:overrides});
 const before=clone(f.source),profile=clone(STANDARD_OKR_PROFILES.warehouse),snapshot=await f.read();
 assert.equal(snapshot.entries[0].score,85);assert.deepEqual(f.source,before);assert.deepEqual(STANDARD_OKR_PROFILES.warehouse,profile);assert.deepEqual(overrides,f.source.profileOverrides);
});

test('来源类别、模板、表ID或补充配置无效时在网络前拒绝，不能换表套规则',async()=>{
 for(const patch of [{family:'other'},{profileKey:'constructor'},{profileKey:'unknown'},{tableId:'tbl_wrong'},{appToken:''},{sourceId:''},{profileOverrides:null},{profileOverrides:{key:'product'}},{profileOverrides:{tableId:STANDARD_OKR_PROFILES.product.tableId}},{profileOverrides:{fieldIds:{owner:'fld_dup',period:'fld_dup'}}}]){
  const f=fixture();await assert.rejects(()=>f.read({source:{...f.source,...patch}}),e=>e.status===500);assert.equal(f.calls.length,0);
 }
 const blocked=fixture({family:'complex',profileKey:'ai',profileOverrides:{verified:false}});await assert.rejects(()=>blocked.read(),e=>e.status===409);assert.equal(blocked.calls.length,0);
});

test('旧月份view和无关previousBindings不缩小读取范围或改到别的表',async()=>{
 const f=fixture(),result=await f.read({source:{...f.source,viewId:'vew_2026_nov',tables:[{tableId:'tbl_other'}]},previousBindings:[{tableId:'tbl_wrong',month:'2026-11'}]});
 assert.equal(result.entries.length,2);assert(f.calls.filter(c=>c.pathname.endsWith('/records')).every(c=>!c.searchParams.has('view_id')&&c.pathname.includes(f.source.tableId)));
});

test('权限或记录接口故障、schema缺字段和半页响应均拒绝整源结果',async()=>{
 for(const endpoint of ['/tables','/fields','/records']){
  const f=fixture();f.onRead(({url})=>{if(url.pathname.endsWith(endpoint))throw new AppError('原生接口不可读',403);});await assert.rejects(()=>f.read(),e=>e.status===403);
 }
 for(const [endpoint,mutate]of [['/fields',data=>{data.fields=data.fields.slice(1);data.total--;}],['/records',data=>{data.field_id_list.pop();}],['/records',data=>{delete data.has_more;}]]){
  const f=fixture();f.onRead(({url,result})=>{if(url.pathname.endsWith(endpoint))mutate(result.data);});await assert.rejects(()=>f.read());
 }
});

test('开始、记录读取和最终目录之间任一目标版本变化、改名或不可见均拒绝',async()=>{
 for(const mode of ['initial-rev','final-rev','final-name','final-missing','initial-missing']){
  const f=fixture();let lists=0;
  f.onRead(({url,result})=>{if(!url.pathname.endsWith('/tables'))return;lists++;if(mode==='initial-rev'&&lists===1)result.data.tables[0].rev=41;if(mode==='initial-missing'&&lists===1||mode==='final-missing'&&lists===2){result.data.tables=[];result.data.total=0;}if(mode==='final-rev'&&lists===2)result.data.tables[0].rev=43;if(mode==='final-name'&&lists===2)result.data.tables[0].name='改过名称';});
  await assert.rejects(()=>f.read(),e=>e.status===409);
 }
});

test('目录完整分页且拒绝重复、断页、数量变化；无关表的版本变化不污染本表',async()=>{
 const paged=fixture({extraTables:1,cataloguePageSize:1});await paged.read();assert.deepEqual(paged.calls.filter(c=>c.pathname.endsWith('/tables')).map(c=>c.searchParams.get('offset')),['0','1','0','1']);
 for(const mode of ['duplicate','stalled','total','missing-total']){
  const f=fixture({extraTables:1,cataloguePageSize:1});f.onRead(({url,result})=>{if(!url.pathname.endsWith('/tables'))return;const offset=url.searchParams.get('offset');if(mode==='duplicate'&&offset==='1')result.data.tables=[clone(f.catalogue[0])];if(mode==='stalled'&&offset==='1')result.data.tables=[];if(mode==='total'&&offset==='1')result.data.total++;if(mode==='missing-total')delete result.data.total;});await assert.rejects(()=>f.read());
 }
 const unrelated=fixture({extraTables:1});let lists=0;unrelated.onRead(({url,result})=>{if(url.pathname.endsWith('/tables')&&++lists===2)result.data.tables[1].rev++;});assert.equal((await unrelated.read()).entries.length,2);
});

test('错误时区、评分解析失败或最后锁丢失不能返回可写快照',async()=>{
 const timezone=fixture();timezone.onRead(({url,result})=>{if(url.pathname.endsWith('/records'))result.data.timezone='UTC';});await assert.rejects(()=>timezone.read(),e=>e.status===409);
 const parsing=fixture();parsing.rows[0].fields[parsing.profile.fieldIds.owner]=null;await assert.rejects(()=>parsing.read(),e=>e.status===409);
 const lock=fixture();let checks=0;await assert.rejects(()=>lock.read({renewLock:()=>{if(++checks===10)throw Error('同步锁丢失');}}),/同步锁丢失/);assert(lock.calls.at(-1).pathname.endsWith('/tables'));
});
