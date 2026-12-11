import {test} from 'node:test';
import assert from 'node:assert/strict';
import {STANDARD_OKR_PROFILES,parseStandardOkr} from '../lib/seven-standard-okr.mjs';

const at='2026-12-11T01:00:00Z';
const schema=profile=>Object.entries(profile.fieldIds).map(([role,id])=>({id,name:role,type:profile.types[role]}));
const row=(profile,changes={},id='rec_one')=>{
 const native={owner:profile.ownerKind==='mappedSelect'?['员工甲']:[{id:'ou_employee',name:'员工甲'}],period:profile.types.period==='select'?['2026年11月']:'2026年11月',weight:profile.weightDivisor,timeliness:profile.types.timeliness==='text'?'8':8,quality:profile.types.quality==='text'?'9':9,score:profile.scoreMultiplier===1?'85':profile.types.score==='formula'?'8.5':8.5,singleScore:8.5,excluded:false,included:'1',completion:'评分完成',...changes};
 return {record_id:id,fields:Object.fromEntries(Object.entries(profile.fieldIds).map(([role,fieldId])=>[fieldId,native[role]??null]))};
};
const parse=(profile,records,extra={})=>parseStandardOkr({fields:schema(profile),records,profile,sourceId:profile.key+'-okr',fetchedAt:at,...extra});
const first=(profile,records,extra={})=>parse(profile,records,extra).entries[0];
const mappedWarehouse=()=>({...STANDARD_OKR_PROFILES.warehouse,ownerMap:{'员工甲':{openId:'ou_employee',name:'员工甲'}}});

test('固定源字段、类型与单位深冻结，不根据列名识别或复用父子过滤',()=>{
 assert(Object.isFrozen(STANDARD_OKR_PROFILES));
 for(const p of Object.values(STANDARD_OKR_PROFILES)){assert(Object.isFrozen(p.fieldIds));assert(Object.isFrozen(p.filters));assert(!Object.hasOwn(p.fieldIds,'parent'));}
 assert.equal(STANDARD_OKR_PROFILES.warehouse.weightDivisor,100);
 assert.equal(STANDARD_OKR_PROFILES.planning.fieldIds.owner,'fldZPUfBK6');
 for(const p of [STANDARD_OKR_PROFILES.product,STANDARD_OKR_PROFILES.website,STANDARD_OKR_PROFILES.planning])assert.equal(first(p,[row(p)]).score,85);
});

test('经理评分贡献按显式人员和月份独立合计，不用抓取时间限定当前月',()=>{
 const p=STANDARD_OKR_PROFILES.website;
 const records=[row(p,{weight:.4,score:'3.4'},'rec_a'),row(p,{weight:.6,score:'5.1'},'rec_b'),row(p,{period:'2027年1月'},'rec_future'),row(p,{owner:[{id:'ou_other',name:'员工乙'}],period:'2025年6月'},'rec_other')];
 const result=parse(p,records);assert.equal(result.entries.length,3);
 const current=result.entries.find(e=>e.openId==='ou_employee'&&e.month==='2026-11');assert.equal(current.score,85);assert.equal(current.recordCount,2);assert.deepEqual(current.recordIds,[p.tableId+':rec_a',p.tableId+':rec_b']);
 assert.equal(result.entries.find(e=>e.month==='2027-01').score,85);assert.equal(result.entries.find(e=>e.month==='2025-06').score,85);
});

test('历史退出、有效周期为空及纳入0按各源明确规则先排除',()=>{
 for(const [p,excluded]of [[STANDARD_OKR_PROFILES.product,{excluded:true}],[STANDARD_OKR_PROFILES.product,{period:''}],[STANDARD_OKR_PROFILES.website,{excluded:true}],[STANDARD_OKR_PROFILES.planning,{included:'0'}]]){
  const result=parse(p,[row(p),row(p,{...excluded,owner:null,weight:null,timeliness:null,quality:null},'rec_out')]);
  assert.equal(result.excludedRecordCount,1);assert.equal(result.entries[0].score,85);assert.equal(result.entries[0].recordCount,1);
 }
 for(const included of [null,'',2,'yes',true])assert.throws(()=>parse(STANDARD_OKR_PROFILES.planning,[row(STANDARD_OKR_PROFILES.planning,{included})]),/纳入考核/);
 for(const excluded of ['false',1])assert.throws(()=>parse(STANDARD_OKR_PROFILES.website,[row(STANDARD_OKR_PROFILES.website,{excluded})]),/勾选值/);
});

test('各源都不凭标题或父链接丢弃本来纳入的任务',()=>{
 const p=STANDARD_OKR_PROFILES.product,a=row(p,{weight:.5,score:'4.25'},'rec_parent'),b=row(p,{weight:.5,score:'4.25'},'rec_child');
 b.fields.unboundParent=[{id:'rec_parent'}];b.fields.unboundTitle='└ 子任务';
 const result=parse(p,[a,b]);assert.equal(result.excludedRecordCount,0);assert.equal(result.entries[0].recordCount,2);assert.equal(result.entries[0].score,85);
});

test('未填上级分不等于公式默认0；真实的两项0有效',()=>{
 for(const p of [STANDARD_OKR_PROFILES.product,STANDARD_OKR_PROFILES.website,STANDARD_OKR_PROFILES.planning]){
  const missing=first(p,[row(p,{timeliness:null,quality:null,score:'0'})]);assert.equal(missing.score,null);assert.equal(missing.ratedCount,0);assert(missing.problems.some(p=>p.includes('缺少有效的上级')));
  assert.equal(first(p,[row(p,{timeliness:0,quality:0,score:'0'})]).score,0);
 }
});

