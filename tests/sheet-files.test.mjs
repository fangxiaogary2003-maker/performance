import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {rm} from 'node:fs/promises';
import {emptyState,mutate,api,readStore,writeStore,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {keyOf} from '../lib/form-setup-state.mjs';
import {addSheetFile,attachProblem,fileProblem,FILES_PER_ROW} from '../lib/sheet-files.mjs';
import {adapters} from '../local/adapter.mjs';
const vals=(l,v)=>Object.fromEntries(l.map(i=>[i.key,v])),plan=(title,weight,o={})=>({title,weight,standard:'标准'+title,due:'12月',source:'',...o}),done={result:'已完成',finishedAt:'12-18',selfTimeliness:8,selfQuality:8,selfNote:''};
function fixture(){
 const s=emptyState();s.assessmentScope='hrbp_okr';s.qualitySelfReviewEnabled=true;const of={managerId:'m',hrbpId:'h'},person=(id,roles=[],x={})=>({id,name:'名'+id,dept:'A部',roles,active:true,managerId:null,hrbpId:null,hrdId:null,...x});
 s.people=[person('e',[],of),person('e2',[],of),person('p',[],{...of,staffCategory:'production'}),person('m',['manager']),person('m2',['manager']),person('h',['hrbp']),person('h2',['hrbp']),person('r1',[],{dept:'B部'}),person('r2',[],{dept:'B部'}),person('admin',['admin'])];
 const f={s};f.P=id=>f.s.people.find(p=>p.id===id);f.act=(u,x,b)=>mutate(f.s,f.P(u),x,b);f.act('admin','openCycle',{month:'2026-12'});
 f.A=(id='e')=>f.s.assessments.find(a=>a.employeeId===id);f.rows=()=>f.A().workSheet.rows;f.files=()=>f.rows().map(r=>(r.files||[]).map(x=>x.name).join());
 f.sheet=(rows,u='h',kind='hrbp')=>f.act(u,'saveWorkSheet',{id:f.A().id,kind,version:f.A().workSheet?.version||0,rows});
 f.confirm=()=>f.act('h','confirmForms',{items:[{id:f.A().id,key:keyOf(f.A())}]});
 f.fill=()=>f.act('e','saveWorkSheet',{id:f.A().id,kind:'employee',version:f.A().workSheet.version,rows:f.rows().map(({files,...r})=>({...r,...done}))});
 f.self=()=>f.act('e','submitMonthlyForm',{id:f.A().id,kind:'employee',source:monthlyFormSource(f.s,f.A(),'employee'),form:{tasks:[],qualitySelfValues:vals(FORM_TEMPLATE.quality,8),cases:vals(FORM_TEMPLATE.quality,'事例')}});
 f.add=(i,name,u='e')=>addSheetFile(f.s,f.P(u),f.A(),f.rows()[i].id,{id:'f-'+name,name,size:1000,at:'t'});
 return f;
}
const ready=()=>{const f=fixture();f.sheet([plan('甲',60),plan('乙',40)]);f.confirm();return f;};
test('只有本人能上传，时间与填写完成情况一致：确认后可传，提交后不能，退回后可以',()=>{
 const f=fixture();assert.match(attachProblem(f.s,f.P('e'),f.A()),/还没有/);f.sheet([plan('甲',60),plan('乙',40)]);assert.throws(()=>f.add(0,'a.pdf'),/HRBP/);f.confirm();
 for(const u of ['m','h','admin','r1'])assert.throws(()=>f.add(0,'a.pdf',u),e=>e.status===403);
 f.add(0,'a.pdf');f.fill();f.add(1,'b.xlsx');f.self();assert.deepEqual(f.files(),['a.pdf','b.xlsx']);assert.throws(()=>f.add(0,'c.pdf'),/已提交/);
 const x=f.rows()[0].files[0],del=()=>f.act('e','removeSheetFile',{id:f.A().id,rowId:f.rows()[0].id,fileId:x.id});assert.throws(del,/已提交/);
 f.act('h','returnToScorer',{id:f.A().id,target:'employee',submissionId:f.A().monthlySubmission.id,reason:'补充'});assert.throws(()=>f.act('m','removeSheetFile',{id:f.A().id,rowId:f.rows()[0].id,fileId:x.id}),e=>e.status===403);
 del();assert.deepEqual(f.files(),['','b.xlsx']);assert.equal(f.s.audit.at(-1).details.file,'a.pdf');
 assert.match(attachProblem(f.s,f.P('p'),f.A('p')),/产线员工/);
});
test('附件不改考核表版本和确认状态；保存、改名、调换顺序、重新导入后仍跟着原任务',()=>{
 const f=ready(),v=f.A().workSheet.version,key=keyOf(f.A());f.add(0,'甲.pdf');f.add(1,'乙.pdf');assert.equal(f.A().workSheet.version,v);assert.equal(keyOf(f.A()),key);
 f.fill();assert.deepEqual(f.files(),['甲.pdf','乙.pdf']);
 const [a,b]=f.rows();f.sheet([b,{...a,title:'甲（改名）'}]);assert.deepEqual(f.rows().map(r=>[r.title,r.files[0].name]),[['乙','乙.pdf'],['甲（改名）','甲.pdf']]);
 f.sheet([plan('甲（改名）',50,done),plan('丙',50,done)]);assert.deepEqual(f.files(),['甲.pdf','']);assert.equal(f.A().workSheetHistory.at(-1).rows[0].files[0].name,'乙.pdf');
});
test('提交内容里的附件信息不被采信；上级评分和退回重评不影响附件',()=>{
 const f=ready();f.add(0,'甲.pdf');f.act('e','saveWorkSheet',{id:f.A().id,kind:'employee',version:f.A().workSheet.version,rows:f.rows().map(r=>({...r,...done,files:[{id:'x',name:'伪造'}]}))});assert.deepEqual(f.files(),['甲.pdf','']);
 f.self();f.act('m','submitMonthlyForm',{id:f.A().id,kind:'manager',source:monthlyFormSource(f.s,f.A(),'manager'),form:{tasks:[],values:vals(FORM_TEMPLATE.quality,8),comment:'c',work:f.rows().map(r=>({id:r.id,timeliness:8,quality:8,comment:''}))}});assert.deepEqual(f.files(),['甲.pdf','']);
 f.act('h','returnToScorer',{id:f.A().id,target:'manager',submissionId:f.A().monthlySubmission.id,reason:'重评'});assert.deepEqual(f.files(),['甲.pdf','']);
});
test('数量、大小和格式限制',()=>{
 const f=ready();for(let i=0;i<FILES_PER_ROW;i++)f.add(0,i+'.pdf');assert.throws(()=>f.add(0,'x.pdf'),/最多上传10个/);f.add(1,'x.pdf');
 assert.equal(fileProblem('总结.docx',10),'');for(const [n,s] of [['a.exe',1],['A.BAT ',1],['空.pdf',0],['大.zip',10*1024*1024+1],['',5]])assert.ok(fileProblem(n,s),n);
 f.rows()[1].files[0].size=100*1024*1024;assert.throws(()=>f.add(1,'y.pdf'),/合计不能超过100MB/);
});
test('接口：上传后本人、上级、HRBP、管理员可以下载，其他人不能；与他人同时保存时自动重试',async()=>{
 const dir=resolve('work/sheet-files-'+crypto.randomUUID()),env=await adapters(dir);try{
  const f=ready();f.act('h','assignMonthlyCollaboration',{assessmentIds:[f.A().id],reviewerIds:['r1','r2'],reason:'分派'});const init=await readStore(env.DB,'t',false);await writeStore(env.DB,'t',init.revision,f.s);const id=f.A().id,rowId=f.rows()[0].id;
  const as=u=>({key:'t',userId:u,demo:false}),up=(u,name,body,row=rowId,e=env)=>api(new Request('http://localhost/api/upload?assessmentId='+id+'&rowId='+row,{method:'POST',headers:{'x-file-name':encodeURIComponent(name)},body}),e,as(u));
  const r=await up('e','工作总结.docx','内容');assert.equal(r.status,200);const {file}=await r.json();
  for(const [u,status] of [['e',200],['m',200],['h',200],['admin',200],['e2',403],['m2',403],['h2',403],['r1',403]])assert.equal((await api(new Request('http://localhost/api/file/'+file.id),env,as(u))).status,status,u);
  const got=await api(new Request('http://localhost/api/file/'+file.id),env,as('m'));assert.equal(await got.text(),'内容');assert.match(got.headers.get('content-disposition'),/^attachment; .*docx$/);assert.equal(got.headers.get('x-content-type-options'),'nosniff');
  assert.equal((await up('m','a.pdf','x')).status,403);assert.equal((await up('e','a.exe','x')).status,400);assert.equal((await up('e','a.pdf','')).status,400);assert.equal((await up('e','a.pdf','x','w0-9')).status,409);
  assert.equal((await up('e','大.zip',new Uint8Array(10*1024*1024+1))).status,400);
  // 上传时别人先保存了数据：自动按最新数据重试。
  let hit=0;const busy={...env,BUCKET:{...env.BUCKET,async put(k,b){await env.BUCKET.put(k,b);if(!hit++){const now=await readStore(env.DB,'t',false);await writeStore(env.DB,'t',now.revision,now.state);}}}};
  assert.equal((await up('e','b.pdf','y',rowId,busy)).status,200);assert.equal(hit,2);const {state,revision}=await readStore(env.DB,'t',false);assert.deepEqual(state.assessments.find(a=>a.id===id).workSheet.rows[0].files.map(x=>x.name),['工作总结.docx','b.pdf']);
  assert.ok(!JSON.stringify(view(state,state.people.find(p=>p.id==='r1'),false)).includes('工作总结.docx'));
  const del=await api(new Request('http://localhost/api/removeSheetFile',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,rowId,fileId:file.id,revision})}),env,as('e'));assert.equal(del.status,200);assert.notEqual((await api(new Request('http://localhost/api/file/'+file.id),env,as('e'))).status,200);
 }finally{env.sql.close();await rm(dir,{recursive:true,force:true});}
});
