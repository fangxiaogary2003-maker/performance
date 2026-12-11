import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseIpOkrTableName,resolveIpOkrDiscoveryFields,inferIpOkrMonth} from '../lib/ip-okr-discovery.mjs';
import {IP_OKR_TABLE_BINDINGS,parseIpOkrTable} from '../lib/ip-okr-parser.mjs';

const definitions={owner:['负责人','user'],period:['考核周期','text'],weight:['权重','number'],score:['百分制分数','formula'],timeliness:['上级评价时效分','number'],quality:['上级评价质量分','number'],parent:['父记录','link'],title:['KR（关键结果）','text']};
const newIds=Object.fromEntries(Object.keys(definitions).map(role=>[role,'fld_new_'+role]));
const schema=(ids=newIds)=>Object.entries(definitions).map(([role,[name,type]])=>({id:ids[role],name,type}));
const row=(period,{id='rec_one',parent=null,title='顶层任务',ids=newIds}={})=>({record_id:id,fields:{[ids.owner]:[{id:'ou_employee',name:'员工甲'}],[ids.period]:period,[ids.weight]:1,[ids.score]:'85',[ids.timeliness]:8,[ids.quality]:9,[ids.parent]:parent,[ids.title]:title}});
const infer=(name,records,fieldIds=newIds)=>inferIpOkrMonth({name,records,fieldIds});
const errorCode=code=>error=>error.status===409&&error.code==='IP_OKR_DISCOVERY_'+code;

test('仅识别精确月度OKR表名，保留显式年份与无年份两种含义',()=>{
 for(const [name,expected]of [
  ['1月OKR',{year:null,monthNumber:1}],['01月OKR',{year:null,monthNumber:1}],['12月 OKR',{year:null,monthNumber:12}],
  ['2027年1月OKR',{year:2027,monthNumber:1}],['2027年01月 OKR',{year:2027,monthNumber:1}],['2027-01 OKR',{year:2027,monthNumber:1}],
  [' 2028-02OKR ',{year:2028,monthNumber:2}],['9月okr',{year:null,monthNumber:9}]
 ])assert.deepEqual(parseIpOkrTableName(name),expected,name);
 for(const name of ['待分配事项','法务部分OKR','1月OKR副本','副本1月OKR','周报','1月周报OKR','2027年1月OKR归档','13月OKR','0月OKR','2027-1 OKR','2027-13 OKR','0000年1月OKR','2027年1月OKR\n',null,1])assert.equal(parseIpOkrTableName(name),null,String(name));
});

test('新的1月和2月字段ID可按原模板名称及类型独立解析',()=>{
 assert.deepEqual(resolveIpOkrDiscoveryFields(schema()),newIds);
 const feb=Object.fromEntries(Object.keys(newIds).map(role=>[role,'fld_feb_'+role]));
 assert.deepEqual(resolveIpOkrDiscoveryFields(schema(feb)),feb);
 assert.deepEqual(resolveIpOkrDiscoveryFields([...schema().reverse(),{id:'fld_extra',name:'情况说明',type:'text'}]),newIds);
});

test('复制原模板时已知稳定字段ID允许重命名，不要求每月重复人工绑定',()=>{
 for(const binding of IP_OKR_TABLE_BINDINGS){
  const renamed=schema(binding.fieldIds).map(field=>({...field,name:'重命名'+field.id}));
  assert.deepEqual(resolveIpOkrDiscoveryFields(renamed),binding.fieldIds);
 }
 const dec=IP_OKR_TABLE_BINDINGS[1],mixed={...dec.fieldIds,period:newIds.period,weight:newIds.weight,score:newIds.score};
 assert.deepEqual(resolveIpOkrDiscoveryFields(schema(mixed).map(field=>Object.values(newIds).includes(field.id)?field:{...field,name:'改名'+field.id})),mixed);
});

test('重复字段ID、同名候选、同角色多个已知ID或身份和名称冲突均拒绝',()=>{
 const dec=IP_OKR_TABLE_BINDINGS[1],nov=IP_OKR_TABLE_BINDINGS[0];
 for(const fields of [
  [...schema(),schema()[0]],
  [...schema(),{id:'fld_duplicate_owner',name:'负责人',type:'user'}],
  [...schema(dec.fieldIds),{id:nov.fieldIds.period,name:'旧考核周期',type:'text'}],
  [...schema(dec.fieldIds).map(f=>({...f,name:'改名'+f.id})),{id:'fld_conflicting_owner',name:'负责人',type:'user'}]
 ])assert.throws(()=>resolveIpOkrDiscoveryFields(fields),errorCode('FIELD_AMBIGUOUS'));
});

