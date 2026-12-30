import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {adapters} from '../local/adapter.mjs';
import {api,emptyState,mutate,readStore,writeStore} from '../lib/performance.mjs';
import {disabledContacts,enablePeople} from '../lib/enable-people.mjs';
import {mergeDirectory} from '../lib/feishu-directory.mjs';
import {applicationMessaging} from '../local/application-messaging.mjs';
const at='2026-12-29T02:00:00.000Z',person=(id,name,x={})=>({id,name,dept:'生产部',departmentPath:'生产供应链中心 > 生产部',roles:[],active:true,managerId:'boss',hrbpId:'admin',feishuOpenId:'ou_'+id,...x});
const contact=(id,name,leader,active=true)=>({openId:'ou_'+id,name,dept:'生产部',departmentId:null,departmentPathIds:[],departmentPath:'生产供应链中心 > 生产部',position:'作业员',email:'',leaderOpenId:leader?'ou_'+leader:null,active});
function fixture(){
 const s=emptyState();s.people=[person('admin','管理员',{roles:['admin','hrbp'],managerId:null}),person('boss','拉长甲',{roles:['manager'],managerId:'admin'}),person('w1','作业员甲'),person('w2','作业员乙'),person('left','已离职员工'),person('frozen','飞书已停用员工')];
 mutate(s,s.people[0],'openCycle',{month:'2026-12'});
 for(const id of ['boss','w1','w2','left','frozen'])s.people.find(p=>p.id===id).active=false;
 return {s,u:s.people[0],cycle:s.cycles.find(c=>c.month==='2026-12'),contacts:[contact('admin','管理员'),contact('boss','拉长甲','admin'),contact('w1','作业员甲','boss'),contact('w2','作业员乙','boss'),contact('frozen','飞书已停用员工','boss',false)]};
}
const by=(s,id)=>s.people.find(p=>p.id===id);
test('只列出飞书在职但本系统停用的账号；离职、飞书停用的另列，不能启用',()=>{
 const {s,u,contacts}=fixture(),f=disabledContacts(s,contacts);
 assert.deepEqual(f.people.map(p=>p.id),['boss','w1','w2']);assert.deepEqual(f.gone,['已离职员工','飞书已停用员工']);assert.equal(disabledContacts(s,null),null);
 for(const id of ['left','frozen','不存在'])assert.throws(()=>enablePeople(s,u,contacts,{ids:['w1',id]},at),/重新选择/);
 assert.equal(by(s,'w1').active,false);assert.throws(()=>enablePeople(s,u,contacts,{ids:[]},at),/请选择/);assert.throws(()=>enablePeople(s,u,null,{ids:['w1']},at),/先同步/);
 assert.throws(()=>enablePeople(s,by(s,'w1'),contacts,{ids:['w1']},at),/管理员/);
});
test('启用后考核单原样继续，再次同步飞书也不会变回停用',()=>{
 const {s,u,contacts}=fixture(),before=structuredClone(s.assessments);
 assert.equal(enablePeople(s,u,contacts,{ids:['boss','w1','w2']},at).enabled,3);
 assert(['boss','w1','w2'].every(id=>by(s,id).active));assert.deepEqual(s.assessments,before);
 mergeDirectory(s,contacts);assert(['boss','w1','w2'].every(id=>by(s,id).active));assert.equal(by(s,'left').active,false);assert.equal(by(s,'frozen').active,false);
 assert.deepEqual(disabledContacts(s,contacts).people,[]);
});
test('上级停用期间被清空的直属上级，启用后按飞书补上；手动指定的不改',()=>{
 const {s,u,contacts}=fixture();mergeDirectory(s,contacts);assert.equal(by(s,'w1').managerId,null);Object.assign(by(s,'w2'),{managerId:'admin',managerAssignmentSource:'manual'});
 enablePeople(s,u,contacts,{ids:['boss','w1','w2']},at);assert.equal(by(s,'w1').managerId,'boss');assert.equal(by(s,'w2').managerId,'admin');
});
test('不勾选某个周期时移出本期名单，原考核单保留可恢复',()=>{
 const {s,u,cycle,contacts}=fixture(),f=disabledContacts(s,contacts);assert.equal(f.cycles[0].month,'2026-12');assert.equal(f.cycles[0].count,3);const form=structuredClone(s.assessments.find(a=>a.employeeId==='w1'));
 const r=enablePeople(s,u,contacts,{ids:['w1'],skipCycleIds:[cycle.id]},at);assert.equal(r.removed,1);assert(!s.assessments.some(a=>a.employeeId==='w1'));assert(s.assessments.some(a=>a.employeeId==='w2'));
 mutate(s,u,'setRosterParticipation',{cycleId:cycle.id,personId:'w1',include:true});assert.equal(s.assessments.find(a=>a.employeeId==='w1').id,form.id);
 assert.throws(()=>enablePeople(s,u,contacts,{ids:['w2'],skipCycleIds:['x']},at),/考核周期/);
});
test('接口：仅管理员可看可启用，写入操作记录',async()=>{
 const {s,contacts}=fixture(),env=await adapters(resolve('work/enable-people-'+crypto.randomUUID()));
 try{
  const row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,s);
  env.APP_MESSAGING={...applicationMessaging(env.sql,{env,client:{directory:async()=>({departments:[],users:contacts.map(c=>({open_id:c.openId,name:c.name,leader_user_id:c.leaderOpenId,status:{is_frozen:!c.active}}))})},base:'https://example.test/performance/',appId:'cli_test'}),kick(){}};
  const call=async(path,id,body)=>{const {revision}=await readStore(env.DB,'company',false),r=await api(new Request('https://example.test/api/app-messaging/'+path,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...body,revision})}:{}),env,{key:'company',userId:id,demo:false});return {status:r.status,...await r.json()};};
  assert.equal((await call('directory','admin')).disabled,null);assert.equal((await call('enable-people','admin',{ids:['w1']})).status,409);
  assert.equal((await call('preview-directory','admin',{})).status,200);
  const d=await call('directory','admin');assert.equal(d.disabled.people.length,3);
  assert.equal((await call('enable-people','w1',{ids:['w1']})).status>=400,true);
  const r=await call('enable-people','admin',{ids:d.disabled.people.map(p=>p.id)});assert.equal(r.status,200);assert.equal(r.counts.enabled,3);
  const {state}=await readStore(env.DB,'company',false),log=state.audit.at(-1);assert.equal(log.action,'批量启用飞书账号');assert.equal(log.details.names.length,3);assert(by(state,'w1').active);
  assert.equal((await call('directory','admin')).disabled.people.length,0);
 }finally{env.sql.close();}
});
