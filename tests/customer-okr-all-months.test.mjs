import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {emptyState,readStore,writeStore} from '../lib/performance.mjs';
import {EXTERNAL_OKR_FIELD_IDS,parseExternalOkrSnapshot} from '../lib/external-okr-parser.mjs';
import {applyExternalOkrSnapshot,confirmExternalOkr,reopenExternalOkr} from '../lib/external-okr.mjs';
import {EXTERNAL_OKR_SOURCE,externalOkrService} from '../local/external-okr-service.mjs';

// Anonymous fixtures mirror the existing unified CSR table: its rows carry the
// complete work month, so a new month does not require another table or view.
const fields=Object.entries(EXTERNAL_OKR_FIELD_IDS).map(([field_name,field_id])=>({field_id,field_name}));
const formula=value=>({type:2,value:[value]});
const period=value=>value===null?null:{type:1,value:[{type:'text',text:value}]};
function row(id,{month='2027年1月',openId='ou_employee',name='同名员工',weight=1,timeliness=9,quality=9,...patch}={}){
 return {record_id:id,fields:{owner:[{id:openId,name}],period:period(month),periodSelect:month,weight,
  score:formula(timeliness===null||quality===null?0:(timeliness+quality)/2*weight*10),timeliness,quality,
  excluded:false,pending:false,recordType:'月度考核',scope:formula(1),...patch}};
}
const parse=records=>parseExternalOkrSnapshot({fields,records,fetchedAt:'2035-08-09T01:00:00Z'});
const response=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});

function company(){
 const s=emptyState(),source=EXTERNAL_OKR_SOURCE;
 const person=(id,extra={})=>({id,name:'同名员工',roles:[],active:true,dept:'客服组',departmentId:source.departmentId,departmentPath:source.departmentPath,feishuOpenId:'ou_'+id,...extra});
 s.people=[{id:'admin',name:'管理员',active:true,roles:['admin']},person('employee'),person('inactive',{active:false}),person('paused',{assessmentPaused:true}),person('closed'),person('other',{dept:'其他部门',departmentId:'dept-other',departmentPath:'其他部门'}),person('ip',{dept:'知识产权法务部',departmentId:'dept-ip',departmentPath:'职能中心 > 知识产权法务部'})];
 s.cycles=['2026-10','2026-11','2026-12','2027-01','2027-02'].map(month=>({id:'cycle-'+month,month}));
 const form=(id,employeeId,month,extra={})=>{const p=s.people.find(p=>p.id===employeeId);return {id,employeeId,employeeName:p.name,cycleId:'cycle-'+month,status:'active',assessmentScope:'hrbp_okr',collaborationMode:'monthly',department:p.dept,departmentId:p.departmentId,departmentPath:p.departmentPath,hrbpId:'admin',hrbpOkrEvaluation:{actorId:'admin',score:72,comment:'原HRBP录入保留'},...extra};};
 s.assessments=[form('nov','employee','2026-11'),form('dec','employee','2026-12'),form('jan','employee','2027-01'),form('feb','employee','2027-02'),form('historical','employee','2026-10',{status:'published',finalScore:86}),form('inactive','inactive','2027-01'),form('paused','paused','2027-01'),form('closed','closed','2027-01',{moduleParticipation:{okr:false}}),form('other','other','2027-01'),form('ip','ip','2027-01',{externalOkr:{sourceId:'intellectual-property-okr',state:'confirmed',score:91,marker:'其他来源原确认分'}})];
 return s;
}

async function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE workspaces(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL)');
 const DB={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)||null;},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}};}};}};}};
 const s=company(),initial=await readStore(DB,'company',false);await writeStore(DB,'company',initial.revision,s);
 const rows=[row('rec_nov',{month:'2026年11月',timeliness:8,quality:8}),row('rec_dec',{month:'2026年12月',timeliness:8.5,quality:8.5}),row('rec_jan',{month:'2027年1月'}),row('rec_feb',{month:'2027-02',timeliness:9.5,quality:9.5}),...['inactive','paused','closed','other','ip'].map(id=>row('rec_'+id,{openId:'ou_'+id})),row('rec_wrong_app',{openId:'ou_unmatched_same_name'})];
 const calls=[];let time=new Date('2035-08-09T01:00:00Z');
 const transport=async(url,options)=>{
  const parsed=new URL(url),body=options.body?JSON.parse(options.body):null;calls.push({url:parsed,body});
  if(parsed.hostname==='accounts.feishu.cn')return response({access_token:'TEST_ONLY_CSR_TOKEN',expires_in:7200});
  if(parsed.pathname.endsWith('/fields'))return response({code:0,data:{items:fields,has_more:false}});
  assert(parsed.pathname.endsWith('/records/search'));
  const second=parsed.searchParams.get('page_token');return response({code:0,data:{items:second?rows.slice(2):rows.slice(0,2),has_more:!second,...(!second?{page_token:'future-months'}:{})}});
 };
 const service=externalOkrService(sql,{env:{DB},appId:'test-csr-app',appSecret:'TEST_ONLY_CSR_SECRET',clock:()=>time,fetch:transport,applySnapshot:applyExternalOkrSnapshot,confirmRecord:confirmExternalOkr,unlockRecord:reopenExternalOkr});
 return {sql,DB,rows,calls,service,read:async()=>(await readStore(DB,'company',false)).state,time:value=>{time=new Date(value);},close:()=>sql.close()};
}

