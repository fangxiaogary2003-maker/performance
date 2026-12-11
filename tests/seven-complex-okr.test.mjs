import {test} from 'node:test';
import assert from 'node:assert/strict';
import {COMPLEX_OKR_PROFILES,parseComplexOkr} from '../lib/seven-complex-okr.mjs';

const at='2026-12-11T02:00:00Z';
const schema=p=>Object.entries(p.fieldIds).map(([role,id])=>({id,name:role,type:p.expectedTypes[role]}));
const row=(p,{id='rec_root',owner='ou_employee',name='员工甲',period=['2026年11月'],weight=1,timeliness=8,quality=9,score=String((timeliness+quality)/2*weight*10/p.scoreMultiplier),included=p.key==='ai'?'1':'纳入',status='总任务可评分',key=p.key==='ai'?'AI|2026年11月|ou_foreign_app_id|类别':'PRIO|2026年11月|ou_foreign_app_id|类别',parent=null}={})=>({record_id:id,fields:Object.fromEntries(Object.keys(p.fieldIds).map(role=>[p.fieldIds[role],{owner:owner===null?null:[{id:owner,name}],period,weight,timeliness,quality,score,included,status,key,parent}[role]??null]))});
const parse=(p,records,extra={})=>parseComplexOkr({profile:p,fields:schema(p),records,sourceId:'test-'+p.key,fetchedAt:at,...extra});
const entry=(p,records,extra={})=>parse(p,records,extra).entries[0];
const [ai,mo,wang]=['ai','mo','wang'].map(key=>COMPLEX_OKR_PROFILES[key]);

test('complex profiles and field bindings are deeply frozen; Wang is blocked until dashboard inclusion is verified',()=>{
 assert(Object.isFrozen(COMPLEX_OKR_PROFILES));
 for(const p of [ai,mo,wang]){assert(Object.isFrozen(p));assert(Object.isFrozen(p.fieldIds));assert(Object.isFrozen(p.expectedTypes));}
 assert.throws(()=>parse(wang,[]),/看板纳入口径尚未核对/);
});

test('AI final inclusion counts category-linked aggregate parents and excludes their detail rows',()=>{
 const result=parse(ai,[row(ai,{parent:[{id:'rec_category'}]}),row(ai,{id:'rec_detail',owner:null,period:null,weight:3,included:'0',status:'子任务',key:null,parent:[{id:'rec_root'}]}),row(ai,{id:'rec_category',owner:null,period:null,included:'0',status:'分类主任务',key:'CAT|分类'})]);
 assert.equal(result.recordCount,3);assert.equal(result.excludedRecordCount,2);assert.equal(result.entries.length,1);
 assert.equal(result.entries[0].score,85);assert.deepEqual(result.entries[0].recordIds,[ai.tableId+':rec_root']);
});

test('AI requires the authoritative inclusion formula, final status and AI key prefix to agree',()=>{
 assert.equal(parse(ai,[row(ai,{included:'0',owner:null,period:null})]).entries.length,0);
 for(const changes of [{included:''},{included:'2'},{included:1},{status:'子任务'},{key:'CAT|错误'}])assert.throws(()=>parse(ai,[row(ai,changes)]),/纳入/);
});

test('MO PRIO parents and regular included records both count; PRIO child rows do not duplicate their parent',()=>{
 const rows=[row(mo,{weight:.6,timeliness:9,quality:9}),row(mo,{id:'rec_regular',key:'普通记录',weight:.4,timeliness:8,quality:8,parent:[{id:'rec_regular_parent'}]}),row(mo,{id:'rec_regular_parent',owner:null,included:'',key:'普通父项'}),row(mo,{id:'rec_child',owner:null,included:'',key:'子项',parent:[{id:'rec_root'}]})];
 const result=parse(mo,rows);assert.equal(result.excludedRecordCount,2);assert.equal(result.entries[0].score,86);assert.equal(result.entries[0].recordCount,2);
 const inconsistent=entry(mo,[row(mo),row(mo,{id:'rec_child',key:'子项',weight:0,score:'0',parent:[{id:'rec_root'}]})]);
 assert.equal(inconsistent.score,null);assert(inconsistent.problems.some(p=>p.includes('PRIO 总项子任务')));
});

test('source keys may contain IDs from a different Feishu app; identity always uses the Person cell',()=>{
 for(const p of [ai,mo]){const e=entry(p,[row(p)]);assert.equal(e.openId,'ou_employee');assert.equal(e.score,85);}
});

test('future and past work months come only from explicit period; blank or ambiguous counted months fail closed',()=>{
 for(const p of [ai,mo]){
  const result=parse(p,[row(p,{id:'rec_nov'}),row(p,{id:'rec_jan',period:['2027年1月'],key:(p.key==='ai'?'AI':'PRIO')+'|2027年1月|foreign|类别'})]);
  assert.deepEqual(result.entries.map(e=>e.month),['2026-11','2027-01']);
  for(const period of [null,[],['11月'],['2026年11月','2026年12月'],'2026年11月'])assert.throws(()=>parse(p,[row(p,{period})]),/年月/);
 }
});

