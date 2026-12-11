import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readBaseV3Snapshot} from '../local/base-v3-reader.mjs';

const fields=[{id:'fld_owner',name:'员工',type:'user',multiple:false},{id:'fld_period',name:'考核月份',type:'select'},{id:'fld_score',name:'总分',type:'formula'}];
const source={appToken:'base_test',tableId:'blk_test'};
const fieldIds=fields.map(f=>f.id);
const clone=value=>structuredClone(value);
const page=(id='rec_1',extra={})=>({fields:fields.map(f=>f.name),field_id_list:[...fieldIds],field_type_list:fields.map(f=>f.type),record_id_list:[id],data:[[[{id:'ou_same_app',name:'员工甲'}],['2026年11月'],'0']],rev:42,timezone:'Asia/Shanghai',has_more:false,query_context:{record_scope:'all_records',projection:[...fieldIds]},...extra});
function fixture({recordPages=[page()],fieldPages,recordHook,fieldHook,viewId}={}){
 const calls=[];let ri=0,fi=0,renewed=0;
 const request=async(path,body)=>{
  assert.equal(body,undefined);const url=new URL('https://open.feishu.cn/open-apis'+path);calls.push(url);
  if(url.pathname.endsWith('/fields')){
   const data=fieldPages?clone(fieldPages[fi%fieldPages.length]):{fields:clone(fields),total:fields.length};
   if(fieldHook)fieldHook(data,fi,url);fi++;return {code:0,data};
  }
  assert(url.pathname.endsWith('/records'));const data=clone(recordPages[Math.min(ri,recordPages.length-1)]);
  if(recordHook)recordHook(data,ri,url);ri++;return {code:0,data};
 };
 return {calls,get renewed(){return renewed;},read:options=>readBaseV3Snapshot({source:{...source,...(viewId?{viewId}:{})},request,renewLock:()=>{renewed++;},fieldIds,...options})};
}

test('Base v3 保留原生矩阵单元格，并只请求明确投影的字段',async()=>{
 const f=fixture(),result=await f.read();
 assert.deepEqual(result.fields,fields);assert.deepEqual(result.records,[{record_id:'rec_1',fields:{fld_owner:[{id:'ou_same_app',name:'员工甲'}],fld_period:['2026年11月'],fld_score:'0'}}]);
 assert.equal(result.rev,42);assert.equal(result.timezone,'Asia/Shanghai');
 const request=f.calls.find(c=>c.pathname.endsWith('/records'));
 assert.deepEqual(request.searchParams.getAll('field_id'),fieldIds);assert.equal(request.searchParams.get('limit'),'2000');assert.equal(request.searchParams.get('offset'),'0');
 assert.equal(request.searchParams.has('view_id'),false);assert.equal(request.searchParams.has('query_context'),false);assert.equal(f.calls.length,3);assert.equal(f.renewed,6);
 const empty=fixture({recordPages:[page('unused',{record_id_list:[],data:[]})]});assert.deepEqual((await empty.read()).records,[]);
});

test('首次月表可根据完整schema确定投影；解析失败不读取记录',async()=>{
 let calls=0;const f=fixture();
 const result=await f.read({fieldIds:schema=>{calls++;assert.deepEqual(schema,fields);return schema.map(f=>f.id);}});
 assert.equal(calls,1);assert.equal(result.records.length,1);
 const missing=fixture();await assert.rejects(()=>missing.read({fieldIds:()=>[]}),/明确配置/);assert.equal(missing.calls.length,1);
 const bad=fixture();await assert.rejects(()=>bad.read({fieldIds:()=>{throw Error('模板待补齐');}}),/模板待补齐/);assert.equal(bad.calls.length,1);
});

test('只采用来源明确指定的视图；短页仍按实际条数推进整数 offset',async()=>{
 const f=fixture({viewId:'vew_explicit',recordPages:[page('rec_1',{has_more:true}),page('rec_2')]});
 const result=await f.read();assert.equal(result.records.length,2);
 const requests=f.calls.filter(c=>c.pathname.endsWith('/records'));
 assert.deepEqual(requests.map(c=>c.searchParams.get('offset')),['0','1']);assert(requests.every(c=>c.searchParams.get('view_id')==='vew_explicit'));
 assert(requests.every(c=>!c.searchParams.has('page_token')));
});