test('客服统一表同时解析11、12月及跨年的1、2月，年份不由服务器时间决定',()=>{
 const snapshot=parse([row('nov',{month:'2026年11月',timeliness:8,quality:8}),row('dec',{month:'2026-12',timeliness:8.5,quality:8.5}),row('jan',{month:'2027年1月'}),row('feb',{month:'2027-02',timeliness:0,quality:0})]);
 assert.deepEqual(snapshot.entries.map(e=>[e.month,e.score]),[['2026-11',80],['2026-12',85],['2027-01',90],['2027-02',0]]);
 assert.equal(snapshot.fetchedAt,'2035-08-09T01:00:00.000Z');
});

test('全表读取继续排除历史、待核对、共同汇总与范围0，未填周期的历史行不阻塞未来月',()=>{
 const skipped={owner:[],period:null,periodSelect:null};
 const snapshot=parse([row('monthly',{weight:.5}),row('longterm',{weight:.5,recordType:'长期事项月度考核'}),row('history',{...skipped,recordType:'历史待核对'}),row('pending',{...skipped,pending:true}),row('excluded',{...skipped,excluded:true}),row('summary',{...skipped,recordType:'共同任务汇总（不计分）'}),row('out',{...skipped,scope:formula(0)})]);
 assert.equal(snapshot.entries.length,1);assert.equal(snapshot.entries[0].score,90);assert.equal(snapshot.entries[0].recordCount,2);assert.equal(snapshot.excludedRecordCount,5);
});

test('未来月份评分未完整时保持null；两个周期字段不同年份或月份时拒绝整份来源',()=>{
 const snapshot=parse([row('jan',{timeliness:null}),row('feb',{month:'2027年2月',timeliness:8,quality:8})]);
 assert.equal(snapshot.entries.find(e=>e.month==='2027-01').score,null);assert.equal(snapshot.entries.find(e=>e.month==='2027-02').score,80);
 for(const patch of [{periodSelect:'2026年1月'},{periodSelect:'2027年2月'},{period:period('1月')},{period:null},{periodSelect:null}])assert.throws(()=>parse([row('bad',patch)]),/月份/);
});

test('生产客服读取不传固定视图，完整分页一次合并全部月份并保护其他人员及来源',async()=>{
 const f=await fixture();try{
  const before=await f.read(),protectedIds=['historical','inactive','paused','closed','other','ip'],protectedForms=structuredClone(before.assessments.filter(a=>protectedIds.includes(a.id)));
  await f.service.enable('admin');const result=await f.service.sync({force:true,actorId:'admin'}),after=await f.read();
  const requests=f.calls.filter(c=>c.url.pathname.endsWith('/records/search'));
  assert.equal(requests.length,2);assert(requests.every(c=>!Object.hasOwn(c.body,'view_id')),'后续月份不能继续被11月视图筛掉');assert(requests.every(c=>c.body.field_names.includes('period')&&c.body.field_names.includes('pending')));
  assert.deepEqual(after.assessments.slice(0,4).map(a=>[a.externalOkr.month,a.externalOkr.score]),[['2026-11',80],['2026-12',85],['2027-01',90],['2027-02',95]]);
  assert.equal(result.summary.updated,4);assert.deepEqual(after.assessments.filter(a=>protectedIds.includes(a.id)),protectedForms);
  assert.deepEqual(after.people,before.people);assert.deepEqual(after.cycles,before.cycles);assert.equal(after.assessments.length,before.assessments.length);assert(after.assessments.slice(0,4).every((a,i)=>JSON.stringify(a.hrbpOkrEvaluation)===JSON.stringify(before.assessments[i].hrbpOkrEvaluation)));
 }finally{f.close();}
});

test('全月份同步后已确认旧月继续冻结，未来月更新保留手填历史且相同快照幂等',async()=>{
 const f=await fixture();try{
  await f.service.enable('admin');await f.service.sync({force:true,actorId:'admin'});
  let s=await f.read();await f.service.confirm('admin','nov',s.assessments.find(a=>a.id==='nov').externalOkr.fingerprint);
  s=await f.read();const frozen=structuredClone(s.assessments.find(a=>a.id==='nov')),manual=structuredClone(s.assessments.find(a=>a.id==='jan').hrbpOkrEvaluation);
  f.rows.find(r=>r.record_id==='rec_nov').fields={...row('ignored',{month:'2026年11月',timeliness:1,quality:1}).fields};
  f.rows.find(r=>r.record_id==='rec_jan').fields={...row('ignored',{month:'2027年1月',timeliness:9.2,quality:9.2}).fields};
  f.time('2035-08-10T01:00:00Z');await f.service.sync({force:true,actorId:'admin'});const after=await f.read();
  assert.deepEqual(after.assessments.find(a=>a.id==='nov'),frozen);assert.equal(after.assessments.find(a=>a.id==='jan').externalOkr.score,92);assert.deepEqual(after.assessments.find(a=>a.id==='jan').hrbpOkrEvaluation,manual);
  assert.equal(after.assessments.find(a=>a.id==='jan').externalOkr.state,'pending');const previous=structuredClone(after);await f.service.sync({force:true,actorId:'admin'});assert.deepEqual(await f.read(),previous);
 }finally{f.close();}
});
