import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate as rawMutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {tasksOnly,moduleEnabled,availableModules,formWeights,hasModuleExemptions} from '../lib/module-policy.mjs';
import {syncProductionForms} from '../lib/assess-setup.mjs';
import {setPersonType} from '../lib/employment-type.mjs';
import {setupProblem,keyOf} from '../lib/form-setup-state.mjs';
import {PRODUCTION_COLUMNS,parseWorkSheetTable,workSheetTemplate,workSheetTable,managerSheetPending,sheetProblems} from '../lib/work-sheet.mjs';
import {cycleProgress} from '../lib/cycle-progress.mjs';
import {assessmentSheet} from '../lib/assessment-sheet.mjs';
import {employeeTodo} from '../lib/employee-todos.mjs';

const at='2026-12-01T00:00:00.000Z';
// 与正式接口一致：每次保存后同步产线员工的考核单。
const mutate=(s,u,action,b)=>{const r=rawMutate(s,u,action,b);syncProductionForms(s);return r;};
function fixture(month='2026-12'){
 const s=emptyState();s.assessmentScope='hrbp_okr';s.qualitySelfReviewEnabled=true;
 const person=(id,name,roles=[],extra={})=>({id,name,dept:'生产部',roles,active:true,...extra}),of={managerId:'m',hrbpId:'h'};
 s.people=[person('p1','产线甲',[],{...of,staffCategory:'production'}),person('p2','产线乙',[],{...of,staffCategory:'production'}),person('e1','职员甲',[],of),person('m','品质主管',['manager']),person('h','HRBP',['hrbp']),person('r1','评分一'),person('r2','评分二'),person('admin','管理员',['admin'])];
 const P=id=>s.people.find(p=>p.id===id);mutate(s,P('admin'),'openCycle',{month});mutate(s,P('admin'),'saveFormRule',{name:'规则',approvalReference:'测试批准',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 const c=s.cycles[0];mutate(s,P('admin'),'bindRule',{cycleId:c.id,ruleId:s.rules[0].id});
 const A=id=>s.assessments.find(a=>a.employeeId===id&&a.cycleId===c.id);return {s,c,P,A};
}
const row=(over={})=>({type:'production',title:'来料检验',standard:'漏检率=漏检数÷检验数',goal:'漏检率低于0.5%',weight:60,result:'',managerScore:null,...over});
const rows=()=>[row(),row({title:'现场5S',standard:'每周检查',goal:'无不合格项',weight:40})];
const save=(s,P,a,list=rows(),u='h',kind='hrbp')=>mutate(s,P(u),'saveWorkSheet',{id:a.id,kind,version:a.workSheet?.version||0,rows:list});
const confirm=(s,P,a,u='h')=>mutate(s,P(u),'confirmForms',{items:[{id:a.id,key:keyOf(a)}]});
const score=(s,P,a,list,u='m')=>mutate(s,P(u),'scoreWorkSheet',{id:a.id,version:a.workSheet.version,rows:a.workSheet.rows.map((r,i)=>({id:r.id,...list[i]}))});

test('产线员工默认只考核工作任务：没有跨部门和核心素质，工作任务占100%',()=>{
 const {s,P,A}=fixture(),a=A('p1');assert(tasksOnly(a));assert(!tasksOnly(A('e1')));
 assert.deepEqual(availableModules(a),['okr']);assert(!moduleEnabled(a,'quality'));assert(!moduleEnabled(a,'collaboration'));assert.equal(hasModuleExemptions(a),false);
 const w=formWeights(a,FORM_TEMPLATE.referenceWeights);assert.equal(w.work,100);assert.equal(w.okr,100);assert.equal(w.quality,0);assert.equal(w.collaboration,0);
 assert.throws(()=>mutate(s,P('h'),'setCrossReview',{ids:[a.id],enabled:true}),/产线员工/);
 assert.throws(()=>mutate(s,P('h'),'assignMonthlyCollaboration',{assessmentIds:[a.id],reviewerIds:['r1','r2']}),/产线员工/);
});
test('产线考核表的表头与要求一致；模板导出后能原样导入',()=>{
 assert.deepEqual(PRODUCTION_COLUMNS.map(c=>c.label),['考核项目','指标定义','目标','权重（%）','目标完成情况说明（品质主管填写）','上级评分（10分制）','加权得分']);
 const head=workSheetTemplate(null,'production').find(r=>r.includes('考核项目'));assert(PRODUCTION_COLUMNS.every(c=>head.includes(c.label)),JSON.stringify(head));
 const back=parseWorkSheetTable(workSheetTable({rows:[row({weight:100,result:'漏检率0.3%',managerScore:9})]}),{});assert.equal(back.length,1);assert.equal(back[0].row.type,'production');assert.equal(back[0].row.result,'漏检率0.3%');assert.equal(back[0].row.managerScore,9);
 const mine=parseWorkSheetTable([['考核项目','指标定义','目标','权重（%）','目标完成情况说明(品质主管填写)','上级评分','加权得分'],['来料检验','漏检率','低于0.5%','60%','','',''],['现场5S','每周检查','无不合格项','40%','','','']],{plan:true});
 assert.equal(mine.length,2);assert.equal(mine[0].row.type,'production');assert.equal(mine[0].row.title,'来料检验');assert.equal(mine[0].row.standard,'漏检率');assert.equal(mine[0].row.goal,'低于0.5%');
});
test('全流程：HRBP设置并确认，直属上级填写完成情况并评分，员工不用自评，按总分定级后发布',()=>{
 const {s,P,A}=fixture(),a=()=>A('p1');assert.match(setupProblem(a()),/还没有设置/);
 save(s,P,a());assert.equal(setupProblem(a()),null);
 // 确认前不能评分
 assert.equal(managerSheetPending(a()),false);assert.throws(()=>score(s,P,a(),[{score:9,result:'达标'},{score:9,result:'达标'}]),/确认/);
 confirm(s,P,a());assert(managerSheetPending(a()));
 const events=(s.messageEvents||s.appEvents||[]).filter(e=>e.assessmentId===a().id);
 assert(JSON.stringify(s).includes('production_ready:'+a().id));assert(!JSON.stringify(s).includes('form_confirmed:'+a().id),JSON.stringify(events));
 assert.equal(employeeTodo(a(),[],P('p1')).title,'本期无需填写自评');
 // 完成情况说明必填，评分为10分制、0.5一档；高分不另外要求写说明
 assert.throws(()=>score(s,P,a(),[{score:9.5,result:''},{score:9,result:'达标'}]),/目标完成情况说明/);
 assert.throws(()=>score(s,P,a(),[{score:95,result:'达标'},{score:9,result:'达标'}]),/10/);
 score(s,P,a(),[{score:9.5,result:'漏检率0.3%'},{score:9,result:'无不合格项'}]);
 const x=formPreview(s,a(),s.rules[0]);assert.deepEqual(x.blockers,[]);assert.equal(x.work,93);assert.equal(x.finalScore,93);assert.equal(x.grade,'合格');assert.equal(managerSheetPending(a()),false);
 // 员工发布前看得到项目和目标，看不到完成情况和评分
 const seen=view(s,P('p1')).assessments.find(z=>z.id===a().id);assert.equal(seen.workSheet.rows[0].goal,'漏检率低于0.5%');assert(!JSON.stringify(seen).includes('漏检率0.3%'));assert(!/"managerScore":9/.test(JSON.stringify(seen)));
 const text=JSON.stringify(assessmentSheet(s,P('h'),a().id));assert(!/核心素质|跨部门/.test(text),text.match(/.{40}(核心素质|跨部门).{40}/)?.[0]);assert(/漏检率0\.3%/.test(text));
});
test('进度依次为：待HRBP确认 → 待上级评分 → 待发布；发布后员工能看到完成情况、评分和等级',()=>{
 const {s,c,P,A}=fixture(),a=()=>A('p1'),step=()=>cycleProgress(s,c.id).rows.find(r=>r.id===a().id).pending.map(x=>x.key+':'+(x.people||x.personIds||x.ids||[]).length);
 const keys=()=>cycleProgress(s,c.id).rows.find(r=>r.id===a().id).pending.map(x=>x.key);
 const first=keys();assert(!first.some(k=>/self|quality|cross|collab/i.test(k)),first.join());save(s,P,a());confirm(s,P,a());assert.deepEqual(keys(),['manager_sheet'],step().join());
 score(s,P,a(),[{score:10,result:'漏检率0.1%'},{score:9.5,result:'无不合格项'}]);assert.deepEqual(keys(),['publish']);
 mutate(s,P('h'),'publish',{id:a().id});assert.equal(a().finalScore,98);assert.equal(a().grade,'优秀');assert(a().calculationSnapshot.tasksOnly);
 const seen=JSON.stringify(view(s,P('p1')).assessments.find(z=>z.id===a().id));assert(seen.includes('漏检率0.1%'));assert(!/评分一|评分二/.test(seen));
 const text=JSON.stringify(assessmentSheet(s,P('p1'),a().id));assert(!/核心素质|跨部门/.test(text));assert(/98/.test(text));
});
test('员工不能填写；直属上级可以先录入考核项目，确认后不能再改；修改后需要重新确认',()=>{
 const {s,P,A}=fixture(),a=()=>A('p1');
 assert.throws(()=>save(s,P,a(),rows(),'p1','employee'),/不用本人填写/);
 save(s,P,a(),rows(),'m','manager');confirm(s,P,a());assert.throws(()=>save(s,P,a(),rows(),'m','manager'),/HRBP确认/);
 save(s,P,a(),[row({weight:100})]);assert.equal(managerSheetPending(a()),false);assert.throws(()=>score(s,P,a(),[{score:9,result:'达标'}]),/重新确认/);
 confirm(s,P,a());score(s,P,a(),[{score:9,result:'达标'}]);assert.equal(formPreview(s,a(),s.rules[0]).finalScore,90);
});
test('考核表类型要对应员工类别；权重合计100%，四项设定必填',()=>{
 const {s,P,A}=fixture(),kpi=[{type:'kpi',title:'x',weight:100,standard:'y',goal:'z',due:'月底',criteria:'c'}];
 assert.throws(()=>save(s,P,A('p1'),kpi),/产线员工请使用/);assert.throws(()=>save(s,P,A('e1')),/只用于产线员工/);
 assert.throws(()=>save(s,P,A('p1'),[row({weight:50})]),/100/);assert.throws(()=>save(s,P,A('p1'),[row({weight:100,goal:''})]),/目标/);
 assert(sheetProblems([row({weight:100,standard:''})],{plan:true}).some(x=>/指标定义/.test(x)));
 assert.throws(()=>mutate(s,P('h'),'setFormPlan',{id:A('p1').id,type:'kpi'}),/产线员工考核表/);
});
test('员工类别变更：还没开始评分的考核单同步，原考核表需要改用对应的表头；已评分的保持不变',()=>{
 const {s,P,A}=fixture();save(s,P,A('p1'));
 setPersonType(s,P('admin'),{personIds:['p1','p2','e1'],type:'regular'},at);assert(syncProductionForms(s));assert(!tasksOnly(A('p1')));assert(!tasksOnly(A('p2')));assert.match(setupProblem(A('p1')),/只用于产线员工/);
 setPersonType(s,P('admin'),{personIds:['p1','e1'],type:'production'},at);syncProductionForms(s);assert(tasksOnly(A('p1')));assert(tasksOnly(A('e1')));assert.equal(setupProblem(A('p1')),null);assert.equal(syncProductionForms(s),false);
 confirm(s,P,A('p1'));score(s,P,A('p1'),[{score:9,result:'达标'},{score:9,result:'达标'}]);
 setPersonType(s,P('admin'),{personIds:['p1'],type:'regular'},at);assert.equal(syncProductionForms(s),false);assert(tasksOnly(A('p1')));
});
test('11月及以前、季度考核不受影响',()=>{
 const {A}=fixture('2026-11');assert(!tasksOnly(A('p1')));
 const {s,A:B}=fixture();B('p1').kind='quarter';assert(!tasksOnly(B('p1')));syncProductionForms(s);assert.equal(B('p1').tasksOnly,undefined);
});
test('直接填写任务分也可以：确认后按HRBP填写的分数计算',()=>{
 const {s,P,A}=fixture(),a=()=>A('p2');a().directScore={by:'h',at};confirm(s,P,a());
 a().hrbpOkrEvaluation={score:96,actorId:'h',at};const x=formPreview(s,a(),s.rules[0]);assert.equal(x.work,96);assert.equal(x.grade,'良好');
});