test('字段按 total 读齐，并在记录读取后重新核对完整结构',async()=>{
 const f=fixture({fieldPages:[{fields:[fields[0]],total:3},{fields:fields.slice(1),total:3}]});
 assert.equal((await f.read()).records.length,1);
 assert.deepEqual(f.calls.filter(c=>c.pathname.endsWith('/fields')).map(c=>c.searchParams.get('offset')),['0','1','0','1']);
});

test('配置缺失、空投影或重复字段在发起网络请求前拒绝',async()=>{
 for(const options of [{fieldIds:[]},{fieldIds:['fld_owner','fld_owner']},{fieldIds:[' ']},{source:{tableId:'blk_test'}},{source:{...source,viewId:42}}]){
  const f=fixture();await assert.rejects(()=>f.read(options),/配置|来源/);assert.equal(f.calls.length,0);
 }
});

test('字段不存在、分页重复、分页中断及 total 变化拒绝读取',async()=>{
 const absent=fixture();await assert.rejects(()=>absent.read({fieldIds:['fld_missing']}),/所需字段/);assert.equal(absent.calls.length,1);
 for(const fieldPages of [
  [{fields:[fields[0]],total:3},{fields:[fields[0]],total:3}],
  [{fields:[fields[0]],total:3},{fields:[],total:3}],
  [{fields:[fields[0]],total:3},{fields:fields.slice(1),total:4}],
  [{fields:clone(fields)}]
 ]){await assert.rejects(()=>fixture({fieldPages}).read(),/字段/);}
});

test('读取期间来源版本、查询范围、时区或字段顺序变化时不合并分页',async()=>{
 for(const mutate of [
  p=>{p.rev=43;},p=>{p.query_context.record_scope='view_filtered_records';},p=>{p.timezone='UTC';},
  p=>{p.field_id_list.reverse();p.fields.reverse();p.field_type_list.reverse();p.data[0].reverse();}
 ]){
  const second=page('rec_2');mutate(second);
  await assert.rejects(()=>fixture({recordPages:[page('rec_1',{has_more:true}),second]}).read(),/版本、结构或查询范围/);
 }
 const f=fixture({recordPages:[page('rec_1',{has_more:true}),page('rec_2',{query_context:{projection:fieldIds,record_scope:'all_records'}})]});
 assert.equal((await f.read()).records.length,2);
});

test('记录标识重复、空的继续页、矩阵行错位、缺少版本或完成标志均拒绝',async()=>{
 const cases=[
  [page('rec_1',{has_more:true}),page('rec_1')],
  [page('unused',{has_more:true,record_id_list:[],data:[]})],
  [page('unused',{record_id_list:[]})],
  [page('unused',{data:[['bad-width']]})],
  [page('unused',{record_id_list:['']})],
  [page('unused',{rev:undefined})],
  [page('unused',{rev:9007199254740992})],
  [page('unused',{has_more:undefined})]
 ];
 for(const recordPages of cases)await assert.rejects(()=>fixture({recordPages}).read(),/本次不写入/);
});

test('响应投影被忽略、出现额外字段、字段类型或名称改变时拒绝',async()=>{
 for(const mutate of [
  p=>{p.ignored_fields=[{id:'fld_owner',name:'员工',reason:'hidden'}];},
  p=>{p.record_not_found=['rec_missing'];},
  p=>{p.field_id_list[2]='fld_extra';},
  p=>{p.field_type_list[0]='text';},
  p=>{p.fields[0]='改名后的员工';},
  p=>{p.field_id_list[2]='fld_period';}
 ]){
  const data=page();mutate(data);await assert.rejects(()=>fixture({recordPages:[data]}).read(),/本次不写入/);
 }
});

test('字段在首尾读取间改变（包括公式表达式）时拒绝整个快照',async()=>{
 const f=fixture({fieldHook(data,index){if(index>0)data.fields[2].expression='1';}});
 await assert.rejects(()=>f.read(),/字段结构在读取期间变化/);
 // Backend object-key and list order changes alone do not alter the field definition.
 const unchanged=fixture({fieldHook(data,index){if(index>0)data.fields.reverse();}});assert.equal((await unchanged.read()).records.length,1);
});

test('读取前后持续检查同步锁；锁失效不会返回部分快照',async()=>{
 const f=fixture();let renewals=0;
 await assert.rejects(()=>f.read({renewLock(){if(++renewals===4)throw Error('同步锁失效');}}),/同步锁失效/);
 assert.equal(f.calls.length,2);
});
