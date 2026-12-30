import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IP_OKR_SOURCE_ID,IP_OKR_TABLE_BINDINGS,parseIpOkrTable} from '../lib/ip-okr-parser.mjs';

const types={owner:'user',period:'text',weight:'number',score:'formula',timeliness:'number',quality:'number',parent:'link',title:'text'};
const at='2026-12-11T01:00:00Z';
const schema=binding=>Object.entries(binding.fieldIds).map(([name,id])=>({id,name,type:types[name]}));
const row=(binding,{id='rec_one',owner='ou_employee',name='员工甲',period=binding.month,weight=1,timeliness=8,quality=9,score=String((timeliness+quality)/2*weight*10),parent=null,title='顶层任务'}={})=>({record_id:id,fields:Object.fromEntries(Object.entries({owner:owner===null?null:[{id:owner,name}],period,weight,timeliness,quality,score,parent,title}).map(([key,value])=>[binding.fieldIds[key],value]))});
const parse=(binding,records,extra={})=>parseIpOkrTable({binding,fields:schema(binding),records,sourceId:IP_OKR_SOURCE_ID,fetchedAt:at,...extra});
const entry=(binding,records,extra={})=>parse(binding,records,extra).entries[0];

test('知识产权仅忽略完全空白的占位行，公式默认零不能阻断或计入分数',()=>{
 const m=IP_OKR_TABLE_BINDINGS[1],good=row(m),empty=row(m,{id:'blank',owner:null,period:null,title:'',weight:null,timeliness:null,quality:null,score:'0'});
 const result=parse(m,[good,empty]);assert.deepEqual(result.entries,parse(m,[good]).entries);
 assert.equal(result.excludedRecordCount,1);
 for(const [key,value] of [['title','有任务'],['period',m.month],['weight',0],['timeliness',0],['quality',0],['score','25']]){
  const bad=structuredClone(empty);bad.fields[m.fieldIds[key]]=value;
  assert.throws(()=>parse(m,[good,bad]),/负责人/);
 }
});
test('固定月份和字段绑定深冻结，两表不同周期/权重/分数字段独立读取',()=>{
 const [nov,dec]=IP_OKR_TABLE_BINDINGS;
 assert.equal(Object.isFrozen(IP_OKR_TABLE_BINDINGS),true);assert(IP_OKR_TABLE_BINDINGS.every(b=>Object.isFrozen(b)&&Object.isFrozen(b.fieldIds)));
 assert.notEqual(nov.fieldIds.period,dec.fieldIds.period);assert.notEqual(nov.fieldIds.weight,dec.fieldIds.weight);assert.notEqual(nov.fieldIds.score,dec.fieldIds.score);
 assert.equal(entry(nov,[row(nov)]).score,85);assert.equal(entry(dec,[row(dec)]).score,85);
 assert.equal(entry(nov,[row(nov)]).month,'2026-11');assert.equal(entry(dec,[row(dec)]).month,'2026-12');
 assert.deepEqual(entry(nov,[row(nov)]).recordIds,[nov.tableId+':rec_one']);
});

test('顶层有效任务按上级两项均分乘权重乘10求和，按人员分别汇总',()=>{
 const b=IP_OKR_TABLE_BINDINGS[0],result=parse(b,[row(b,{id:'rec_b',weight:.6,timeliness:10,quality:8}),row(b,{id:'rec_a',weight:.4,timeliness:9,quality:8}),row(b,{id:'rec_c',owner:'ou_other',name:'员工乙',timeliness:7.5,quality:8})]);
 assert.equal(result.recordCount,3);assert.equal(result.excludedRecordCount,0);assert.equal(result.entries.length,2);
 const a=result.entries.find(e=>e.openId==='ou_employee');assert.equal(a.score,88);assert.equal(a.ratedCount,2);assert.deepEqual(a.problems,[]);assert.deepEqual(a.recordIds,[b.tableId+':rec_a',b.tableId+':rec_b']);
 assert.equal(result.entries.find(e=>e.openId==='ou_other').score,77.5);
});

test('父记录和树形标题子任务先排除，不重复计分，也不要求子任务负责人或评分',()=>{
 const b=IP_OKR_TABLE_BINDINGS[0],records=[row(b),row(b,{id:'rec_child1',owner:null,parent:[{id:'rec_one'}],weight:.7}),row(b,{id:'rec_child2',owner:null,title:'  └ 子任务',weight:2}),row(b,{id:'rec_child3',owner:null,title:'┗ 子任务',parent:{not:'a link'}})];
 const result=parse(b,records);assert.equal(result.recordCount,4);assert.equal(result.excludedRecordCount,3);assert.equal(result.entries[0].score,85);assert.equal(result.entries[0].recordCount,1);
 assert.throws(()=>parse(b,[row(b,{parent:{id:'rec_parent'}})]),/父记录格式/);
 assert.throws(()=>parse(b,[row(b,{parent:[{id:'not_a_record'}]})]),/父记录格式/);
});

test('未评分不能使用来源公式默认0分，真实两项0分仍有效',()=>{
 const b=IP_OKR_TABLE_BINDINGS[1];
 const absent=entry(b,[row(b,{timeliness:null,quality:null,score:'0'})]);assert.equal(absent.score,null);assert.equal(absent.ratedCount,0);assert(absent.problems.some(p=>p.includes('缺少有效的上级')));
 const partial=entry(b,[row(b,{timeliness:8,quality:null,score:'0'})]);assert.equal(partial.score,null);assert.equal(partial.ratedCount,0);
 const zero=entry(b,[row(b,{timeliness:0,quality:0,score:'0'})]);assert.equal(zero.score,0);assert.equal(zero.ratedCount,1);assert.deepEqual(zero.problems,[]);
});

