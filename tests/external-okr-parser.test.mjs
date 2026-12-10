import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EXTERNAL_OKR_FIELD_IDS,parseExternalOkrSnapshot,resolveExternalOkrFields} from '../lib/external-okr-parser.mjs';

const names={owner:'负责人',period:'周期标准',periodSelect:'OKR周期',weight:'权重',score:'工作事项百分制总分',timeliness:'上级时效',quality:'上级质量',excluded:'历史排除',pending:'待核对',recordType:'考核记录类型',scope:'考核范围'};
const schema=()=>Object.entries(EXTERNAL_OKR_FIELD_IDS).map(([key,field_id])=>({field_id,field_name:names[key]}));
const number=value=>({type:2,value:[value]});
function record(id,{openId='ou_employee',name='测试员工',month='2026年11月',weight=1,timeliness=8,quality=9,...rest}={}){
 const raw={owner:[{id:openId,name}],period:{type:1,value:[{type:'text',text:month}]},periodSelect:month,weight,score:number(timeliness===null||quality===null?0:10*(timeliness+quality)/2*weight),timeliness,quality,excluded:false,pending:false,recordType:'月度考核',scope:number(1),...rest};
 return {record_id:id,fields:Object.fromEntries(Object.entries(raw).map(([key,value])=>[names[key],value]))};
}
const parse=records=>parseExternalOkrSnapshot({fields:schema(),records,fetchedAt:'2026-12-10T01:00:00Z'});
test('按员工与显式考核月份汇总原表百分制贡献分，0分有效且不推断当前月份',()=>{
 const snapshot=parse([record('a',{weight:.25,timeliness:0,quality:0}),record('b',{weight:.75,timeliness:8,quality:8}),record('c',{openId:'ou_other',month:'2026年10月',timeliness:0,quality:0})]);
 assert.equal(snapshot.entries.find(e=>e.openId==='ou_employee').score,60);
 assert.equal(snapshot.entries.find(e=>e.openId==='ou_other').score,0);
 assert.equal(snapshot.entries.find(e=>e.openId==='ou_other').month,'2026-10');
 assert.deepEqual(snapshot.entries.find(e=>e.openId==='ou_employee').recordIds,['a','b']);
});
test('缺上级任一分数保持未完成，公式默认0不当作已评分',()=>{
 const [entry]=parse([record('a',{timeliness:null,quality:9})]).entries;
 assert.equal(entry.score,null);assert.equal(entry.ratedCount,0);assert.equal(entry.recordCount,1);
});
test('分数公式、权重、上级评分和范围边界异常按员工阻断，不影响另一合法员工',()=>{
 for(const patch of [{weight:.9},{timeliness:11},{quality:-1},{score:number(90)},{score:{type:2,value:['85']}},{weight:'1'}]){
  const snapshot=parse([record('bad',patch),record('good',{openId:'ou_other'})]);
  const bad=snapshot.entries.find(e=>e.openId==='ou_employee'),good=snapshot.entries.find(e=>e.openId==='ou_other');
  assert.equal(bad.score,null);assert(bad.problems.length);assert.equal(good.score,85);
 }
});
test('历史排除、待核对、非考核类型与范围0不计分；不按其他资料检查提示阻止已评分数据',()=>{
 const snapshot=parse([record('good'),record('excluded',{excluded:true,weight:1}),record('pending',{pending:true}),record('summary',{recordType:'共同任务汇总（不计分）'}),record('scope0',{scope:number(0)}),record('history',{recordType:'历史待核对'})]);
 assert.equal(snapshot.entries[0].score,85);assert.equal(snapshot.excludedRecordCount,5);assert.equal(snapshot.entries[0].recordCount,1);
});
test('负责人、月份、重复记录与缺失/错误范围公式使整个快照失败，避免部分覆盖',()=>{
 for(const records of [[record('dup'),record('dup')],[record('a',{owner:[]})],[record('a',{owner:[{id:'ou_a'},{id:'ou_b'}]})],[record('a',{periodSelect:'2026年10月'})],[record('a',{periodSelect:null})],[record('a',{scope:null})],[record('a',{scope:{type:2,value:['#ERROR!']}})]])assert.throws(()=>parse(records));
 assert.throws(()=>parseExternalOkrSnapshot({fields:schema().slice(1),records:[record('a')]}),/缺少已绑定字段/);
});
test('固定字段ID适应改列名，指纹不受读取时间、记录顺序或字段对象顺序影响',()=>{
 const first=parse([record('a',{weight:.5}),record('b',{weight:.5})]);
 const renamed=schema().map(field=>({...field,field_name:'改名_'+field.field_name})),records=[record('b',{weight:.5}),record('a',{weight:.5})].map(row=>({...row,fields:Object.fromEntries(Object.entries(row.fields).reverse().map(([key,v])=>['改名_'+key,v]))}));
 const second=parseExternalOkrSnapshot({fields:renamed,records,fetchedAt:'2026-12-11T01:00:00Z'});
 assert.equal(first.entries[0].fingerprint,second.entries[0].fingerprint);
 const changed=parse([record('a',{weight:.5,timeliness:9}),record('b',{weight:.5})]);assert.notEqual(first.entries[0].fingerprint,changed.entries[0].fingerprint);
 const incomplete=parse([record('a',{weight:.5,timeliness:null}),record('b',{weight:.5})]);assert.notEqual(first.entries[0].fingerprint,incomplete.entries[0].fingerprint);
 assert.equal(resolveExternalOkrFields(renamed).owner,'改名_负责人');
});
test('支持原公式浮点误差但不接受跨月或多值公式',()=>{
 const entry=parse([record('a',{weight:.3,timeliness:9,quality:9,score:number(26.999999999999996)}),record('b',{weight:.7,timeliness:8,quality:8})]).entries[0];assert.equal(entry.score,83);
 assert.throws(()=>parse([record('a',{period:{type:1,value:[{type:'text',text:'2026年11月、2026年12月'}]}})]),/月份/);
 assert.equal(parse([record('a',{score:{type:2,value:[80,90]}})]).entries[0].score,null);
});
