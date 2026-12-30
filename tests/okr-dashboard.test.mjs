import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boardFor,boardTotal,readBoard} from '../local/okr-dashboard.mjs';
const board={dashboardId:'blkFixture',blockId:'chtTest'};
const p={name:'测试甲',active:true},s={people:[p]},source={sourceId:'customer-service-okr',appToken:'example'};
const e={openId:'ou_1',month:'2027-01',score:81,problems:[]};
async function chart(scores,{plan=false,metric=plan?'单项得分*权重':'工作事项百分制总分',rollup='SUM'}={}){
 const cfg={table_name:plan?'计划OKR':'客服组OKR',series:[{field_name:metric,rollup}]};
 const dimensions=[{alias:'user',field_name:plan?'负责人 (人员 )':'负责人'}];
 if(plan)dimensions.unshift({alias:'period',field_name:'OKR周期'});
 const data={dimensions,measures:[{alias:'num',aggregation:'sum',field_name:metric}],
  main_data:scores.map(([name,value,period])=>({num:{value},user:{value:name},period:{value:period}}))};
 let count=0;
 const r=await readBoard(plan?{...source,sourceId:'demand-planning-okr'}:source,board,async path=>{
  count++;assert.match(path,/^\/base\/v3\/bases\/example\/dashboards\//);
  return {data:path.endsWith('/data')?data:{block_id:board.blockId,data_config:cfg}};
 },()=>{});
 assert.equal(count,2);return r;
}
test('同一来源只能绑定同一个已核实的看板，禁止跨来源复用配置',()=>{
 const link={sourceId:source.sourceId,dashboard:board};
 assert.deepEqual(boardFor({externalOkrLinks:[link,link]},link.sourceId),board);
 assert.equal(boardFor({externalOkrLinks:[link]},'other'),null);
 assert.throws(()=>boardFor({externalOkrLinks:[link,{...link,dashboard:{...board,blockId:'chtSecond'}}]},link.sourceId));
});
test('带月份的计划组看板按别名取值，十分制换算百分制并核对年份',async()=>{
 const d=await chart([[p.name,8.1,'2027年1月'],[p.name,9.2,'2028年1月']],{plan:true});
 assert.equal(boardTotal(d,s,p,e.month,e,[e]).score,81);
 assert.equal(boardTotal(d,s,p,'2028-01',e,[e]).score,null);
 assert.equal(boardTotal(d,s,p,'2027-02',null,[e]).score,null);
});
test('无年月的累计柱不得当作单一月份分数，按同一飞书账号拆分已核实总分',async()=>{
 const d=await chart([[p.name,168]]);
 const next={...e,month:'2027-02',score:87};
 for(const x of [e,next]){
  const result=boardTotal(d,s,p,x.month,x,[e,next]);
  assert.equal(result.score,x.score);assert.equal(result.origin,'monthly');
 }
 assert.equal(boardTotal(d,s,p,e.month,e,[e,{...next,openId:'ou_2'}]).score,null);
});
test('真实零分可以核对，未评分的默认零和非数值不允许写入',async()=>{
 const d=await chart([[p.name,0]]);
 assert.equal(boardTotal(d,s,p,e.month,{...e,score:0},[e]).score,0);
 assert.equal(boardTotal(d,s,p,e.month,{...e,score:null},[e]).score,null);
 assert.equal(boardTotal(await chart([[p.name,'81']]),s,p,e.month,e,[e]).score,null);
});
test('重复姓名、重复看板行和汇总列变更不能按姓名自动认领',async()=>{
 const d=await chart([[p.name,81]]);
 assert.equal(boardTotal(d,s,p,e.month,e,[e]).origin,'chart');
 assert.equal(boardTotal(d,{people:[p,{...p}]},p,e.month,e,[e]).score,null);
 assert.equal(boardTotal(await chart([[p.name,80],[p.name,81]]),s,p,e.month,e,[e]).score,null);
 await assert.rejects(chart([],{metric:'完成率'}));await assert.rejects(chart([],{rollup:'AVG'}));
});