test('missing manager grades cannot turn default source zero into a completed score; real two zero grades are valid',()=>{
 for(const p of [ai,mo]){
  for(const ratings of [{timeliness:null,quality:null},{timeliness:8,quality:null}]){const e=entry(p,[row(p,{...ratings,score:'0'})]);assert.equal(e.score,null);assert.equal(e.ratedCount,0);assert(e.problems.some(p=>p.includes('缺少有效的上级')));}
  const zero=entry(p,[row(p,{timeliness:0,quality:0,score:'0'})]);assert.equal(zero.score,0);assert.equal(zero.ratedCount,1);assert.deepEqual(zero.problems,[]);
 }
});

test('monthly weights must be exactly 100%; over 100% is blocked without normalization',()=>{
 for(const p of [ai,mo]){
  const rows=[row(p,{id:'rec_a',weight:.5}),row(p,{id:'rec_b',key:(p.key==='ai'?'AI':'PRIO')+'|另一类',weight:.55})];
  const e=entry(p,rows);assert.equal(e.score,null);assert(e.problems.some(p=>p.includes('105%')));
  assert.equal(entry(p,[row(p,{weight:null,score:'0'})]).score,null);
 }
});

test('a legitimate 100-point total accepts binary floating-point tail error without accepting 105% weight',()=>{
 for(const p of [ai,mo]){
  const weights=[.01,.07,.92];
  const records=weights.map((weight,i)=>row(p,{id:'rec_'+i,key:(p.key==='ai'?'AI':'PRIO')+'|category'+i,weight,timeliness:10,quality:10,score:String(10*weight*10)}));
  assert.equal(weights.reduce((sum,w)=>sum+10*w*10,0),100.00000000000001);
  const e=entry(p,records);assert.equal(e.score,100);assert.deepEqual(e.problems,[]);
  const over=entry(p,[row(p,{id:'rec_a',key:(p.key==='ai'?'AI':'PRIO')+'|a',weight:.5}),row(p,{id:'rec_b',key:(p.key==='ai'?'AI':'PRIO')+'|b',weight:.55})]);
  assert.equal(over.score,null);assert(over.problems.some(p=>p.includes('105%')));
 }
});

test('bad numbers, out-of-range manager grades and formula mismatches block only that person-month',()=>{
 for(const p of [ai,mo]){
  for(const changes of [{weight:'1'},{weight:-1},{timeliness:11},{quality:-1},{score:'84'},{score:'85%'},{score:'NaN'},{score:Infinity},{score:''}]){
   const result=parse(p,[row(p,{id:'rec_bad',...changes}),row(p,{id:'rec_good',owner:'ou_other',period:['2026年12月'],key:(p.key==='ai'?'AI':'PRIO')+'|2026年12月|foreign|类别'})]);
   assert.equal(result.entries.find(e=>e.openId==='ou_employee').score,null,JSON.stringify(changes));assert.equal(result.entries.find(e=>e.openId==='ou_other').score,85);
  }
 }
});

test('duplicate aggregate keys block scoring even if a stale inclusion formula still returns included',()=>{
 for(const p of [ai,mo]){const e=entry(p,[row(p,{id:'rec_a',weight:.5}),row(p,{id:'rec_b',weight:.5})]);assert.equal(e.score,null);assert(e.problems.some(p=>p.includes('键重复')));}
});

test('ambiguous included identities, invalid links, duplicate record IDs and incomplete fields reject the snapshot',()=>{
 for(const p of [ai,mo]){
  for(const owner of [null,'someone'])assert.throws(()=>parse(p,[row(p,{owner})]),/负责人/);
  const multi=row(p);multi.fields[p.fieldIds.owner].push({id:'ou_other'});assert.throws(()=>parse(p,[multi]),/负责人/);
  assert.throws(()=>parse(p,[row(p,{parent:[{id:'wrong'}]})]),/父记录/);
  assert.throws(()=>parse(p,[row(p),row(p)]),/编号/);
  const missing=row(p);delete missing.fields[p.fieldIds.period];assert.throws(()=>parse(p,[missing]),/字段投影/);
  assert.throws(()=>parse(p,[row(p)],{fields:schema(p).slice(1)}),/字段/);
  assert.throws(()=>parse(p,[row(p)],{fields:schema(p).map(f=>f.id===p.fieldIds.score?{...f,type:'number'}:f)}),/字段/);
 }
});

test('fingerprints ignore order, fetch time, field names and excluded rows; included changes remain reviewable',()=>{
 for(const p of [ai,mo]){
  const rows=[row(p,{id:'rec_a',weight:.6}),row(p,{id:'rec_b',weight:.4,key:(p.key==='ai'?'AI':'PRIO')+'|类别二'})];
  const original=entry(p,rows),reordered=entry(p,[...rows].reverse(),{fetchedAt:'2027-01-01T00:00:00Z',fields:schema(p).reverse().map(f=>({...f,name:'改名'}))});
  assert.match(original.fingerprint,/^[a-f0-9]{64}$/);assert.equal(reordered.fingerprint,original.fingerprint);
  assert.equal(entry(p,[...rows,row(p,{id:'rec_excluded',owner:null,period:null,included:p.key==='ai'?'0':'',status:'子任务',key:'子项'})]).fingerprint,original.fingerprint);
  const changed=structuredClone(rows);changed[0].fields[p.fieldIds.timeliness]=9;changed[0].fields[p.fieldIds.score]='54';assert.notEqual(entry(p,changed).fingerprint,original.fingerprint);
 }
});
