import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessmentMonthNow} from '../lib/assessment-period.mjs';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {assessmentSheet} from '../lib/assessment-sheet.mjs';
// 试用期员工的考核表必须用试用期分档标准；发布时没有记录员工类型的旧结果由管理员核对后更新等级。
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

const cell=(out,name,key)=>out.sheets.find(([n])=>n===name)[1].find(r=>r[0]===key);
const bands=f=>cell(assessmentSheet(f.s,f.admin,f.a.id),'计算依据','分档标准')[2],overview=(f,k)=>cell(assessmentSheet(f.s,f.admin,f.a.id),'考核表概览',k)[1];
// 模拟试用期定级上线前发布的结果：快照里没有员工类型，之后人员被设为试用期。
function legacy(month=assessmentMonthNow()){const f=fixture(100,63,month);mutate(f.s,f.admin,'publish',{id:f.a.id});for(const k of ['employmentType','staffCategory','baseGrade','baseGradeReason','baseGateStatus'])delete f.a.calculationSnapshot[k];f.employee.employmentType='probation';return f;}
const items=f=>view(f.s,f.admin,false).publishing.typeMismatches.map(({id,toType,toGrade})=>({id,toType,toGrade}));

test('旧的已发布结果：更新前写明当时按正式员工定级，更新后等级与分档都按试用期',()=>{
 const f=legacy();assert.equal(f.a.grade,'不合格');assert.match(bands(f),/^本月结果发布时按正式员工标准定级：职员按总分/);
 const list=view(f.s,f.admin,false).publishing.typeMismatches;assert.equal(list.length,1);assert.equal(list[0].fromGrade,'不合格');assert.equal(list[0].toGrade,'达到转正分数线');assert.equal(list[0].toType,'试用期员工');
 mutate(f.s,f.admin,'syncTypeGrades',{items:items(f)});
 assert.equal(f.a.grade,'达到转正分数线');assert.equal(f.a.finalScore,88.9);assert.equal(overview(f,'等级'),'达到转正分数线');assert.match(bands(f),/^试用期员工只看总分/);assert.match(overview(f,'说明'),/不合格 → 达到转正分数线/);
 assert.equal(view(f.s,f.admin,false).publishing.typeMismatches.length,0);assert.equal(f.s.audit.at(-1).target,f.a.id);
});

test('更新等级：仅管理员；名单与页面不一致时拒绝；更早月份和已归档的结果不变',()=>{
 const f=legacy(),x=items(f);
 assert.equal(view(f.s,f.hb,false).publishing.typeMismatches.length,0);assert.throws(()=>mutate(f.s,f.hb,'syncTypeGrades',{items:x}),/管理员/);
 assert.throws(()=>mutate(f.s,f.admin,'syncTypeGrades',{items:[]}),/没有需要更新/);
 f.employee.staffCategory='production';assert.throws(()=>mutate(f.s,f.admin,'syncTypeGrades',{items:x}),/名单已有变化/);assert.equal(f.a.grade,'不合格');
 delete f.employee.staffCategory;f.a.status='archived';assert.throws(()=>mutate(f.s,f.admin,'syncTypeGrades',{items:x}),/名单已有变化/);
 const old=legacy('2026-06');assert.equal(items(old).length,0);assert.match(bands(old),/^本月结果发布时按正式员工标准定级/);
});
