import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IP_OKR_SOURCE,readIpOkrSnapshot} from '../local/ip-okr-source.mjs';
import {IP_OKR_SOURCE_ID,IP_OKR_TABLE_BINDINGS} from '../lib/ip-okr-parser.mjs';

const types={owner:'user',period:'text',weight:'number',score:'formula',timeliness:'number',quality:'number',parent:'link',title:'text'};
const clone=value=>structuredClone(value);
const schema=binding=>Object.entries(binding.fieldIds).map(([name,id])=>({id,name,type:types[name]}));
const row=(binding,{id='rec_one',owner='ou_employee',period=binding.month,weight=1,timeliness=8,quality=9,score=String((timeliness+quality)/2*weight*10),parent=null,title='顶层任务'}={})=>({record_id:id,fields:Object.fromEntries(Object.entries({owner:owner===null?null:[{id:owner,name:'员工甲'}],period,weight,timeliness,quality,score,parent,title}).map(([role,value])=>[binding.fieldIds[role],value]))});
function fixture({source={...IP_OKR_SOURCE,autoDiscover:false},rows={},tablePageSize=300,onRead}={}){
 const calls=[],bindings=source.tables,byId=new Map(bindings.map(b=>[b.tableId,b])),revs=new Map(bindings.map((b,i)=>[b.tableId,100+i]));let renewed=0,clocks=0;
 const request=async(path,body)=>{
  assert.equal(body,undefined);const url=new URL('https://open.feishu.cn/open-apis'+path);calls.push(url);
  const offset=Number(url.searchParams.get('offset'));
  let data;
  if(url.pathname.endsWith('/tables')){
   const listed=bindings.map(b=>({id:b.tableId,name:'固定来源表',rev:revs.get(b.tableId)}));
   data={tables:listed.slice(offset,offset+tablePageSize),total:listed.length};
  }else{
   const tableId=url.pathname.split('/tables/')[1]?.split('/')[0],binding=byId.get(tableId);assert(binding,'Unexpected table');
   const fields=schema(binding);
   if(url.pathname.endsWith('/fields'))data={fields,total:fields.length};
   else{
    assert(url.pathname.endsWith('/records'));const ids=url.searchParams.getAll('field_id'),records=rows[tableId]||[row(binding)];
    data={timezone:'Asia/Shanghai',rev:revs.get(tableId),fields:ids.map(id=>fields.find(f=>f.id===id).name),field_id_list:ids,field_type_list:ids.map(id=>fields.find(f=>f.id===id).type),record_id_list:records.map(r=>r.record_id),data:records.map(r=>ids.map(id=>r.fields[id])),has_more:false,query_context:{field_scope:'selected_fields',record_scope:'all_records'}};
   }
  }
  const result={code:0,data};if(onRead)await onRead({url,result,calls});return result;
 };
 return {calls,get renewed(){return renewed;},get clocks(){return clocks;},read:overrides=>readIpOkrSnapshot({source,request,renewLock(){renewed++;},clock(){clocks++;return new Date('2031-04-05T01:02:03Z');},...overrides})};
}

test('知识产权两张明确年月表一次汇总，保留各表审计元数据及统一抓取时间',async()=>{
 const [nov,dec]=IP_OKR_TABLE_BINDINGS;
 const f=fixture({rows:{[nov.tableId]:[row(nov),row(nov,{id:'rec_child',title:'└ 子任务',owner:null})],[dec.tableId]:[row(dec,{timeliness:8,quality:8})]}}),snapshot=await f.read();
 assert.equal(snapshot.sourceId,IP_OKR_SOURCE_ID);assert.equal(snapshot.fetchedAt,'2031-04-05T01:02:03.000Z');assert.equal(f.clocks,1);
 assert.deepEqual(snapshot.entries.map(e=>[e.month,e.openId,e.score]),[['2026-11','ou_employee',85],['2026-12','ou_employee',80]]);
 assert.equal(snapshot.recordCount,3);assert.equal(snapshot.excludedRecordCount,1);
 assert.deepEqual(snapshot.tables,[{tableId:nov.tableId,month:'2026-11',rev:100,recordCount:2,excludedRecordCount:1},{tableId:dec.tableId,month:'2026-12',rev:101,recordCount:1,excludedRecordCount:0}]);
 assert(snapshot.entries.every(e=>e.recordIds[0].startsWith(snapshot.tables.find(t=>t.month===e.month).tableId+':')));
 assert(f.calls.at(-1).pathname.endsWith('/tables'));assert.equal(f.renewed,14);
});

