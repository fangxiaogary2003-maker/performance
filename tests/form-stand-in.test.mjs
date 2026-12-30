import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {keyOf,setupProblem} from '../lib/form-setup-state.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
const vals=v=>Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,v])),plan=(title,weight,o={})=>({title,weight,standard:'标准'+title,due:'12月',source:'',...o}),done={result:'已完成',finishedAt:'12-18',selfTimeliness:8,selfQuality:8,selfNote:''},scored={managerTimeliness:8,managerQuality:8,managerComment:''};
function open(){
 const s=emptyState();s.assessmentScope='hrbp_okr';s.qualitySelfReviewEnabled=true;const of={managerId:'m',hrbpId:'h'},person=(id,roles=[],x={})=>({id,name:'名'+id,dept:'A部',roles,active:true,managerId:null,hrbpId:null,hrdId:null,...x});
 s.people=[person('e',[],of),person('p',[],{...of,staffCategory:'production'}),person('m',['manager']),person('h',['hrbp']),person('h2',['hrbp']),person('admin',['admin','hrbp'],of)];
 const f={s};f.P=id=>f.s.people.find(p=>p.id===id);f.act=(u,x,b)=>mutate(f.s,f.P(u),x,b);f.act('admin','openCycle',{month:'2026-12'});
 f.A=(id='e')=>f.s.assessments.find(a=>a.employeeId===id);f.setup=(u,rows,id='e')=>f.act(u,'saveFormSetup',{id:f.A(id).id,sheet:{version:f.A(id).workSheet?.version||0,rows,way:'online'}});
 f.confirm=(u='admin')=>f.act(u,'confirmForms',{items:[{id:f.A().id,key:keyOf(f.A())}]});f.access=(u,id='e')=>view(f.s,f.P(u),false).assessments.find(a=>a.id===f.A(id).id).workSheetAccess;
 f.fill=()=>f.act('e','saveWorkSheet',{id:f.A().id,kind:'employee',version:f.A().workSheet.version,rows:f.A().workSheet.rows.map(r=>({...r,...done}))});return f;
}
test('管理员可以代HRBP选择录入方式、设置任务并提交确认；其他HRBP和员工本人不行',()=>{
 const f=open();assert.equal(f.access('admin').standIn,null);assert.equal(f.access('admin').kind,null);assert.equal(f.access('h').standIn,undefined);
 f.act('admin','setFormPlan',{id:f.A().id,way:'online'});f.act('admin','setFormPlan',{id:f.A().id,type:'okr'});f.setup('admin',[plan('甲',60),plan('乙',40)]);
 assert.equal(f.A().workSheet.kind,'hrbp');assert.equal(f.A().workSheet.importedBy,'admin');assert.equal(setupProblem(f.A()),null);f.confirm();assert.ok(f.A().formConfirm);
 for(const u of ['h2','m','e']){assert.throws(()=>f.setup(u,[plan('丙',100)]),e=>e.status===403,u);assert.throws(()=>f.act(u,'setFormPlan',{id:f.A().id,way:'excel'}),e=>e.status===403,u);}
 assert.throws(()=>f.setup('admin',[plan('丙',100)],'admin'),e=>e.status===403);
 f.setup('admin',[{type:'production',title:'产量',standard:'定义',goal:'100',weight:100}],'p');assert.equal(f.A('p').workSheet.rows[0].title,'产量');
});
test('代为设置只改任务：不带入自评和评分，员工已填的保留；有评分后只能由HRBP改',()=>{
 const f=open();f.setup('admin',[plan('甲',60,{...done,...scored}),plan('乙',40,{...done,...scored})]);assert.ok(f.A().workSheet.rows.every(r=>!r.result&&r.selfQuality==null&&r.managerQuality==null));
 f.confirm();f.fill();f.setup('admin',f.A().workSheet.rows.map(r=>({...r,due:'12月底',result:'改写',selfQuality:1})));assert.deepEqual(f.A().workSheet.rows.map(r=>[r.due,r.result,r.selfQuality]),[['12月底','已完成',8],['12月底','已完成',8]]);assert.equal(f.A().workSheet.filledBy,'e');
 f.confirm();f.act('e','submitMonthlyForm',{id:f.A().id,kind:'employee',source:monthlyFormSource(f.s,f.A(),'employee'),form:{tasks:[],qualitySelfValues:vals(8),cases:vals('事例')}});
 f.act('m','submitMonthlyForm',{id:f.A().id,kind:'manager',source:monthlyFormSource(f.s,f.A(),'manager'),form:{tasks:[],values:vals(8),comment:'c',work:f.A().workSheet.rows.map(r=>({id:r.id,timeliness:8,quality:8,comment:''}))}});
 assert.match(f.access('admin').standIn,/已有评分/);const version=f.A().workSheet.version;assert.throws(()=>f.setup('admin',[plan('丙',100)]),/已有评分/);assert.throws(()=>f.act('admin','removeWorkSheet',{id:f.A().id,version}),/已有评分/);assert.throws(()=>f.act('admin','setDirectScore',{id:f.A().id,source:hrbpOkrSource(f.s,f.A())}),/已有评分/);
 f.setup('h',f.A().workSheet.rows.map(r=>({...r,due:'12月31日'})));assert.equal(f.A().workSheet.rows[0].managerQuality,8);
});
test('管理员可以改为直接填分，但分数和加减分仍由HRBP填写',()=>{
 const f=open(),src=()=>hrbpOkrSource(f.s,f.A());f.act('admin','setDirectScore',{ids:[f.A().id]});assert.ok(f.A().directScore);
 assert.throws(()=>f.act('admin','setDirectScore',{id:f.A().id,source:src(),score:90}),/HRBP/);assert.throws(()=>f.act('admin','saveExtraRules',{id:f.A().id,expected:null,rules:[]}),/HRBP/);
 f.act('h','saveHrbpOkr',{id:f.A().id,source:src(),score:90,comment:''});assert.throws(()=>f.setup('admin',[plan('丙',100)]),/已有评分/);assert.equal(f.A().hrbpOkrEvaluation.score,90);
});
