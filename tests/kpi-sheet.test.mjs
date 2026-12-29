import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unconfirm,confirmSetup,employeeSave} from './confirm-setup.mjs';
import {emptyState,mutate,view as project} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {monthlyFormSource,monthlyFormEditSource} from '../lib/monthly-form.mjs';
import {effectiveOkr} from '../lib/external-okr.mjs';
import {applyTaskLink} from '../lib/task-links.mjs';
import {taskTablePreview,tableColumns,columnIds} from '../lib/task-score-table.mjs';
import {kpiColumns,goalLabel,parseWorkSheetTable,matchWorkSheets,workSheetForms,workSheetTable,workSheetTemplate,workSheetScore,sheetProblems,sheetWorkValues,extraHeaders,WORK_SHEET_HEADERS} from '../lib/work-sheet.mjs';
import {assessmentSheet} from '../lib/assessment-sheet.mjs';
import {employeeTodo} from '../lib/employee-todos.mjs';

const LINK='https://demo.feishu.cn/base/LdXbbbMZfafzQLsFoArcRBvfnjd?table=tblZaW9PUET9cELA';
function fixture(){
 const s=emptyState();s.assessmentScope='hrbp_okr';s.qualitySelfReviewEnabled=true;const person=(id,name,roles=[],extra={})=>({id,name,dept:'A部',roles,active:true,...extra});
 s.people=[person('e1','张三',[],{managerId:'m',hrbpId:'h'}),person('e2','李四',[],{managerId:'m',hrbpId:'h'}),person('m','主管',['manager'],{managerId:'m2'}),person('m2','总监',['manager']),person('h','HRBP甲',['hrbp']),person('h3','HRBP丙',['hrbp']),person('admin','管理员',['admin'])];
 const P=id=>s.people.find(p=>p.id===id);mutate(s,P('admin'),'openCycle',{month:'2026-12'});mutate(s,P('admin'),'saveFormRule',{name:'规则',approvalReference:'测试批准',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 const c=s.cycles[0];mutate(s,P('admin'),'bindRule',{cycleId:c.id,ruleId:s.rules[0].id});
 const A=id=>new Proxy({},{get:(_,k)=>s.assessments.find(a=>a.employeeId===id)[k]});return {s,c,P,A};
}
const plan=(over={})=>({title:'上线客服系统',weight:100,standard:'全部功能可用',due:'12月20日前',source:'',...over});
const done={result:'已上线',finishedAt:'12月18日',selfTimeliness:8,selfQuality:8,selfNote:''};
const save=(f,u,kind,a,rows,version=a.workSheet?.version||0)=>kind==='employee'&&u===a.employeeId?employeeSave(f.s,f.P(u),a.id,rows,version,mutate):mutate(f.s,f.P(u),'saveWorkSheet',{id:a.id,kind,version,rows});
const seen=(f,u,id)=>project(f.s,f.P(u),false).assessments.find(a=>a.id===id);
const roster=(f,u,id)=>project(f.s,f.P(u),false).roster.find(r=>r.assessmentId===id).task;
const submit=(f,a)=>{confirmSetup(f.s,a.id);const u=f.P(a.employeeId),keys=v=>Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,v]));mutate(f.s,u,'submitMonthlyForm',{id:a.id,kind:'employee',source:monthlyFormSource(f.s,a,'employee'),editSource:monthlyFormEditSource(f.s,a,'employee',u.id),form:{tasks:[],qualitySelfValues:keys(8),cases:keys('事例')}});};

const kpi=(over={})=>({type:'kpi',title:'客户满意度',weight:100,goal:'95%以上',standard:'按月统计并出报告',due:'12月31日',criteria:'95%得9分，每低1%扣1分',source:'',...over});
const filled={result:'达成94%',selfScore:8,selfNote:''};
const HEADS=kpiColumns('月度目标').map(c=>c.label);
// 用户提供的KPI表头，顺序和写法与系统不同。
const ORIGINAL=['考核指标','季度目标','交付标准要求','交付时间要求','目标完成情况\n（责任人填写）','权重','评分标准(10分制）','自评分\n(10分制)','上级评分','评分数据来源/评分说明'];

