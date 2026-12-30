import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {emptyState,readStore,writeStore} from '../lib/performance.mjs';
import {externalOkrScopes,matchExternalOkrScope,applyExternalOkrSnapshot,confirmExternalOkr,reopenExternalOkr} from '../lib/external-okr.mjs';
import {externalOkrService} from '../local/external-okr-service.mjs';

const scopeA={departmentId:'department-a',departmentPath:'中心甲 > 运营组'};
const scopeB={departmentId:'department-b',departmentPath:'中心乙 > 运营组'};
const scopeC={departmentId:'department-c',departmentPath:'中心丙 > 运营组'};
const config={sourceId:'scope-source',sourceName:'多部门来源',sourceUrl:'https://example.test/source',scopes:[scopeA,scopeB],enabled:true};
const at='2026-12-11T01:00:00.000Z';
function fixture(){
 const s=emptyState();s.cycles=[{id:'cycle',month:'2026-11'}];
 const admin={id:'admin',name:'管理员',roles:['admin'],active:true};
 s.people=[admin,...[scopeA,scopeB,scopeC].map((scope,i)=>({id:'employee-'+i,name:'同名员工',roles:[],active:true,dept:'运营组',...scope,feishuOpenId:'ou_employee_'+i}))];
 s.assessments=s.people.slice(1).map((p,i)=>({id:'form-'+i,employeeId:p.id,employeeName:p.name,cycleId:'cycle',status:'active',assessmentScope:'hrbp_okr',collaborationMode:'monthly',hrbpId:admin.id,department:p.dept,departmentId:p.departmentId,departmentPath:p.departmentPath,hrbpOkrEvaluation:{actorId:admin.id,score:63+i},qualityEvaluations:{manager:{values:{q1:8}}}}));
 return {s,admin,a:s.assessments[0],b:s.assessments[1],c:s.assessments[2],p:s.people[1],q:s.people[2]};
}
const entry=(openId,score=86)=>({openId,name:'同名员工',month:'2026-11',score,problems:[],recordCount:1,ratedCount:1,recordIds:['record-'+openId],fingerprint:'source-'+openId+'-'+score});
const snapshot=(entries,sourceId=config.sourceId)=>({sourceId,entries,fetchedAt:at,recordCount:entries.length,excludedRecordCount:0});
const clone=value=>structuredClone(value);

test('精确双部门只匹配当前人和冻结月单的同一范围，保存实际范围后可确认和解锁',()=>{
 const f=fixture(),manual=clone(f.s.assessments.map(a=>a.hrbpOkrEvaluation));
 const result=applyExternalOkrSnapshot(f.s,snapshot([entry(f.p.feishuOpenId),entry(f.q.feishuOpenId,92),entry(f.s.people[3].feishuOpenId)]),config);
 assert.equal(result.updated,2);assert.equal(f.c.externalOkr,undefined);
 assert.deepEqual([f.a.externalOkr.departmentId,f.b.externalOkr.departmentId],[scopeA.departmentId,scopeB.departmentId]);
 assert.deepEqual([f.a.externalOkr.departmentPath,f.b.externalOkr.departmentPath],[scopeA.departmentPath,scopeB.departmentPath]);
 assert.deepEqual(f.s.assessments.map(a=>a.hrbpOkrEvaluation),manual);
 for(const a of [f.a,f.b]){confirmExternalOkr(f.s,f.admin,a,{fingerprint:a.externalOkr.fingerprint},at);assert.equal(a.externalOkr.state,'confirmed');reopenExternalOkr(f.s,f.admin,a,{reason:'核对本部门来源'},at);assert.equal(a.externalOkr.state,'pending');}
});

test('同名同leaf不跨中心匹配，当前部门和冻结部门分属两个允许范围仍拒绝',()=>{
 const f=fixture();assert.equal(matchExternalOkrScope(f.a,f.p,config).departmentId,scopeA.departmentId);
 assert.equal(matchExternalOkrScope(f.c,f.s.people[3],config),null);
 f.a.departmentId=scopeB.departmentId;f.a.departmentPath=scopeB.departmentPath;
 assert.equal(matchExternalOkrScope(f.a,f.p,config),null);
 const before=clone(f.a);applyExternalOkrSnapshot(f.s,snapshot([entry(f.p.feishuOpenId)]),config);assert.deepEqual(f.a,before);
 f.a.departmentId=undefined;f.a.departmentPath='另一个中心 > 运营组';assert.equal(matchExternalOkrScope(f.a,f.p,config),null);
});

