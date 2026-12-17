import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessmentMonthNow} from '../lib/assessment-period.mjs';
import {evaluateProbationGrade,evaluateGrade} from '../lib/grade-policy.mjs';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {setEmploymentType,employmentType} from '../lib/employment-type.mjs';
// 试用期员工：按当月总分单独定级，不执行双门槛；正式员工仍按原系统五档 + 双门槛。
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

test('试用期分档边界：80 达到转正分数线，75—79.99 基本符合需改进，<75 试用期不合格；红线不合格；缺分不判定',()=>{
 for(const [v,g] of [[100,'达到转正分数线'],[80,'达到转正分数线'],[79.99,'基本符合需改进'],[75,'基本符合需改进'],[74.99,'试用期不合格'],[0,'试用期不合格']])assert.equal(evaluateProbationGrade({total:v}).grade,g,String(v));
 assert.equal(evaluateProbationGrade({total:null}).grade,null);assert.equal(evaluateProbationGrade({total:95,redline:true}).grade,'试用期不合格');
});

test('连续两个月“基本符合需改进”时在等级说明中提示HRBP复核，但仍按当月分数定级',()=>{
 const r=evaluateProbationGrade({total:78,previousTotal:77});assert.equal(r.grade,'基本符合需改进');assert.match(r.gradeReason,/连续两个月.*请HRBP复核/);
 assert.doesNotMatch(evaluateProbationGrade({total:78,previousTotal:82}).gradeReason,/连续两个月/);assert.doesNotMatch(evaluateProbationGrade({total:85,previousTotal:77}).gradeReason,/连续两个月/);
});

test('同一份考核：正式员工执行双门槛，设为试用期后按总分定级；发布后在正在考核的月份内改回正式员工，已发布结果按正式员工重新定级（总分不变）',()=>{
 const f=fixture(100,63,assessmentMonthNow());let p=formPreview(f.s,f.a,f.rule);
 assert.equal(p.finalScore,88.9);assert.equal(p.grade,'不合格','regular keeps the dual threshold');assert.equal(p.employmentType,'regular');
 mutate(f.s,f.hb,'setEmploymentType',{personIds:['employee'],type:'probation'});assert.equal(employmentType(f.s.people[0]),'probation');
 p=formPreview(f.s,f.a,f.rule);assert.equal(p.grade,'达到转正分数线');assert.equal(p.employmentType,'probation');assert.match(p.gradeReason,/试用期员工/);
 mutate(f.s,f.admin,'publish',{id:f.a.id});assert.equal(f.a.grade,'达到转正分数线');assert.equal(f.a.calculationSnapshot.employmentType,'probation');
 mutate(f.s,f.admin,'setEmploymentType',{personIds:['employee'],type:'regular'});assert.equal(f.a.finalScore,88.9);assert.equal(f.a.grade,'不合格');assert.equal(view(f.s,f.admin,false).assessments[0].grade,'不合格');
 assert.equal(f.a.typeRegrade.fromGrade,'达到转正分数线');assert.equal(f.a.typeRegrade.toType,'正式员工');
 f.a.status='archived';mutate(f.s,f.admin,'setEmploymentType',{personIds:['employee'],type:'probation'});assert.equal(f.a.grade,'不合格','已归档的结果不再变');
});

test('试用期 72 分模块不触发双门槛；总分低于75 评定为试用期不合格',()=>{
 const f=fixture(100,72);mutate(f.s,f.admin,'setEmploymentType',{personIds:['employee'],type:'probation'});const p=formPreview(f.s,f.a,f.rule);
 assert.equal(p.finalScore,91.6);assert.equal(p.grade,'达到转正分数线');assert.equal(evaluateGrade({total:91.6,work:100,quality:72}).grade,'待改进','regular would be capped');
 const g=fixture(70,70);mutate(g.s,g.admin,'setEmploymentType',{personIds:['employee'],type:'probation'});const q=formPreview(g.s,g.a,g.rule);assert(q.finalScore<75);assert.equal(q.grade,'试用期不合格');
});

test('员工类型权限：管理员和该员工的HRBP可设置（可批量），其他HRBP、员工本人不可；类型必须有效',()=>{
 const f=fixture();const at='2026-12-17T00:00:00Z';
 assert.throws(()=>setEmploymentType(f.s,f.hb2,{personIds:['employee'],type:'probation'},at),/仅管理员或该员工的HRBP/);
 assert.throws(()=>setEmploymentType(f.s,f.employee,{personIds:['employee'],type:'probation'},at),/仅管理员或该员工的HRBP|不能调整本人/);
 assert.throws(()=>setEmploymentType(f.s,f.admin,{personIds:['employee'],type:'intern'},at),/请选择员工类型/);
 assert.throws(()=>setEmploymentType(f.s,f.admin,{personIds:['nobody'],type:'probation'},at),/人员不存在/);
 setEmploymentType(f.s,f.admin,{personIds:['employee','manager'],type:'probation'},at);assert.deepEqual(f.s.people.slice(0,2).map(employmentType),['probation','probation']);
 assert.equal(f.s.people[0].employmentTypeChangedBy,'admin');
 const roster=view(f.s,f.hb,false).roster.find(r=>r.personId==='employee');assert.equal(roster.employmentType,'probation');assert.equal(roster.canSetEmploymentType,true);
 assert.equal(view(f.s,f.hb2,false).roster?.find(r=>r.personId==='employee'),undefined);
});