test('产品看板只认流程评分完成，经理两项已有分仍不能绕过源流程',()=>{
 const p=STANDARD_OKR_PROFILES.product;
 for(const completion of ['',null,'待自评','待补说明','待上级评分']){const e=first(p,[row(p,{completion})]);assert.equal(e.score,null);assert(e.problems.some(p=>p.includes('评分完成')));}
});

test('只接受含明确年份月份，不从日期、任务月份片段或当前年月补全',()=>{
 const p=STANDARD_OKR_PROFILES.website;
 for(const period of ['',null,'11月','2026年13月','2026-1','2026/11/01'])assert.throws(()=>parse(p,[row(p,{period})]),/考核月份/);
 const selected=STANDARD_OKR_PROFILES.planning;
 assert.equal(first(selected,[row(selected,{period:['2027年2月']})]).month,'2027-02');
 assert.throws(()=>parse(selected,[row(selected,{period:['2026年11月','2026年12月']})]),/单选/);
});

test('用户字段必须单一app openID，不按姓名猜、多选拆分或manager替代',()=>{
 const p=STANDARD_OKR_PROFILES.website;
 for(const owner of [null,[],[{name:'员工甲'}],[{id:'user_123'}],[{id:'ou_a'},{id:'ou_b'}]])assert.throws(()=>parse(p,[row(p,{owner})]),/负责人/);
});

test('海外仓文字负责人必须有显式映射，默认未知加权单位不会导入0',()=>{
 const base=STANDARD_OKR_PROFILES.warehouse;
 assert.throws(()=>parse(base,[row(base)]),/身份映射/);
 const p=mappedWarehouse(),e=first(p,[row(p,{timeliness:null,quality:null,singleScore:0,score:0})]);
 assert.equal(e.openId,'ou_employee');assert.equal(e.score,null);assert.equal(e.ratedCount,0);assert(e.problems.some(p=>p.includes('单位及看板汇总')));
 assert.throws(()=>parse(p,[row(p,{owner:['未核实人员']})]),/身份映射/);
});

test('显式确认的异构配置独立处理0–100权重和文本评分，拒绝随意文本',()=>{
 const p={...mappedWarehouse(),scoreMultiplier:10,blockedReason:null};
 const result=parse(p,[row(p,{weight:40,score:3.4},'rec_a'),row(p,{weight:60,score:5.1},'rec_b')]);assert.equal(result.entries[0].score,85);
 assert.equal(first(p,[row(p,{timeliness:'0',quality:'0',singleScore:0,score:0})]).score,0);
 for(const timeliness of ['8分','eight','',null]){const e=first(p,[row(p,{timeliness})]);assert.equal(e.score,null);assert(e.problems.length>0);}
});

test('缺权重、非法数值、权重合计异常和源贡献不一致都阻断本人月份',()=>{
 const p=STANDARD_OKR_PROFILES.website;
 for(const changes of [{weight:null},{weight:'1'},{weight:1.05,score:'8.925'},{weight:-1},{timeliness:'8'},{quality:Infinity},{timeliness:11},{score:'84'},{score:'NaN'},{score:'0x55'},{score:null}]){
  const e=first(p,[row(p,changes)]);assert.equal(e.score,null,JSON.stringify(changes));assert(e.problems.length>0);
 }
 const result=parse(p,[row(p,{owner:[{id:'ou_bad'}],weight:.5},'rec_bad'),row(p,{},'rec_ok')]);assert.equal(result.entries.find(e=>e.openId==='ou_employee').score,85);
});

test('字段缺失、类型改变、重复记录、投影不全均拒绝，改列名不影响绑定',()=>{
 const p=STANDARD_OKR_PROFILES.planning;
 assert.equal(first(p,[row(p)],{fields:schema(p).map(f=>({...f,name:'新名字'}))}).score,85);
 for(const fields of [schema(p).slice(1),[...schema(p),schema(p)[0]],schema(p).map(f=>f.id===p.fieldIds.owner?{...f,type:'formula'}:f)])assert.throws(()=>parse(p,[row(p)],{fields}),/字段/);
 const incomplete=row(p);delete incomplete.fields[p.fieldIds.weight];assert.throws(()=>parse(p,[incomplete]),/投影/);
 assert.throws(()=>parse(p,[row(p),row(p)]),/编号/);
});

test('指纹对抓取时间、行顺序和列名稳定，源分数或原始字段改变会变化',()=>{
 const p=STANDARD_OKR_PROFILES.website,a=row(p,{weight:.5,score:'4.25'},'rec_a'),b=row(p,{weight:.5,score:'4.25'},'rec_b');
 const one=first(p,[a,b]),two=first(p,[b,a],{fetchedAt:'2027-01-01T00:00:00Z',fields:schema(p).reverse().map(f=>({...f,name:'改名'}))});assert.equal(one.fingerprint,two.fingerprint);assert.match(one.fingerprint,/^[a-f0-9]{64}$/);
 const changed=structuredClone(a);changed.fields[p.fieldIds.timeliness]=9;changed.fields[p.fieldIds.score]='4.5';assert.notEqual(first(p,[changed,b]).fingerprint,one.fingerprint);
});