test('旧单范围和仅冻结leaf的旧月单保持兼容，重复快照不改变确认版本',()=>{
 const f=fixture(),single={...config,...scopeA};delete single.scopes;
 delete f.a.departmentId;delete f.a.departmentPath;
 assert.equal(matchExternalOkrScope(f.a,f.p,single),single);
 assert.equal(matchExternalOkrScope(f.a,f.p,config).departmentId,scopeA.departmentId);
 const snap=snapshot([entry(f.p.feishuOpenId)]);applyExternalOkrSnapshot(f.s,snap,single);
 const before=clone(f.a);assert.equal(applyExternalOkrSnapshot(f.s,snap,single).updated,0);assert.deepEqual(f.a,before);
});

test('同部门分来源的非参与者不互相毒化，本来源缺失仍仅将自己的单标待核对',()=>{
 const f=fixture();Object.assign(f.q,scopeA);Object.assign(f.b,{departmentId:scopeA.departmentId,departmentPath:scopeA.departmentPath});
 const sourceA={...config,scopes:[scopeA],sourceId:'source-a'},sourceB={...config,scopes:[scopeA],sourceId:'source-b'};
 applyExternalOkrSnapshot(f.s,snapshot([entry(f.q.feishuOpenId)],sourceB.sourceId),sourceB);const foreign=clone(f.b);
 assert.equal(applyExternalOkrSnapshot(f.s,snapshot([entry(f.p.feishuOpenId)],sourceA.sourceId),sourceA).updated,1);assert.deepEqual(f.b,foreign);
 applyExternalOkrSnapshot(f.s,snapshot([],sourceA.sourceId),sourceA);assert.equal(f.a.externalOkr.state,'incomplete');assert.deepEqual(f.b,foreign);
});

test('真正同人同月其他未确认来源冲突在预演更改前拒绝，确认过的来源继续冻结',()=>{
 const f=fixture(),other={...config,sourceId:'other-source'};
 applyExternalOkrSnapshot(f.s,snapshot([entry(f.q.feishuOpenId)],other.sourceId),other);
 const before=clone(f.s);assert.throws(()=>applyExternalOkrSnapshot(f.s,snapshot([entry(f.p.feishuOpenId),entry(f.q.feishuOpenId)]),config),e=>e.status===409&&/其他OKR来源/.test(e.message));assert.deepEqual(f.s,before);
 confirmExternalOkr(f.s,f.admin,f.b,{fingerprint:f.b.externalOkr.fingerprint},at);const frozen=clone(f.b);
 applyExternalOkrSnapshot(f.s,snapshot([entry(f.q.feishuOpenId,40)]),config);assert.deepEqual(f.b,frozen);
});

test('显式scopes为空、非法、重复或过长时fail closed，重叠匹配不得任选',()=>{
 const f=fixture();
 for(const scopes of [[],null,{},'all',[null],[{}],[{departmentId:''}],[{departmentId:'x'.repeat(201)}],[{departmentPath:' x '}],[{departmentPath:'x\ny'}],[scopeA,scopeA],Array.from({length:101},(_,i)=>({departmentId:'department-'+i}))]){
  const cfg={...config,scopes};assert.throws(()=>matchExternalOkrScope(f.a,f.p,cfg),e=>e.status===500);assert.throws(()=>applyExternalOkrSnapshot(f.s,snapshot([]),cfg),e=>e.status===500);
 }
 assert.throws(()=>matchExternalOkrScope(f.a,f.p,{...config,scopes:[{departmentId:scopeA.departmentId},{departmentPath:scopeA.departmentPath}]}),e=>e.status===409);
 assert.equal(externalOkrScopes({...scopeA})[0].departmentId,scopeA.departmentId);
});