test('KPI表与OKR表排列一致：先设定，再员工填写，最后上级评分',()=>{
 assert.deepEqual(kpiColumns().map(c=>c.key),['title','weight','goal','standard','due','criteria','result','selfScore','selfNote','managerScore','weighted','managerComment','source']);
 assert.equal(goalLabel({}),'月度目标');assert.equal(goalLabel({kind:'quarter'}),'季度目标');assert.equal(HEADS[2],'月度目标');assert.equal(WORK_SHEET_HEADERS.length,14);
 assert.deepEqual(workSheetTemplate(null,'kpi','季度目标')[0],kpiColumns('季度目标').map(c=>c.label));
});
test('KPI全流程：HRBP设指标，员工填完成情况和自评，上级给一个分，按权重换算百分制',()=>{
 const f=fixture(),a=f.A('e1');save(f,'h','hrbp',a,[kpi({weight:60}),kpi({title:'回款率',weight:40})]);
 assert.equal(roster(f,'h',a.id).type,'kpi');assert.match(employeeTodo(a,[],f.P('e1')).body,/每项指标/);assert.throws(()=>submit(f,a),/目标完成情况和自评分/);
 // 员工改不了指标、目标和评分标准。
 for(const over of [{goal:'改低'},{criteria:'随便'}])assert.throws(()=>save(f,'e1','employee',a,a.workSheet.rows.map(r=>({...r,...filled,...over}))),/不能再改/);
 save(f,'e1','employee',a,a.workSheet.rows.map(r=>({...r,...filled,type:undefined,managerScore:10})));
 assert.equal(a.workSheet.rows[0].goal,'95%以上');assert.equal(a.workSheet.rows[0].criteria,kpi().criteria);assert.equal(a.workSheet.rows[0].type,'kpi');assert.equal(a.workSheet.rows[0].managerScore,undefined);submit(f,a);
 const [x,y]=a.workSheet.rows,score=(u,rows)=>mutate(f.s,f.P(u),'scoreWorkSheet',{id:a.id,version:a.workSheet.version,rows});
 assert.throws(()=>score('m',[{id:x.id,score:80,comment:''},{id:y.id,score:8,comment:''}]),/0—10分/);assert.throws(()=>score('m',[{id:x.id,score:9.5,comment:''},{id:y.id,score:8,comment:''}]),/必须填写上级评语/);assert.throws(()=>score('h',[]),/仅直属上级/);
 score('m',[{id:x.id,score:8.5,comment:''},{id:y.id,score:7,comment:'回款偏慢'}]);
 assert.equal(workSheetScore(a.workSheet),7.9);assert.equal(effectiveOkr(a).score,79);
 const e=seen(f,'e1',a.id).workSheet;assert.equal(e.rows[0].managerScore,undefined);assert.equal(e.rows[1].managerComment,undefined);assert(!JSON.stringify(e).includes('回款偏慢'));
 const out=assessmentSheet(f.s,f.P('h'),a.id),text=JSON.stringify(out.sheets),table=out.sheets.find(([n])=>n==='工作任务考核表')[1];
 assert.deepEqual(table[0],HEADS);assert.equal(table[1][9],8.5);assert.equal(table[1][10],5.1);assert(text.includes('各项上级评分 × 权重 相加'));assert(!text.includes('上级时效评分'));
});
test('上级一次评完时，KPI分数随草稿保存、随综合素质一起提交',()=>{
 const f=fixture(),a=f.A('e1'),keys=Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,8]));save(f,'e1','employee',a,[kpi(filled)]);submit(f,a);
 assert.deepEqual(sheetWorkValues(a.workSheet),[{id:a.workSheet.rows[0].id,score:'',comment:''}]);
 const src=()=>({source:monthlyFormSource(f.s,a,'manager'),editSource:monthlyFormEditSource(f.s,a,'manager','m')}),work=[{id:a.workSheet.rows[0].id,score:8.8,comment:''}];
 mutate(f.s,f.P('m'),'saveMonthlyFormDraft',{id:a.id,kind:'manager',...src(),form:{tasks:[],values:{},comment:'',work}});assert.equal(a.monthlyFormDrafts.manager.form.work[0].score,8.8);
 mutate(f.s,f.P('m'),'submitMonthlyForm',{id:a.id,kind:'manager',...src(),form:{tasks:[],values:keys,comment:'稳定',work}});assert.equal(effectiveOkr(a).score,88);
});
test('原表头可以直接导入，列序不限；评分说明作为高低分的说明',()=>{
 const f=fixture(),table=[['2026年第四季度KPI'],['姓名',...ORIGINAL],['张三','满意度','95%','出报告','46022','达成97%','60%','每低1%扣1分','9.5','9.2','客服系统报表'],['','回款率','90%','按月对账','12-31','达成88%','40%','按比例','8','8',''],['合计']];
 const [g]=matchWorkSheets(parseWorkSheetTable(table,{plan:true}),workSheetForms(f.s,f.P('h'),f.c.id));
 assert.deepEqual(g.problems,[]);assert.equal(g.rows.length,2);const r=g.rows[0];assert.equal(r.type,'kpi');assert.equal(r.goal,'95%');assert.equal(r.result,'达成97%');assert.equal(r.weight,60);assert.equal(r.due,'2025-12-31');assert.equal(r.criteria,'每低1%扣1分');assert.equal(r.selfNote,'客服系统报表');assert.equal(r.managerComment,'客服系统报表');assert.deepEqual(extraHeaders(g.rows),[]);
 mutate(f.s,f.P('h'),'importWorkSheets',{cycleId:f.c.id,items:[{id:g.form.id,version:0,rows:g.rows}]});assert.equal(effectiveOkr(f.A('e1')).score,87.2);
 // 导出的表可以原样再导入。
 const again=parseWorkSheetTable(workSheetTable(f.A('e1').workSheet,'季度目标'));assert.equal(again[0].row.managerScore,9.2);assert.equal(again[0].row.goal,'95%');
 assert.throws(()=>parseWorkSheetTable([['考核指标','权重','季度目标'],['甲',100,'x']],{plan:true}),/缺少列：交付标准要求、交付时间要求、评分标准/);
});
test('权重、必填项和10分制检查同样适用；一张表不能混用两种类型',()=>{
 const f=fixture(),a=f.A('e1');assert.throws(()=>save(f,'h','hrbp',a,[kpi({weight:90})]),/还差10%/);assert.throws(()=>save(f,'h','hrbp',a,[kpi({criteria:''})]),/评分标准必填/);assert.throws(()=>save(f,'h','hrbp',a,[kpi({goal:''})]),/目标必填/);
 assert.throws(()=>save(f,'e1','employee',a,[kpi({...filled,selfScore:95})]),/0—10分/);assert.throws(()=>save(f,'e1','employee',a,[kpi({...filled,selfScore:7})]),/自评说明/);
 assert.throws(()=>save(f,'h','hrbp',a,[kpi({weight:50}),plan({weight:50})]),/只能用一种指标类型/);assert.deepEqual(sheetProblems([kpi()],{plan:true}),[]);
});
test('上级或HRBP可以更换指标类型：完成情况保留，自评重新填写，原表进历史',()=>{
 const f=fixture(),a=f.A('e1');save(f,'e1','employee',a,[plan(done)]);unconfirm(f.s,a.id);
 save(f,'m','manager',a,[kpi({id:a.workSheet.rows[0].id})]);const r=a.workSheet.rows[0];assert.equal(r.type,'kpi');assert.equal(r.result,'已上线');assert.equal(r.selfScore,null);assert.equal(r.selfTimeliness,undefined);assert.equal(r.finishedAt,undefined);assert.equal(a.workSheetHistory.length,1);
 save(f,'h','hrbp',a,[plan()]);assert.equal(a.workSheet.rows[0].type,undefined);assert.equal(a.workSheet.rows[0].selfTimeliness,null);
});
const snap=(names,rows)=>({fields:names.map((name,i)=>({id:'f'+i,name,type:'text'})),records:rows.map((r,n)=>({record_id:'rec'+n,fields:Object.fromEntries(r.map((v,i)=>['f'+i,v]))}))});
test('多维表格联动支持KPI指标表：多余的列靠后，目标变化自动同步，员工已填内容保留',()=>{
 const f=fixture(),a=f.A('e1'),NAMES=['员工','考核月份','所属项目',...ORIGINAL,'薪资'],row=goal=>['张三','2026-12','华东','满意度',goal,'出报告','12-31','','100%','每低1%扣1分','','','','20000'];
 const cols=tableColumns(snap(NAMES,[]).fields);assert.equal(cols.type,'kpi');assert(!columnIds(cols).includes('f'+(NAMES.length-1)));
 const x=taskTablePreview(f.s,f.P('h'),f.c.id,snap(NAMES,[row('95%')]));assert.deepEqual(x.extra,['所属项目']);assert.deepEqual(x.extraLeft,['薪资']);
 const [g]=matchWorkSheets(parseWorkSheetTable(x.table,{plan:true}),workSheetForms(f.s,f.P('h'),f.c.id));assert.deepEqual(g.problems,[]);
 mutate(f.s,f.P('h'),'importWorkSheets',{cycleId:f.c.id,from:'bitable',link:LINK,keepLink:true,items:[{id:a.id,version:0,rows:g.rows}]});save(f,'e1','employee',a,a.workSheet.rows.map(r=>({...r,...filled})));
 const l=f.s.taskLinks[0];assert.equal(applyTaskLink(f.s,l.id,{snapshot:snap(NAMES,[row('95%')])},mutate).changed,false);
 assert.equal(applyTaskLink(f.s,l.id,{snapshot:snap(NAMES,[row('96%')])},mutate).updated,1);assert.equal(a.workSheet.rows[0].goal,'96%');assert.equal(a.workSheet.rows[0].selfScore,8);assert.deepEqual(extraHeaders(a.workSheet.rows),['所属项目']);
 assert.throws(()=>tableColumns(snap(['员工','考核月份','考核指标','权重','季度目标'],[]).fields),/缺少列：交付标准要求/);
});
