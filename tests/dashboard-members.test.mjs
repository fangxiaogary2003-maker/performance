import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monthlyTotals,productTotals,periodKey} from '../local/dashboard-members.mjs';
import {boardTotal,readBoard} from '../local/okr-dashboard.mjs';
const person={id:'one',name:'例甲',active:true,feishuOpenId:'ou_one'};
const state={people:[person]},pins=[{openId:person.feishuOpenId,employeeId:person.id}];
const who=[{id:'ou_one'}],row=[who,'2027年1月',85,1,9,8];
const design='design-lead-okr',sales='sales-lead-okr',wang='amazon-first-team-okr';
test('设计组成员按自动月份分年，不导入任务内容和其他人',()=>{
 const xs=monthlyTotals(design,pins,[[...row,'纳入'],[who,'2028年1月',90,1,9,9,'纳入'],[...row,''],[[{id:'ou_two'}],...row.slice(1),'纳入']]);
 assert.deepEqual(xs.map(x=>[x.month,x.score]),[['2027-01',85],['2028-01',90]]);
 assert(!xs[0].recordIds&&!xs[0].tasks);assert.equal(periodKey(['2027年10月']),'2027-10');
 assert.equal(periodKey('1月'),'');assert.equal(periodKey(['2027年1月','2027年2月']),'');
});
test('销售支持按看板百分制取分，空任务不稀释，未完成、多人和缺权重不取分',()=>{
 const partial=[who,'2027年1月',42.5,0.5,9,8];
 const total=(...rows)=>monthlyTotals(sales,pins,rows)[0].score;
 assert.equal(total(partial,partial,[who,'2027年1月',0,null,null,null]),85);
 assert.equal(total(partial),null);assert.equal(total([who,'2027年1月',0,1,null,null]),null);
 assert.equal(total([who,'2027年1月',0,1,0,0]),0);
 assert.equal(total([[...who,{id:'ou_two'}],...row.slice(1)]),null);
 assert.equal(total([who,'2027年1月',88,1,9,8]),null);
});
test('亚马逊一组严格执行图表四个筛选条件，百分制不再乘十',()=>{
 const xs=monthlyTotals(wang,pins,[[...row,'参与评分',0,null],[...row,'免考',0,null],[...row,'参与评分',1,null],
 [...row,'参与评分',0,['是']],[who,'',85,1,9,8,'参与评分',0,null]]);
 assert.equal(xs.length,1);assert.equal(xs[0].score,85);
});
test('亚马逊看板变更筛选条件后不中途放宽范围',async()=>{
 const cfg={table_name:'王乃盈组OKR',series:[{field_name:'百分制分数',rollup:'SUM'}],filter:{conjunction:'and',conditions:[
  {field_name:'OKR周期',operator:'isNotEmpty'},{field_name:'早于10月OKR',operator:'isEmpty'},
  {field_name:'评分参与状态',operator:'is',value:['参与评分']},{field_name:'流程测试',operator:'is',value:['0']}]}};
 const request=async path=>({data:path.endsWith('/data')?{dimensions:[{alias:'n',field_name:'负责人'}],measures:[{alias:'v',field_name:'百分制分数',aggregation:'sum'}],main_data:[]}:{block_id:'chtOne',data_config:cfg}});
 const load=()=>readBoard({appToken:'test',sourceId:wang},{dashboardId:'blkOne',blockId:'chtOne'},request,()=>{});
 await load();cfg.filter.conditions.pop();await assert.rejects(load(),/看板/);
});
test('看板切片器停在旧月份时使用同一列已核对的本月汇总，拒绝当月冲突',()=>{
 const [e]=monthlyTotals(sales,pins,[row]);
 const chart={period:'OKR周期',rows:new Map([[JSON.stringify(['例甲','2026-12']),90]])};
 const value=()=>boardTotal(chart,state,person,'2027-01',e,[e]).score;
 assert.equal(value(),85);
 chart.rows.set(JSON.stringify(['例甲','2027-01']),91);assert.equal(value(),null);
});
test('产品周报不可作为产品OKR替代来源，图表缺年月时不猜月份',async()=>{
 const request=async()=>({data:{tables:[{name:'产品周报'}],total:1}});
 const chart={rows:new Map([[JSON.stringify(['例甲','']),98]])};
 const value=()=>productTotals({appToken:'test'},pins,state,chart,request,()=>{});
 assert.deepEqual(await value(),[]);
 chart.period='OKR周期';chart.rows=new Map([[JSON.stringify(['例甲','2027-02']),88],[JSON.stringify(['例乙','2027-02']),99]]);
 assert.deepEqual((await value()).map(x=>[x.month,x.score]),[['2027-02',88]]);
});

test('产品看板开放数据表后自动按飞书人员、工作年月取百分制，隔离其他人和空白月份',async()=>{
 const fields=[{name:'被考核人',id:'u',type:'user'},{name:'OKR周期',id:'m',type:'select'},{name:'百分制',id:'s',type:'formula'}];
 const request=async path=>{
  if(path.includes('/tables?'))return {data:{tables:[{name:'产品周报',id:'weekly'},{name:'产品OKR',id:'formal'}],total:2}};
  assert(path.includes('/tables/formal/'));
  if(path.includes('/fields?'))return {data:{fields,total:3}};
  const data=[[who,['2027年1月'],35],[who,['2027年1月'],50],[who,['2027年2月'],0],[[{id:'ou_two'}],['2027年1月'],65],[who,['2028年1月'],82]];
  return {data:{fields:fields.map(f=>f.name),field_id_list:fields.map(f=>f.id),field_type_list:fields.map(f=>f.type),record_id_list:data.map((_,i)=>'row'+i),rev:5,timezone:'Asia/Shanghai',has_more:false,data}};
 };
 const totals=await productTotals({appToken:'test'},pins,state,{rows:new Map()},request,()=>{});
 assert.deepEqual(totals.map(e=>[e.month,e.score]),[['2027-01',85],['2027-02',null],['2028-01',82]]);
});
