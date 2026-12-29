import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unconfirm,confirmSetup,employeeSave} from './confirm-setup.mjs';
import {emptyState,mutate,view as project} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {monthlyFormSource,monthlyFormEditSource} from '../lib/monthly-form.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {hrbpReviewSource} from '../lib/hrbp-review.mjs';
import {effectiveOkr} from '../lib/external-okr.mjs';
import {cycleProgress} from '../lib/cycle-progress.mjs';
import {plannedCycleIds} from '../lib/assessment-period.mjs';
import {applyTaskLink} from '../lib/task-links.mjs';
import {taskTablePreview,tableColumns,columnIds} from '../lib/task-score-table.mjs';
import {WORK_SHEET_HEADERS,WORK_SHEET_COLUMNS,parseWorkSheetTable,matchWorkSheets,workSheetForms,workSheetTable,extraHeaders,weightTotal,scoreLevel,sheetProblems,scoreGuideRows,workSheetTemplate} from '../lib/work-sheet.mjs';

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

test('直属上级可以录入下属任务，自动出现在HRBP的考评表维护；员工只补自己的部分',()=>{
 const f=fixture(),a=f.A('e1');assert.equal(seen(f,'m',a.id).workSheetAccess.managerProblem,null);assert.equal(seen(f,'e1',a.id).workSheetAccess.managerProblem,undefined);
 save(f,'m','manager',a,[plan({...done,managerTimeliness:10,managerQuality:10})]);
 assert.equal(a.workSheet.kind,'manager');assert.equal(a.workSheet.rows[0].result,'','上级不能替员工填写');assert.equal(a.workSheet.rows[0].managerTimeliness,undefined);
 const t=roster(f,'h',a.id);assert.equal(t.source,'考核表');assert.equal(t.enteredBy,'manager');assert.equal(t.enteredByName,'主管');
 save(f,'e1','employee',a,a.workSheet.rows.map(r=>({...r,...done})));assert.throws(()=>save(f,'e1','employee',a,a.workSheet.rows.map(r=>({...r,title:'改名'}))),/不能再改/);assert.equal(a.workSheet.rows[0].title,'上线客服系统');assert.equal(a.workSheet.kind,'manager');assert.equal(a.workSheet.filledByName,'张三');
 assert.throws(()=>save(f,'m','manager',a,a.workSheet.rows),/已由HRBP确认/);unconfirm(f.s,a.id);save(f,'m','manager',a,[{...a.workSheet.rows[0],due:'12月25日前'}]);assert.equal(a.workSheet.rows[0].due,'12月25日前');assert.equal(a.workSheet.rows[0].result,'已上线');
 submit(f,a);assert.throws(()=>save(f,'m','manager',a,a.workSheet.rows),/已由HRBP确认/);
 mutate(f.s,f.P('m'),'scoreWorkSheet',{id:a.id,version:a.workSheet.version,rows:[{id:a.workSheet.rows[0].id,timeliness:8,quality:9,comment:'资料齐全'}]});assert.equal(effectiveOkr(a).score,85);
});
test('只有直属上级能以上级身份录入；员工先录入的上级也能改，版本冲突会提示',()=>{
 const f=fixture(),a=f.A('e1');for(const u of ['m2','h','e1','admin'])assert.throws(()=>save(f,u,'manager',a,[plan()]),/仅直属上级/);
 save(f,'e1','employee',a,[plan(done)]);assert.equal(roster(f,'h',a.id).enteredBy,'employee');unconfirm(f.s,a.id);assert.throws(()=>save(f,'m','manager',a,[plan()],0),/刚被更新/);
 save(f,'m','manager',a,[{...a.workSheet.rows[0],weight:60},plan({title:'第二项',weight:40})]);assert.equal(a.workSheet.rows[0].result,'已上线');assert.equal(a.workSheet.rows[1].result,'');assert.equal(a.workSheetHistory.length,1);
 assert.throws(()=>save(f,'m','manager',a,[null]),/格式无效/);
});
test('直接填分：设置时不填分数，考评时HRBP再填；不再算作未设置，但缺分仍不能发布',()=>{
 const f=fixture(),a=f.A('e1'),keys=()=>cycleProgress(f.s,f.c.id).rows.find(r=>r.name==='张三').pending.map(p=>p.key);save(f,'m','manager',a,[plan()]);
 assert.throws(()=>mutate(f.s,f.P('h3'),'setDirectScore',{id:a.id,source:hrbpOkrSource(f.s,a)}),/不是你负责/);
 mutate(f.s,f.P('h'),'setDirectScore',{id:a.id,source:hrbpOkrSource(f.s,a)});assert(!a.workSheet);assert.equal(a.workSheetHistory.length,1);assert.equal(a.directScore.byName,'HRBP甲');assert.equal(f.s.audit.at(-1).action,'setDirectScore');
 const t=roster(f,'h',a.id);assert.equal(t.source,'HRBP录入');assert.equal(t.score,null);assert(keys().includes('hrbp_okr'));
 assert.throws(()=>save(f,'e1','employee',a,[plan(done)]),/HRBP直接录入/);assert.throws(()=>save(f,'m','manager',a,[plan()]),/HRBP直接录入/);
 const ctx=f.s;mutate(f.s,f.P('h'),'submitHrbpReview',{id:a.id,source:hrbpReviewSource(ctx,a),okr:{score:88,comment:''}});assert.equal(effectiveOkr(a).score,88);assert(!keys().includes('hrbp_okr'));
 assert.throws(()=>mutate(f.s,f.P('h'),'setDirectScore',{id:a.id,off:true,source:hrbpOkrSource(f.s,a)}),/已填写任务分/);
});
test('直接填分可以取消，也可以批量选择；已有考核表的不会被批量覆盖',()=>{
 const f=fixture(),a=f.A('e1'),b=f.A('e2');mutate(f.s,f.P('h'),'setDirectScore',{ids:[a.id,b.id]});assert(a.directScore&&b.directScore);
 mutate(f.s,f.P('h'),'setDirectScore',{id:a.id,off:true,source:hrbpOkrSource(f.s,a)});assert(!a.directScore);save(f,'e1','employee',a,[plan(done)]);
 assert.throws(()=>mutate(f.s,f.P('h'),'setDirectScore',{ids:[a.id]}),/已设置工作任务/);assert(a.workSheet);
 save(f,'h','hrbp',b,[plan()]);assert(!b.directScore);assert.equal(b.workSheet.kind,'hrbp');
});
test('12月任务当月就能录入：员工和上级都能提前选到这个月份',()=>{
 const f=fixture();for(const u of ['e1','m','h'])assert.deepEqual(plannedCycleIds(project(f.s,f.P(u),false)),[f.c.id]);assert.deepEqual(plannedCycleIds(project(f.s,f.P('admin'),false)),[]);
});
const snap=(names,rows)=>({fields:names.map((name,i)=>({id:'f'+i,name,type:'text'})),records:rows.map((r,n)=>({record_id:'rec'+n,fields:Object.fromEntries(r.map((v,i)=>['f'+i,v]))}))});
const NAMES=['员工ID','姓名','考核月份','项目阶段','任务事项','权重','交付标准要求','交付时效要求','上级建议分','薪资','空列'],ROW=(stage='二期',title='任务甲')=>['e1','张三','2026-12',stage,title,'100%','标准','12-20','9.5','20000',''];
test('多维表多出的列自动排在14列之后；薪资等不读取；空列不带入',()=>{
 const f=fixture(),a=f.A('e1'),x=taskTablePreview(f.s,f.P('h'),f.c.id,snap(NAMES,[ROW()]));assert.deepEqual(x.extra,['项目阶段','上级建议分','空列']);assert.deepEqual(x.extraLeft,['薪资']);
 const cols=tableColumns(snap(NAMES,[]).fields);assert(!columnIds(cols).includes('f9'));assert(!columnIds(tableColumns([{id:'a',name:'姓名'},{id:'b',name:'得分'},{id:'c',name:'备忘'}])).includes('c'),'只有总分的表不读多余列');
 const g=matchWorkSheets(parseWorkSheetTable(x.table,{plan:true}),workSheetForms(f.s,f.P('h'),f.c.id));assert.deepEqual(g[0].problems,[]);
 mutate(f.s,f.P('h'),'importWorkSheets',{cycleId:f.c.id,from:'bitable',link:LINK,keepLink:true,items:[{id:a.id,version:0,rows:g[0].rows}]});
 assert.deepEqual(extraHeaders(a.workSheet.rows),['项目阶段','上级建议分']);const table=workSheetTable(a.workSheet);assert.deepEqual(table[0],[...WORK_SHEET_HEADERS,'项目阶段','上级建议分']);assert.deepEqual(table[1].slice(-2),['二期','9.5']);
 // 发布前员工看不到与上级评分有关的附加列；员工填写后附加列不丢。
 assert.deepEqual(extraHeaders(seen(f,'e1',a.id).workSheet.rows),['项目阶段']);save(f,'e1','employee',a,seen(f,'e1',a.id).workSheet.rows.map(r=>({...r,...done})));assert.deepEqual(extraHeaders(a.workSheet.rows),['项目阶段','上级建议分']);
 const l=f.s.taskLinks[0];assert.equal(applyTaskLink(f.s,l.id,{snapshot:snap(NAMES,[ROW()])},mutate).changed,false);
 const r=applyTaskLink(f.s,l.id,{snapshot:snap(NAMES,[ROW('三期')])},mutate);assert.equal(r.updated,1);assert.equal(a.workSheet.rows[0].extra[0][1],'三期');assert.equal(a.workSheet.rows[0].result,'已上线');
 // 上级在系统里改过后，表格再更新也不覆盖。
 unconfirm(f.s,a.id);save(f,'m','manager',a,[{...a.workSheet.rows[0],due:'上级改的时间'}]);assert.equal(a.workSheet.linkId,undefined);applyTaskLink(f.s,l.id,{snapshot:snap(NAMES,[ROW('四期')])},mutate);assert.equal(a.workSheet.rows[0].due,'上级改的时间');
});
test('列名先按模板完全匹配；Excel多出的列同样靠后，数字不会被当成日期',()=>{
 assert.deepEqual(WORK_SHEET_COLUMNS.map(c=>c.label),WORK_SHEET_HEADERS);
 const [x]=parseWorkSheetTable([['序号','任务完成情况照片','销售额','验收日期',...WORK_SHEET_HEADERS],[1,'图1',46010,46010,'甲',100,'标准','12-20','完成','12-19',8,8,'','','','','','来源']]);
 assert.equal(x.row.result,'完成');assert.deepEqual(x.row.extra,[['任务完成情况照片','图1'],['销售额','46010'],['验收日期','2025-12-19']]);
 const f=fixture(),a=f.A('e1');assert.throws(()=>save(f,'h','hrbp',a,[plan({extra:[['列','x'.repeat(2001)]]})]),/2000字/);assert.throws(()=>save(f,'h','hrbp',a,[plan({extra:Array.from({length:31},(_,i)=>['列'+i,'x'])})]),/格式无效/);
});
test('权重合计实时检查；其他内容没填齐时也会提示',()=>{
 assert.equal(weightTotal([{weight:33.33},{weight:33.33},{weight:33.34}]).ok,true);assert.match(weightTotal([{weight:60},{weight:null}]).message,/目前是60%，还差40%/);assert.match(weightTotal([{weight:60},{weight:55.5}]).message,/超出15.5%/);
 const list=sheetProblems([plan({weight:50,title:''}),plan({weight:30})],{plan:true});assert.match(list[0],/还差20%/);assert.equal(list.length,2);
 const f=fixture(),a=f.A('e1');assert.throws(()=>save(f,'m','manager',a,[plan({weight:80})]),/还差20%/);
});
test('时效、质量为10分制：等级与标准一致，百分制分数不能保存；模板附评分标准',()=>{
 for(const [v,name] of [[10,'优秀'],[9,'优秀'],[8.9,'达标'],[7.5,'达标'],[7.4,'预警'],[6,'预警'],[5.9,'待改进'],[4,'待改进'],[3.9,'不合格'],[0,'不合格'],[85,''],[-1,''],[null,'']])assert.equal(scoreLevel(v),name);
 const f=fixture(),a=f.A('e1');assert.throws(()=>save(f,'e1','employee',a,[plan({...done,selfQuality:85})]),/0—10分（10分制）/);
 const guide=JSON.stringify(scoreGuideRows());for(const t of ['10分制','远超时间承诺','全面超越交付标准','100%'])assert(guide.includes(t));assert.equal(workSheetTemplate()[0].length,14);
});
