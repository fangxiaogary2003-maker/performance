import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {api,demoState} from '../lib/performance.mjs';
import {safeReturnTo} from '../lib/app-path.mjs';
import {departmentReviews} from '../local/department-reviews.mjs';
import {parseReviewTasks,summarizeReview,linkedChildren} from '../lib/department-review.mjs';

function fixture(t){
 const sql=new DatabaseSync(':memory:'); t.after(()=>sql.close());
 sql.exec('CREATE TABLE workspaces(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL)');
 const s=demoState(),month=s.cycles[0].month;
 const commit=()=>sql.prepare('INSERT OR REPLACE INTO workspaces VALUES(?,?,?,?)').run('company',1,JSON.stringify(s),'now');
 const env={sql,DB:{prepare(q){return {bind(...args){return {async first(){return sql.prepare(q).get(...args);}};}};}},DEPARTMENT_REVIEWS:departmentReviews(sql)};
 const lead=s.people.find(p=>p.id==='zhou');
 s.people.push({...lead,id:'otherBoss',name:'另一位上级'},{id:'reader',name:'查看者',active:true,roles:['viewer']});
 s.people.find(p=>p.id==='he').managerId='otherBoss';
 for(const a of s.assessments){
  if(a.employeeId==='he')a.managerId='otherBoss';
  a.assessmentScope='hrbp_okr';
 }
 commit();
 const rows=['lin','he'].map((ownerId,i)=>({id:'d'+i,name:'部门'+i,ownerId,owner:s.people.find(p=>p.id===ownerId).name,month,
   record:{tasks:parseReviewTasks('a\t父级任务\t80%\t9\t8\nb\t其他任务\t20\t10\t9'),ratings:{a:{quality:8}},children:{a:[{id:'child',title:'子任务'}]},excluded:[{title:'不考核'}]}}));
 const service=env.DEPARTMENT_REVIEWS;
 service.seed(rows);
 const save=(b,actor='zhou')=>service.save(actor,{id:'d0',month,version:1,...b});
 const read=(actor='zhou',m=month)=>service.list(s,s.people.find(p=>p.id===actor),m).departments;
 const request=(userId,path,body,origin='https://example.test')=>api(new Request('https://example.test/api/'+path,{method:body?'POST':'GET',headers:{origin,'Content-Type':'application/json'},body:body&&JSON.stringify(body)}),env,userId?{key:'company',userId,demo:false}:null);
 return {sql,s,commit,service,rows,save,read,month,request,env};
}
test('按月独立保存，上级时效和质量等权，仅父项计分，缺项与零分不同',t=>{
 const {read,save,s,sql,service,rows}=fixture(t);
 const before=sql.prepare('SELECT * FROM workspaces').get();
 assert.equal(read()[0].summary.total,null);
 assert.equal(read()[0].summary.self,87);
 const result=save({action:'rate',ratings:[{id:'a',time:10,quality:8,note:'按时'},{id:'b',time:0,quality:0}]});
 assert.equal(result.summary.total,72);assert.equal(result.summary.count,2);
 assert.equal(read('zhou',s.cycles[1].month)[0].summary.size,0);
 service.seed(rows);
 assert.deepEqual(read('chen')[0].record,result.record);
 assert.deepEqual(sql.prepare('SELECT * FROM workspaces').get(),before);
 assert.equal(sql.prepare('SELECT count(*) n FROM department_review_versions WHERE department_id=?').get('d0').n,2);
});
test('62%权重与自评缺失不会误报总分，真正的零分可显示',()=>{
 const record={tasks:[{id:'t',weight:62,time:9,quality:9}],ratings:{t:{time:0,quality:0}}};
 assert.equal(summarizeReview(record).total,null);assert.equal(summarizeReview(record).self,null);
 record.tasks[0].weight=100;record.tasks[0].time=null;
 assert.equal(summarizeReview(record).total,0);assert.equal(summarizeReview(record).self,null);
});
test('正式登录与每个部门的权限均在服务端检查，菜单和接口不会暴露其他部门',async t=>{
 const {month,request,s,commit,read,env}=fixture(t);
 const path='department-reviews?month='+month;
 assert.equal((await request(null,path)).status,401);
 for(const actor of ['reader','lin','he','xu']){
   assert.equal((await request(actor,path)).status,403);
   assert(!(await (await request(actor,'state')).json()).workspace.pages.includes('departmentOkr'));
 }
 const state=await (await request('zhou','state')).json();
 assert(state.workspace.pages.includes('departmentOkr')); assert(!JSON.stringify(state).includes('父级任务'));
 assert.equal(read('chen').length,2);assert.deepEqual(read().map(x=>x.id),['d0']);
 assert.deepEqual(read('otherBoss').map(x=>x.id),['d1']);
 const allowed=await request('zhou',path);assert.match(allowed.headers.get('cache-control'),/no-store/);
 assert.deepEqual((await allowed.json()).candidates,[]);
 assert.equal((await api(new Request('https://example.test/api/'+path),env,{key:'company',userId:'chen',demo:true})).status,403);
 const body={action:'rate',id:'d1',month,version:1,ratings:[{id:'a',time:10,quality:9}]};
 assert.equal((await request('zhou','department-reviews',body)).status,403);
 body.id='d0';
 assert.equal((await request('zhou','department-reviews',body,'https://other.test')).status,403);
 assert.equal((await request('zhou','department-reviews',body)).status,200);
 s.people.find(p=>p.id==='lin').managerId='otherBoss';commit();
 assert.equal((await request('zhou',path)).status,403);
 assert.equal((await request('zhou','department-reviews',{...body,version:2})).status,403);
 assert.deepEqual(read('otherBoss').map(x=>x.id),['d1']);
 assert(safeReturnTo('/performance/?page=departmentOkr&month='+month,'https://example.test','/performance').includes('page=departmentOkr'));
});
test('只允许修改对应的未发布、在名单内且启用OKR的月单',t=>{
 const {save,s,read,commit}=fixture(t);
 const a=s.assessments[0],person=s.people.find(p=>p.id===a.employeeId);
 for(const change of [()=>a.status='archived',()=>{a.status='active';person.active=false;},
  ()=>{person.active=true;person.assessmentPaused=true;},()=>{person.assessmentPaused=false;a.moduleParticipation={okr:false};},
  ()=>{delete a.moduleParticipation;s.rosterExclusions=[{cycleId:a.cycleId,personId:person.id}];}]){
    change();commit();assert.throws(()=>save({action:'payroll',url:'https://example.test'},'chen'),e=>e.status===403);
    assert(!read('chen').some(d=>d.id==='d0'&&d.editable));
 }
});
test('同一部门同月拒绝过期修改，不同月和不同部门互不影响',t=>{
 const {save,read,s,month}=fixture(t);
 const rated={action:'rate',ratings:[{id:'a',time:8,quality:9}]};
 save(rated);
 assert.throws(()=>save(rated,'chen'),e=>e.status===409);
 assert.equal(save({...rated,id:'d1'},'otherBoss').version,2);
 save({action:'import',input:'x\tABC\t100',version:0,month:s.cycles[1].month});
 assert.equal(read('zhou',month)[0].record.ratings.a.time,8);
 assert.equal(read('zhou',s.cycles[1].month)[0].record.tasks[0].id,'x');
});
test('导入按ID合并、关联去重，校验链接和分数，失败不破坏原记录',t=>{
 const {save,read}=fixture(t);
 const before=read();
 for(const action of [
  {action:'payroll',url:'javascript:alert(1)'},
  {action:'links',taskId:'a',input:'子任务\thttps://user:pass@example.test'},
  {action:'rate',ratings:[{id:'a',time:1,quality:2},{id:'b',time:11,quality:0}]},
  {action:'rate',ratings:[{id:'child',time:8,quality:8}]},
  {action:'import',input:'__proto__\tx\t25'},
  {action:'import',input:'child\tx\t30'},
  {action:'import',input:'x\t新任务\t50\nx\t重复项\t50'},
  {action:'import',input:'a\t新任务\t100'},
  {action:'import',input:'b\t其他任务\t100',replace:true}]){
   assert.throws(()=>save(action));
 }
 assert.deepEqual(read(),before);
 const v2=save({action:'import',input:'源记录ID\t名称\t权重\na\t父级任务\t75％\t0\t10\nc\t补充任务\t5'});
 assert.equal(v2.summary.weight,100);assert.equal(v2.record.ratings.a.quality,8);
 const v3=save({action:'children',taskId:'a',version:2,input:'child\t子任务\t完成\t验收\thttps://example.test/c'});
 assert.equal(v3.record.children.a.length,1);
 const v4=save({action:'links',taskId:'a',version:3,input:'相同\thttps://example.test/c\n另一项',url:'https://example.test/task'});
 assert.equal(linkedChildren(v4.record,'a').length,2);
 const v5=save({action:'payroll',url:'https://example.test/pay',version:4});
 assert.equal(v5.record.payrollUrl,'https://example.test/pay');assert.equal(v5.summary.size,3);
});
test('添加部门仅允许管理员选择当前参评人员，重新打开后仍按其直属上级授权',t=>{
 const {read,save,env,sql,s}=fixture(t);
 const add={action:'add',name:'新增组',ownerId:'lin'};
 assert.throws(()=>save(add),e=>e.status===403);
 const added=save(add,'chen');
 assert.throws(()=>save(add,'chen'),e=>e.status===409);
 assert.equal(read().at(-1).id,added.id);
 const other=departmentReviews(sql).list(s,s.people.find(p=>p.id==='otherBoss'),s.cycles[0].month);
 assert(!other.departments.some(d=>d.id===added.id));
});
