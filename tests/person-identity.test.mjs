import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {emptyState,demoState,actorFor,mutate,api,readStore,writeStore} from '../lib/performance.mjs';
import {ACCOUNT_DISABLED_MESSAGE,feishuPersonBinding} from '../lib/person-identity.mjs';
import {adapters} from '../local/adapter.mjs';

test('已绑定但停用的身份不被当作新员工，不自动恢复账号',()=>{
 const p={id:'old',name:'原员工',active:false,roles:['manager'],feishuOpenId:'ou_existing'},s={people:[p]};
 assert.deepEqual(feishuPersonBinding(s,'ou_existing'),{status:'disabled',person:p});assert.throws(()=>actorFor(s,'old'),e=>e.status===403&&e.message===ACCOUNT_DISABLED_MESSAGE);assert.equal(p.active,false);assert(!ACCOUNT_DISABLED_MESSAGE.includes('尚未开通'));
});
test('启用身份保持原编号及角色，空身份和新身份不能匹配，重复绑定拒绝',()=>{
 const p={id:'original',active:true,roles:['hrbp'],feishuOpenId:'ou_existing'},s={people:[p]};assert.equal(feishuPersonBinding(s,'ou_existing').person,p);assert.equal(feishuPersonBinding(s,'ou_existing').status,'active');for(const id of ['',null,'ou_new'])assert.equal(feishuPersonBinding(s,id).status,'missing');s.people.push({...p,id:'other',active:false});assert.deepEqual(feishuPersonBinding(s,'ou_existing'),{status:'conflict',person:null});assert.throws(()=>actorFor(s,'unknown'),e=>e.status===403);
});
async function setup(){const s=emptyState();s.people=[{id:'admin',name:'管理员',dept:'人力',roles:['admin'],active:true},{id:'old',name:'原员工',dept:'研发',roles:['manager'],active:false,managerId:'admin',hrbpId:null,hrdId:null,position:'主管',feishuOpenId:'ou_existing'}];const env=await adapters(resolve('work/person-identity-'+crypto.randomUUID()));const row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,s);env.sql.prepare('INSERT INTO login_requests(id,open_id,name,created_at) VALUES(?,?,?,?)').run('pending','ou_existing','原员工',new Date().toISOString());return {s,env};}
async function post(env,path,body,user='admin'){const row=await readStore(env.DB,'company',false);return api(new Request('https://test.local/api/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({revision:row.revision,...body})}),env,{key:'company',userId:user,demo:false});}
test('停用身份的开通申请不能新建第二个人，也不能绑定给别的人员',async()=>{
 const {env}=await setup();try{const before=await readStore(env.DB,'company',false);for(const body of [{requestId:'pending',name:'新员工',dept:'研发',roles:[]},{requestId:'pending',employeeId:'admin'}]){const response=await post(env,'approveAccess',body);assert.equal(response.status,409);assert.match((await response.json()).error,/已绑定原员工/);}assert.deepEqual(await readStore(env.DB,'company',false),before);assert(await env.ACCESS_REQUESTS.get('pending'));}finally{env.sql.close();}
});
test('历史会话在账号停用后不能提交，伪造演示身份不能绕过；失败不写绩效',async()=>{
 const {env}=await setup();try{const before=await readStore(env.DB,'company',false);const response=await post(env,'submitMonthlyForm',{id:'any',kind:'manager'},'old');assert.equal(response.status,403);assert.equal((await response.json()).error,ACCOUNT_DISABLED_MESSAGE);const state=await api(new Request('https://test.local/api/state',{headers:{'x-demo-user':'admin'}}),env,{key:'company',userId:'old',demo:false});assert.equal(state.status,403);assert.deepEqual(await readStore(env.DB,'company',false),before);}finally{env.sql.close();}
});
test('明确恢复原账号后原绑定和角色不变，原会话可以重新读取自己的工作区',async()=>{
 const {env}=await setup();try{const before=(await readStore(env.DB,'company',false)).state,person=before.people.find(p=>p.id==='old');assert.equal((await post(env,'savePerson',{...person,personId:person.id,active:true})).status,200);const after=(await readStore(env.DB,'company',false)).state;assert.deepEqual(after.people.find(p=>p.id==='old'),{...person,active:true});assert.deepEqual(after.assessments,before.assessments);assert.equal(after.people.length,before.people.length);assert.equal((await api(new Request('https://test.local/api/state'),env,{key:'company',userId:'old',demo:false})).status,200);assert.equal(feishuPersonBinding(after,'ou_existing').person.id,'old');}finally{env.sql.close();}
});
test('分派报错明确指出另一位已停用评分人，不能误报正常的评分人',()=>{
 const s=demoState(),admin=s.people.find(p=>p.roles.includes('admin')),a=s.assessments[0],normal=s.people.find(p=>p.id==='xu'),inactive=s.people.find(p=>p.id==='he');normal.name='正常评分人';inactive.name='已停用的另一位';inactive.active=false;const before=JSON.stringify(s);assert.throws(()=>mutate(s,admin,'assignMonthlyCollaboration',{assessmentIds:[a.id],reviewerIds:[normal.id,inactive.id]}),e=>e.message.includes('已停用的另一位')&&!e.message.includes('正常评分人'));assert.equal(JSON.stringify(s),before);
});