test('员工和冻结月单一起调入同来源另一授权部门时更新实际范围并废弃旧确认版本',()=>{
 const f=fixture(),snap=snapshot([entry(f.p.feishuOpenId)]);applyExternalOkrSnapshot(f.s,snap,config);const oldVersion=f.a.externalOkr.fingerprint,rawFingerprint=f.a.externalOkr.sourceFingerprint;
 Object.assign(f.p,scopeB);Object.assign(f.a,{departmentId:scopeB.departmentId,departmentPath:scopeB.departmentPath});
 applyExternalOkrSnapshot(f.s,snap,config);assert.equal(f.a.externalOkr.departmentId,scopeB.departmentId);assert.equal(f.a.externalOkr.sourceFingerprint,rawFingerprint);assert.notEqual(f.a.externalOkr.fingerprint,oldVersion);
 assert.throws(()=>confirmExternalOkr(f.s,f.admin,f.a,{fingerprint:oldVersion}),e=>e.status===409);
 confirmExternalOkr(f.s,f.admin,f.a,{fingerprint:f.a.externalOkr.fingerprint});assert.equal(f.a.externalOkr.state,'confirmed');
});

test('真实单源服务对多部门scope同步确认解锁及调出范围采用相同校验',async()=>{
 const f=fixture(),sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE workspaces(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL)');
 const DB={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)||null;},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}};}};}};}};
 try{
  const initial=await readStore(DB,'company',false);await writeStore(DB,'company',initial.revision,f.s);
  const service=externalOkrService(sql,{env:{DB},sourceConfig:config,applySnapshot:applyExternalOkrSnapshot,confirmRecord:confirmExternalOkr,unlockRecord:reopenExternalOkr,snapshotReader:async()=>snapshot([entry(f.p.feishuOpenId),entry(f.q.feishuOpenId)])});
  await service.enable(f.admin.id);await service.sync({force:true,actorId:f.admin.id});let stored=await readStore(DB,'company',false),a=stored.state.assessments.find(a=>a.id===f.b.id);
  await service.confirm(f.admin.id,a.id,a.externalOkr.fingerprint);await service.unlock(f.admin.id,a.id,'再次核对');
  stored=await readStore(DB,'company',false);Object.assign(stored.state.people.find(p=>p.id===f.q.id),scopeC);await writeStore(DB,'company',stored.revision,stored.state);
  const prior=await readStore(DB,'company',false);await assert.rejects(()=>service.sync({force:true,actorId:f.admin.id,assessmentId:f.b.id}),e=>e.status===403);await assert.rejects(()=>service.unlock(f.admin.id,f.b.id,'范围已变'),e=>e.status===403);assert.deepEqual(await readStore(DB,'company',false),prior);
  assert.throws(()=>externalOkrService(sql,{env:{DB},sourceConfig:{...config,scopes:[]}}),e=>e.status===500);
 }finally{sql.close();}
});

