import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessmentMonthNow} from '../lib/assessment-period.mjs';

import {emptyState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {assessmentSheet,canExportAssessmentSheet} from '../lib/assessment-sheet.mjs';
import {sheetsWorkbookBytes} from '../lib/exports.mjs';
import {singleSheetWorkbookBytes,singleSheetLayout} from '../lib/single-sheet-xlsx.mjs';
// 产线员工：员工类别、产线定级标准、绩效报告分开统计。
const values=(items,value)=>Object.fromEntries(items.map(i=>[i.key,value]));
function fixture(work=100,quality=63,month='2026-11'){
 const s=emptyState();s.people=[{id:'employee',name:'试用期测试员工',dept:'测试部门',managerId:'manager',hrbpId:'hb',hrdId:'hrd',roles:[],active:true},{id:'manager',name:'测试上级',roles:['manager'],active:true},{id:'admin',name:'测试管理员',roles:['admin','hrbp'],active:true},{id:'hrd',name:'测试HRD',roles:['hrd'],active:true},{id:'hb',name:'负责HRBP',roles:['hrbp'],active:true},{id:'hb2',name:'其他HRBP',roles:['hrbp'],active:true}];
 const [employee,manager,admin,hrd]=s.people;
 mutate(s,admin,'openCycle',{month});const c=s.cycles[0],a=s.assessments[0];a.collaborationMode='task';
 mutate(s,admin,'saveFormRule',{name:'本地测试规则',approvalReference:'本地测试',weights:{...FORM_TEMPLATE.referenceWeights},collaborationScorer:'reviewers',qualityScorer:'manager_hrbp',crossAggregation:'equal',noCross:'okr_only',bonusEnabled:true,gateEnabled:false,gateOutcome:'needs_improvement',gradeOrder:'total_first',confirmed:true});
 const rule=s.rules[0];mutate(s,admin,'bindRule',{cycleId:c.id,ruleId:rule.id});mutate(s,admin,'confirmCalendar',{cycleId:c.id});
 mutate(s,employee,'createTask',{assessmentId:a.id,title:'任务',objective:'O1',description:'说明',standard:'标准',due:month+'-25',weight:100,cross:false});const task=s.tasks[0];
 mutate(s,manager,'approveGoals',{id:a.id});mutate(s,employee,'confirmGoals',{id:a.id});mutate(s,employee,'submit',{id:task.id,result:'成果',selfTimeliness:8,selfQuality:8});mutate(s,manager,'review',{id:task.id,decision:'accepted',comment:'验收'});mutate(s,manager,'scoreTask',{id:task.id,timeliness:work/10,quality:work/10,comment:'评分'});
 mutate(s,employee,'saveQualityCases',{id:a.id,cases:values(FORM_TEMPLATE.quality,'事例')});mutate(s,manager,'scoreQuality',{id:a.id,kind:'manager',values:values(FORM_TEMPLATE.quality,quality/10),comment:'评价'});mutate(s,s.people[4],'scoreQuality',{id:a.id,kind:'hrbp',values:values(FORM_TEMPLATE.quality,quality/10),comment:'评价'});
 return {s,a,c,rule,employee,manager,admin,hb:s.people[4],hb2:s.people[5]};
}

const row=(sheets,name,key)=>sheets.find(([n])=>n===name)[1].find(r=>r[0]===key)?.[1];

import {evaluateProductionGrade,PRODUCTION_BANDS} from '../lib/grade-policy.mjs';
import {performanceReports,reportFor,buildReport} from '../lib/performance-report.mjs';

test('产线分档：≥98 优秀，95 良好，90 合格，<90 不合格；红线为不合格',()=>{
 const g=t=>evaluateProductionGrade({total:t}).grade;
 assert.deepEqual([100,98,97.99,95,94.99,90,89.99,0].map(g),['优秀','优秀','良好','良好','合格','合格','不合格','不合格']);
 assert.equal(evaluateProductionGrade({total:99,redline:true}).grade,'不合格');
 assert.equal(evaluateProductionGrade({total:null}).grade,null);
 assert.deepEqual(PRODUCTION_BANDS.map(b=>b.minimum),[98,95,90,0]);
});

test('产线员工只看总分、不执行双门槛；试用期产线员工也按产线标准',()=>{
 const f=fixture(100,70);
 assert.equal(formPreview(f.s,f.a,f.rule).grade,'待改进','职员：核心素质70分触发双门槛');
 mutate(f.s,f.hb,'setStaffCategory',{personIds:['employee'],category:'production'});
 let p=formPreview(f.s,f.a,f.rule);assert.equal(p.finalScore,91);assert.equal(p.grade,'合格');assert.equal(p.staffCategory,'production');assert.match(p.gradeReason,/产线员工/);
 mutate(f.s,f.hb,'setEmploymentType',{personIds:['employee'],type:'probation'});
 p=formPreview(f.s,f.a,f.rule);assert.equal(p.grade,'合格','产线标准优先于试用期标准');
 const g=fixture(100,90);mutate(g.s,g.admin,'setStaffCategory',{personIds:['employee'],category:'production'});assert.equal(formPreview(g.s,g.a,g.rule).grade,'良好');
 const h=fixture(100,63);mutate(h.s,h.admin,'setStaffCategory',{personIds:['employee'],category:'production'});assert.equal(formPreview(h.s,h.a,h.rule).grade,'不合格');
});

test('员工类别只能由管理员或该员工的HRBP设置，改回职员后恢复职员标准',()=>{
 const f=fixture(100,70);
 assert.throws(()=>mutate(f.s,f.hb2,'setStaffCategory',{personIds:['employee'],category:'production'}),/HRBP/);
 assert.throws(()=>mutate(f.s,f.manager,'setStaffCategory',{personIds:['employee'],category:'production'}));
 assert.throws(()=>mutate(f.s,f.admin,'setStaffCategory',{personIds:['employee'],category:'x'}),/类别/);
 mutate(f.s,f.hb,'setStaffCategory',{personIds:['employee'],category:'production'});assert.equal(f.s.people[0].staffCategory,'production');
 mutate(f.s,f.hb,'setStaffCategory',{personIds:['employee'],category:'staff'});assert.equal(formPreview(f.s,f.a,f.rule).grade,'待改进');
});

test('绩效报告：产线员工归入产线报告，不进入职员报告和高绩效名单；正在考核月份内改回职员则随之重新归类',()=>{
 const f=fixture(100,100,assessmentMonthNow());mutate(f.s,f.admin,'setStaffCategory',{personIds:['employee'],category:'production'});mutate(f.s,f.admin,'publish',{id:f.a.id});
 assert.equal(f.a.calculationSnapshot.staffCategory,'production');assert.equal(f.a.grade,'优秀');
 const rep=performanceReports(f.s,f.admin),rec=rep.cycles[0].records[0];assert.equal(rec.category,'production');
 assert.equal(buildReport(reportFor(rep,'staff')).top.length,0);assert.equal(buildReport(reportFor(rep,'staff')).records.length,0);
 assert.deepEqual(buildReport(reportFor(rep,'production')).top.map(x=>x.name),['试用期测试员工']);
 // 发布后（正在考核的月份、未归档）改回职员：按职员重新定级并归入职员报告。
 mutate(f.s,f.admin,'setStaffCategory',{personIds:['employee'],category:'staff'});assert.equal(performanceReports(f.s,f.admin).cycles[0].records[0].category,'staff');assert.equal(f.a.calculationSnapshot.staffCategory,'staff');
 assert.equal(buildReport(reportFor(rep,'production'),{attentionBelow:101}).attention.length,1);
});

test('人员与组织关系：编辑人员时可设员工类别，CSV 导入名单不会清掉员工类型和类别',()=>{
 const f=fixture(100,70),p=f.s.people[0];
 mutate(f.s,f.admin,'savePerson',{personId:'employee',name:p.name,dept:p.dept,managerId:'manager',hrbpId:'hb',hrdId:'hrd',roles:[],active:true,staffCategory:'production'});
 assert.equal(p.staffCategory,'production');assert.equal(formPreview(f.s,f.a,f.rule).grade,'合格');
 assert.throws(()=>mutate(f.s,f.admin,'savePerson',{personId:'employee',name:p.name,dept:p.dept,roles:[],active:true,staffCategory:'x'}),/类别/);
 mutate(f.s,f.admin,'savePerson',{personId:'employee',name:p.name,dept:p.dept,managerId:'manager',hrbpId:'hb',hrdId:'hrd',roles:[],active:true});assert.equal(p.staffCategory,'production','omitted category keeps the current one');
 mutate(f.s,f.admin,'setEmploymentType',{personIds:['employee'],type:'probation'});
 const people=f.s.people.map(x=>({id:x.id,name:x.name,dept:x.dept||'测试部门',managerId:x.managerId,hrbpId:x.hrbpId,hrdId:x.hrdId,roles:x.roles,active:x.active}));
 mutate(f.s,f.admin,'importPeople',{people});const after=f.s.people.find(x=>x.id==='employee');
 assert.equal(after.staffCategory,'production');assert.equal(after.employmentType,'probation');
});

test('编辑人员时只选一个员工类型：正式员工 / 试用期员工 / 产线员工',()=>{
 const f=fixture(100,70),p=f.s.people[0],save=type=>mutate(f.s,f.admin,'savePerson',{personId:'employee',name:p.name,dept:p.dept,managerId:'manager',hrbpId:'hb',hrdId:'hrd',roles:[],active:true,personType:type});
 save('probation');assert.equal(p.employmentType,'probation');assert.equal(p.staffCategory||'staff','staff');assert.equal(formPreview(f.s,f.a,f.rule).grade,'达到转正分数线');
 save('production');assert.equal(p.staffCategory,'production');assert.equal(p.employmentType,'regular');assert.equal(formPreview(f.s,f.a,f.rule).grade,'合格');
 save('regular');assert.equal(p.staffCategory,'staff');assert.equal(p.employmentType,'regular');assert.equal(formPreview(f.s,f.a,f.rule).grade,'待改进');
 assert.throws(()=>save('x'),/员工类型/);
 assert.match(assessmentSheet(f.s,f.admin,f.a.id).note,/ · 正式员工 · /);save('production');assert.match(assessmentSheet(f.s,f.admin,f.a.id).note,/ · 产线员工 · /);
});

test('保存人员配置：打开弹窗后无人改动才保存；改成试用期后，未发布的本月考核表立即按试用期显示',async()=>{
 const {personFingerprint}=await import('../lib/person-fingerprint.mjs');const {retryable}=await import('../lib/page-revision.mjs');
 const f=fixture(100,70),p=f.s.people[0],body=(type,expected)=>({personId:'employee',name:p.name,dept:p.dept,managerId:'manager',hrbpId:'hb',hrdId:'hrd',roles:[],active:true,personType:type,expected});
 const opened=personFingerprint(p);
 mutate(f.s,f.admin,'savePerson',body('probation',opened));assert.equal(p.employmentType,'probation');
 assert.equal(row(assessmentSheet(f.s,f.admin,f.a.id).sheets,'考核表概览','员工类型'),'试用期员工');
 assert.throws(()=>mutate(f.s,f.admin,'savePerson',body('regular',opened)),/刚被其他人修改/);assert.equal(p.employmentType,'probation');
 mutate(f.s,f.admin,'savePerson',body('regular',personFingerprint(p)));assert.equal(p.employmentType,'regular');
 assert.equal(retryable('/performance/api/savePerson'),true);
});

test('试用期员工：评分未齐、尚未定级时，考核表分档标准也按试用期显示',async()=>{
 const {scoreExplanation}=await import('../lib/score-explain.mjs');
 const band=p=>scoreExplanation({p,rule:{},finalScore:null,grade:null,redline:null}).rows.find(r=>r[0]==='分档标准')[2];
 assert.match(band({employmentType:'probation',staffCategory:'staff'}),/^试用期员工只看总分：80分及以上达到转正分数线/);
 assert.match(band({employmentType:'regular',staffCategory:'staff'}),/^90分及以上优秀/);
 assert.match(band({employmentType:'probation',staffCategory:'production'}),/^产线员工只看总分/);
 const f=fixture(100,70);f.s.people[0].employmentType='probation';delete f.a.qualityEvaluations?.hrbp;
 const rows=assessmentSheet(f.s,f.admin,f.a.id).sheets.find(([n])=>n==='计算依据')[1];
 assert.match(rows.find(r=>r[0]==='分档标准')[2],/^试用期员工只看总分/);
});

test('员工类型调整后：正在考核月份已发布、未归档的结果按新类型重新定级（总分不变）；可改回；归档与更早月份不变',()=>{
 const f=fixture(100,72,assessmentMonthNow()),p=f.s.people[0];mutate(f.s,f.admin,'publish',{id:f.a.id});
 const total=f.a.finalScore,staffGrade=f.a.grade;
 // 模拟试用期功能上线前发布的结果：快照里没有员工类型和正式员工口径等级。
 for(const k of ['employmentType','staffCategory','baseGrade','baseGradeReason','baseGateStatus'])delete f.a.calculationSnapshot[k];
 const save=type=>mutate(f.s,f.admin,'savePerson',{personId:'employee',name:p.name,dept:p.dept,managerId:'manager',hrbpId:'hb',hrdId:'hrd',roles:[],active:true,personType:type});
 // 人员类型已是试用期（之前已改过），再保存一次也会补做重新定级。
 p.employmentType='probation';save('probation');
 assert.equal(f.a.finalScore,total);assert.equal(f.a.grade,'达到转正分数线');assert.equal(f.a.calculationSnapshot.employmentType,'probation');
 assert.equal(f.a.typeRegrade.fromGrade,staffGrade);assert.equal(f.a.typeRegrade.toType,'试用期员工');
 const sheet=assessmentSheet(f.s,f.admin,f.a.id).sheets;
 assert.equal(row(sheet,'考核表概览','员工类型'),'试用期员工');assert.equal(row(sheet,'考核表概览','等级'),'达到转正分数线');
 assert.match(row(sheet,'考核表概览','说明'),/因员工类型由正式员工调整为试用期员工，按新类型重新定级/);
 assert.match(sheet.find(([n])=>n==='计算依据')[1].find(r=>r[0]==='分档标准')[2],/^试用期员工只看总分/);
 save('probation');assert.equal(f.a.typeRegrades.length,1,'类型未变不重复定级');
 save('regular');assert.equal(f.a.grade,staffGrade);assert.equal(f.a.calculationSnapshot.employmentType,'regular');
 f.a.status='archived';save('production');assert.equal(f.a.grade,staffGrade,'已归档不变');
});

test('更早月份（不是正在考核的月份）已发布的结果，改员工类型后不变',()=>{
 const f=fixture(100,72,'2025-06'),p=f.s.people[0];mutate(f.s,f.admin,'publish',{id:f.a.id});const g=f.a.grade;
 mutate(f.s,f.admin,'savePerson',{personId:'employee',name:p.name,dept:p.dept,managerId:'manager',hrbpId:'hb',hrdId:'hrd',roles:[],active:true,personType:'probation'});
 assert.equal(f.a.grade,g);assert.equal(f.a.typeRegrade,undefined);
});