test('真实来源指向部门及看板，读取仅用每月表投影，绝不继承旧客服视图',async()=>{
 assert.equal(IP_OKR_SOURCE.sourceId,'intellectual-property-okr');assert.equal(IP_OKR_SOURCE.sourceName,'知识产权法务部 OKR 多维表格');
 assert.equal(IP_OKR_SOURCE.departmentPath,'职能中心 > 知识产权法务部');assert.equal(IP_OKR_SOURCE.hour,9);assert.equal(IP_OKR_SOURCE.timezone,'Asia/Shanghai');
 assert.match(IP_OKR_SOURCE.sourceUrl,/table=blkIcVTo4NZWZFme$/);
 const f=fixture({source:{...IP_OKR_SOURCE,autoDiscover:false,viewId:'vew_customer_service',tableId:'tbl_customer_service'}});await f.read();
 const records=f.calls.filter(c=>c.pathname.endsWith('/records'));assert.equal(records.length,2);
 assert(records.every(c=>!c.searchParams.has('view_id')&&!c.pathname.includes('tbl_customer_service')));
 for(let i=0;i<records.length;i++)assert.deepEqual(records[i].searchParams.getAll('field_id'),Object.values(IP_OKR_TABLE_BINDINGS[i].fieldIds));
});

test('未评分的12月保持未齐，不改变已读11月有效总分或猜测机器当前月份',async()=>{
 const dec=IP_OKR_TABLE_BINDINGS[1],f=fixture({rows:{[dec.tableId]:[row(dec,{period:null,weight:null,timeliness:null,quality:null,score:'0'})]}}),snapshot=await f.read();
 assert.equal(snapshot.entries[0].month,'2026-11');assert.equal(snapshot.entries[0].score,85);
 assert.equal(snapshot.entries[1].month,'2026-12');assert.equal(snapshot.entries[1].score,null);assert(snapshot.entries[1].problems.length>0);
});

test('任何月份读取失败拒绝整个来源，不输出第一张已完成的部分快照',async()=>{
 const failedTable=IP_OKR_TABLE_BINDINGS[1].tableId;
 const f=fixture({onRead({url}){if(url.pathname.includes(failedTable)&&url.pathname.endsWith('/records'))throw Error('来源接口失败');}});
 await assert.rejects(()=>f.read(),/来源接口失败/);
 assert(f.calls.some(c=>c.pathname.includes(IP_OKR_TABLE_BINDINGS[0].tableId)&&c.pathname.endsWith('/records')));
 assert(!f.calls.some(c=>c.pathname.endsWith('/tables')));
});

test('读取全部月份后再次核对版本；任一表改变、缺失或rev无效时整源失败',async()=>{
 for(const mutate of [
  data=>{data.tables[0].rev++;},
  data=>{data.tables.splice(0,1);data.total--;},
  data=>{data.tables[1].rev='101';},
  data=>{delete data.tables[1].rev;}
 ]){
  const f=fixture({onRead({url,result}){if(url.pathname.endsWith('/tables'))mutate(result.data);}});
  await assert.rejects(()=>f.read(),/不存在或版本/);
  assert.equal(f.calls.filter(c=>c.pathname.endsWith('/records')).length,2);
 }
});

test('来源目录按total完整分页后才核对所有已读表版本',async()=>{
 const f=fixture({tablePageSize:1});const snapshot=await f.read();assert.equal(snapshot.entries.length,2);
 assert.deepEqual(f.calls.filter(c=>c.pathname.endsWith('/tables')).map(c=>c.searchParams.get('offset')),['0','1']);
});

test('目录重复、分页中断、数量变化或缺少完整性标志均拒绝',async()=>{
 const cases=[
  ({result})=>{result.data.tables[1]=clone(result.data.tables[0]);},
  ({result})=>{result.data.tables=[];},
  ({result})=>{delete result.data.total;},
  ({url,result})=>{if(url.searchParams.get('offset')==='1')result.data.total=3;}
 ];
 for(let i=0;i<cases.length;i++){
  const f=fixture({tablePageSize:i===3?1:300,onRead(ctx){if(ctx.url.pathname.endsWith('/tables'))cases[i](ctx);}});
  await assert.rejects(()=>f.read(),/目录/);
 }
});

test('重复数据表、未绑定年份或不完整字段在网络前拒绝',async()=>{
 for(const tables of [[IP_OKR_TABLE_BINDINGS[0],IP_OKR_TABLE_BINDINGS[0]],[{...IP_OKR_TABLE_BINDINGS[0],month:'11月'}],[{...IP_OKR_TABLE_BINDINGS[0],fieldIds:null}],[]]){
  const f=fixture({source:{...IP_OKR_SOURCE,tables}});await assert.rejects(()=>f.read(),/绑定|年月/);assert.equal(f.calls.length,0);
 }
});

test('两张表重复关联同一人员同一月份时拒绝，避免覆盖或重复计分',async()=>{
 const source={...IP_OKR_SOURCE,autoDiscover:false,tables:IP_OKR_TABLE_BINDINGS.map(b=>({...b,fieldIds:{...b.fieldIds},month:'2026-11'}))};
 const f=fixture({source});await assert.rejects(()=>f.read(),/人员月份.*重复/);assert(!f.calls.some(c=>c.pathname.endsWith('/tables')));
});

test('最后版本核对之前和之后仍检查同步锁，过期不返回结果',async()=>{
 let checks=0;const f=fixture();
 await assert.rejects(()=>f.read({renewLock(){if(++checks===14)throw Error('同步锁已失效');}}),/同步锁已失效/);
 assert(f.calls.at(-1).pathname.endsWith('/tables'));
});