function linkedFixture(){
 const f=fixture();delete f.a.hrbpOkrEvaluation;
 f.s.externalOkrLinks=[{employeeId:f.p.id,openId:f.p.feishuOpenId,sourceId:config.sourceId,...scopeA}];
 return f;
}
test('持续关联覆盖全部周期和跨年新单，按人员和年月取分，绝不复制上月分数',()=>{
 const {s,p,a,b,admin}=linkedFixture();
 for(const month of ['2026-12','2027-01','2027-02','2028-01']){
  s.cycles.push({id:month,month});s.assessments.push({...clone(a),id:'new-'+month,cycleId:month});
 }
 const forms=s.assessments.slice(3);
 applyExternalOkrSnapshot(s,snapshot([entry(p.feishuOpenId,87)]),config);
 assert.equal(a.externalOkr.score,87);assert.equal(b.externalOkr,undefined);
 for(const x of forms){assert.equal(x.externalOkr.month,x.cycleId);assert.equal(x.externalOkr.score,null);assert.equal(x.externalOkr.state,'incomplete');}
 confirmExternalOkr(s,admin,a,{fingerprint:a.externalOkr.fingerprint},at);const locked=clone(a);
 const data=snapshot(forms.map((x,i)=>({...entry(p.feishuOpenId,80+i),month:x.cycleId})));
 applyExternalOkrSnapshot(s,data,config);
 assert.deepEqual(forms.map(x=>x.externalOkr.score),[80,81,82,83]);assert.deepEqual(a,locked);
 assert.equal(applyExternalOkrSnapshot(s,data,config).updated,0);
});
test('拆组只允许已复核的原部门和当前子部门，保留原HRBP快照，不放宽其他人的范围',()=>{
 const {s,a,p,admin}=linkedFixture(),link=s.externalOkrLinks[0];
 delete a.departmentId;delete a.departmentPath;p.departmentPathIds=['old',scopeA.departmentId];
 a.hrbpAssignmentSnapshot={departmentId:'old',departmentPath:'中心甲'};const frozen=clone(a.hrbpAssignmentSnapshot);
 assert.equal(matchExternalOkrScope(a,p,config,s),null);
 link.previousGroup={id:'old',path:'中心甲'};
 assert.equal(matchExternalOkrScope(a,p,config,s).departmentId,scopeA.departmentId);
 assert.equal(matchExternalOkrScope(a,p,{...config,sourceId:'other'},s),null);
 applyExternalOkrSnapshot(s,snapshot([entry(p.feishuOpenId)]),config);assert.equal(a.externalOkr.score,86);
 confirmExternalOkr(s,admin,a,{fingerprint:a.externalOkr.fingerprint},at);assert.deepEqual(a.hrbpAssignmentSnapshot,frozen);
 p.departmentPathIds=['other',scopeA.departmentId];assert.equal(matchExternalOkrScope(a,p,config,s),null);
});
test('持续关联不覆盖人工、导入、已发布、转正、已停用或身份冲突的记录',()=>{
 for(const setup of [f=>f.p.active=false,f=>f.a.kind='regular',f=>f.a.status='published',f=>f.a.workSheet={rows:[]},f=>f.a.formPlan={way:'excel'},f=>f.a.directScore=true,f=>f.a.hrbpOkrEvaluation={score:93},f=>f.p.feishuOpenId='ou_other',f=>f.s.people.push({...f.p,id:'duplicate'})]){
  const f=linkedFixture();setup(f);const before=clone(f.a);
  applyExternalOkrSnapshot(f.s,snapshot([entry(f.p.feishuOpenId)]),config);
  assert.deepEqual(f.a,before);
 }
});

test('看板异常保留上次未确认分，阻止确认，恢复后只更新已关联员工',()=>{
 const {s,p,a,q,b,admin}=linkedFixture();
 s.externalOkrLinks[0].dashboard={dashboardId:'blkFixture',blockId:'chtTest'};
 const old=clone(b),data={...snapshot([entry(p.feishuOpenId),entry(q.feishuOpenId)]),dashboardUrl:'https://example.test/?table=blkFixture'};
 applyExternalOkrSnapshot(s,data,config);
 assert.deepEqual(b,old);assert.equal(a.externalOkr.score,86);
 const bad={...data,entries:[]};
 applyExternalOkrSnapshot(s,bad,config);assert.equal(a.externalOkr.state,'incomplete');
 assert.equal(a.externalOkr.score,86);assert.equal(applyExternalOkrSnapshot(s,bad,config).updated,0);
 assert.throws(()=>confirmExternalOkr(s,admin,a,{fingerprint:a.externalOkr.fingerprint},at));
 applyExternalOkrSnapshot(s,{...data,entries:[entry(p.feishuOpenId,87)]},config);
 assert.equal(a.externalOkr.score,87);confirmExternalOkr(s,admin,a,{fingerprint:a.externalOkr.fingerprint},at);
 const locked=clone(a);
 applyExternalOkrSnapshot(s,bad,config);assert.deepEqual(a,locked);
});

test('指定月份起的新增关联不接管更早月份，跨年仍可取分',()=>{
 const {s,p,a}=linkedFixture(),link=s.externalOkrLinks[0];link.fromMonth='2026-12';link.dashboard={dashboardId:'blkOne',blockId:'chtOne'};
 const old=clone(a);
 s.cycles.push({id:'next',month:'2027-01'});
 const future={...clone(a),id:'new',cycleId:'next'};s.assessments.push(future);
 const first=entry(p.feishuOpenId);
 applyExternalOkrSnapshot(s,{...snapshot([first,{...entry(p.feishuOpenId,81),month:'2027-01'}]),dashboardUrl:'https://example.test'},config);
 assert.deepEqual(a,old);assert.equal(future.externalOkr.score,81);
});