test('字段类型变化不能静默回退到同名新字段，缺少原模板列明确报错',()=>{
 const dec=IP_OKR_TABLE_BINDINGS[1];
 assert.throws(()=>resolveIpOkrDiscoveryFields(schema().map(f=>f.id===newIds.score?{...f,type:'number'}:f)),errorCode('FIELD_TYPE'));
 assert.throws(()=>resolveIpOkrDiscoveryFields(schema(dec.fieldIds).map(f=>f.id===dec.fieldIds.period?{...f,type:'select'}:f)),errorCode('FIELD_TYPE'));
 assert.throws(()=>resolveIpOkrDiscoveryFields(schema().filter(f=>f.id!==newIds.parent)),errorCode('FIELD_MISSING'));
 for(const fields of [null,[{id:'fld_broken',name:'考核周期'}]])assert.throws(()=>resolveIpOkrDiscoveryFields(fields),errorCode('FIELD_SCHEMA'));
});

test('跨年1月、2月由实际考核周期确定年份，不依赖当前日期',()=>{
 assert.equal(infer('1月OKR',[row('2027年1月')]),'2027-01');
 assert.equal(infer('02月OKR',[row('2027-02')]),'2027-02');
 assert.equal(infer('12月OKR',[row('2026年12月')]),'2026-12');
 assert.equal(infer('1月OKR',[row('2039-01')]),'2039-01');
 assert.equal(infer('1月OKR',[row('1998年1月')]),'1998-01');
});

test('无年份表名的空表或全空周期不推测年份；显式年月表名可确定空表月份',()=>{
 assert.equal(infer('1月OKR',[]),null);
 assert.equal(infer('1月OKR',[row(null),row(' ',{id:'rec_two'})]),null);
 assert.equal(infer('2027年1月OKR',[]),'2027-01');
 assert.equal(infer('2027-02 OKR',[row(null)]),'2027-02');
});

test('同表明确周期可以提供年份锚点，但后续解析仍阻断未填周期的员工',()=>{
 const records=[row(null),row('2027年1月',{id:'rec_two'})];
 const month=infer('1月OKR',records);assert.equal(month,'2027-01');
 const binding={tableId:'tbl_future_jan',month,fieldIds:newIds};
 const parsed=parseIpOkrTable({binding,fields:schema(),records});
 assert.equal(parsed.entries.length,1);assert.equal(parsed.entries[0].month,'2027-01');assert.equal(parsed.entries[0].score,null);assert(parsed.entries[0].problems.some(p=>p.includes('考核周期未填')));
});

test('复制上月周期、显式表名年份冲突、同表跨年或跨月均拒绝',()=>{
 for(const [name,periods]of [
  ['1月OKR',['2026-12']],['2027年1月OKR',['2026-01']],['2027-02 OKR',['2027-01']],
  ['1月OKR',['2027-01','2028-01']],['1月OKR',['2027-01','2027-02']]
 ])assert.throws(()=>infer(name,periods.map((period,i)=>row(period,{id:'rec_'+i}))),errorCode('PERIOD_CONFLICT'));
});

test('非空的非法或无年份周期不会当成空白跳过',()=>{
 for(const period of ['1月','2027/01','2027-1','2027年13月','0000年1月',202701,['2027-01'],{text:'2027-01'},false])assert.throws(()=>infer('1月OKR',[row(period)]),errorCode('PERIOD_INVALID'));
 assert.throws(()=>infer('周报',[row('2027-01')]),errorCode('TABLE_NAME'));
});

test('子任务的旧周期与空周期均排除，不为父级月表提供错误年份',()=>{
 const records=[row('2027-01'),row('2026-12',{id:'rec_child',parent:[{id:'rec_one'}]}),row('错误周期',{id:'rec_tree',title:' └ 子任务'})];
 assert.equal(infer('1月OKR',records),'2027-01');
 assert.equal(infer('1月OKR',[row('2026-01',{title:'┗ 子任务'})]),null);
 assert.equal(infer('2027年1月OKR',[row('2026-01',{parent:[{id:'rec_parent'}]})]),'2027-01');
});

test('记录结构、重复ID、层级投影缺失及不可判断的父记录明确报错',()=>{
 const missing=row('2027-01');delete missing.fields[newIds.parent];
 for(const records of [null,[null],[{...row('2027-01'),record_id:''}],[row('2027-01'),row('2027-01')],[missing],[row('2027-01',{title:3})],[row('2027-01',{parent:{id:'rec_parent'}})],[row('2027-01',{parent:[{id:'not_record'}]})]])assert.throws(()=>infer('1月OKR',records),errorCode('RECORD_INVALID'));
 for(const fieldIds of [null,{period:'fld_period'},{...newIds,parent:newIds.period}])assert.throws(()=>infer('1月OKR',[],fieldIds),errorCode('FIELD_SCHEMA'));
});