test('权重105%保留来源96.9的核对说明，绝不自动归一化或发布该分',()=>{
 const b=IP_OKR_TABLE_BINDINGS[0];
 const e=entry(b,[row(b,{id:'rec_a',weight:.5,timeliness:9,quality:9,score:'45'}),row(b,{id:'rec_b',weight:.55,timeliness:9.4,quality:9.472727272727273,score:'51.9'})]);
 assert.equal(e.score,null);assert.equal(e.ratedCount,2);assert(e.problems.some(p=>p.includes('105%')&&p.includes('96.9')));
});

test('同表其他人员的未填、错填月份只阻断本人固定月份，不猜测当前月',()=>{
 const b=IP_OKR_TABLE_BINDINGS[1],result=parse(b,[row(b,{id:'rec_ok',owner:'ou_ok',period:'2026年12月'}),row(b,{id:'rec_empty',owner:'ou_empty',period:null}),row(b,{id:'rec_bad',owner:'ou_bad',period:'2027-01'}),row(b,{id:'rec_invalid',owner:'ou_invalid',period:'12月'})]);
 assert(result.entries.every(e=>e.month==='2026-12'));assert.equal(result.entries.find(e=>e.openId==='ou_ok').score,85);
 assert(result.entries.find(e=>e.openId==='ou_empty').problems.some(p=>p.includes('考核周期未填')));
 for(const id of ['ou_bad','ou_invalid']){const e=result.entries.find(e=>e.openId===id);assert.equal(e.score,null);assert(e.problems.some(p=>p.includes('不匹配或格式无效')));}
});

test('权重、分数与两项评分均须在有效范围，公式与输入不一致时不能计分',()=>{
 const b=IP_OKR_TABLE_BINDINGS[0];
 for(const changes of [{weight:null},{weight:-1,score:'-85'},{timeliness:11},{quality:-1},{score:'101'},{score:'84'},{weight:'1'},{timeliness:'8'},{quality:Infinity},{score:'NaN'},{score:'0x55'},{score:'85%'},{score:'85 points'}]){
  const e=entry(b,[row(b,changes)]);assert.equal(e.score,null,JSON.stringify(changes));assert(e.problems.length>0);
 }
 const missing=entry(b,[row(b,{score:''})]);assert.equal(missing.score,null);assert(missing.problems.some(p=>p.includes('缺少百分制分数')));
});

test('顶层负责人缺失、多选或身份格式错误以及重复记录均拒绝整个来源',()=>{
 const b=IP_OKR_TABLE_BINDINGS[0];
 assert.throws(()=>parse(b,[row(b,{owner:null})]),/负责人/);assert.throws(()=>parse(b,[row(b,{owner:'wrong_identity'})]),/负责人/);
 const multi=row(b);multi.fields[b.fieldIds.owner].push({id:'ou_other',name:'员工乙'});assert.throws(()=>parse(b,[multi]),/负责人/);
 assert.throws(()=>parse(b,[row(b),row(b)]),/编号缺失或重复/);
 assert.throws(()=>parse(b,[{...row(b),record_id:''}]),/编号缺失或重复/);
});

test('字段重命名保留稳定ID绑定；类型变更、缺列、重复ID和记录投影缺列拒绝',()=>{
 const b=IP_OKR_TABLE_BINDINGS[0];assert.equal(entry(b,[row(b)],{fields:schema(b).map(f=>({...f,name:'重命名'+f.id}))}).score,85);
 for(const fields of [schema(b).slice(1),[...schema(b),schema(b)[0]],schema(b).map(f=>f.id===b.fieldIds.score?{...f,type:'text'}:f)])assert.throws(()=>parse(b,[row(b)],{fields}),/字段/);
 const missing=row(b);delete missing.fields[b.fieldIds.parent];assert.throws(()=>parse(b,[missing]),/字段投影不完整/);
 assert.throws(()=>parse({...b,month:'12月'},[row(b)]),/固定考核月份配置/);
});

test('指纹对记录顺序、抓取时间和字段名称稳定，输入变化及跨表月份会改变指纹',()=>{
 const [b,d]=IP_OKR_TABLE_BINDINGS,rows=[row(b,{id:'rec_a',weight:.5}),row(b,{id:'rec_b',weight:.5})];
 const first=entry(b,rows),second=entry(b,[...rows].reverse(),{fetchedAt:'2027-01-01T00:00:00Z',fields:schema(b).reverse().map(f=>({...f,name:'改名'}))});
 assert.match(first.fingerprint,/^[a-f0-9]{64}$/);assert.equal(first.fingerprint,second.fingerprint);
 const changed=structuredClone(rows);changed[0].fields[b.fieldIds.title]='任务内容已变更';assert.notEqual(entry(b,changed).fingerprint,first.fingerprint);
 const rerated=structuredClone(rows);rerated[0].fields[b.fieldIds.timeliness]=9;rerated[0].fields[b.fieldIds.score]='45';assert.notEqual(entry(b,rerated).fingerprint,first.fingerprint);
 assert.notEqual(entry(d,[row(d,{id:'rec_a',weight:.5}),row(d,{id:'rec_b',weight:.5})]).fingerprint,first.fingerprint);
 assert.equal(entry(b,[...rows,row(b,{id:'rec_child',title:'└ 新子任务',owner:null})]).fingerprint,first.fingerprint);
});
