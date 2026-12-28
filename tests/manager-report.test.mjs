import {test} from 'node:test';
import {buildReport} from '../lib/performance-report.mjs';
import assert from 'node:assert/strict';
import {emptyState,view,mutate} from '../lib/performance.mjs';
import {applyHrbpRules} from '../lib/hrbp-routing.mjs';
import {managedPeople} from '../lib/data-access.mjs';
import {gradeGuide} from '../lib/grade-guide.mjs';
import {evaluateGrade,evaluateProbationGrade,evaluateProductionGrade,gradingRuleFields} from '../lib/grade-policy.mjs';

// 研发中心(rd) > 前端组(fe) > 组件小组(cmp); 财务部(fin); 人力资源部(hr); 总经办(ceo).
function fixture(){
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const D={rd:[['rd'],'研发中心'],fe:[['fe','rd'],'研发中心 > 前端组'],cmp:[['cmp','fe','rd'],'研发中心 > 前端组 > 组件小组'],fin:[['fin'],'财务部'],hr:[['hr'],'人力资源部'],ceo:[['ceo'],'总经办']};
 const P=(id,name,d,roles,managerId=null)=>({id,name,dept:D[d][1].split(' > ').at(-1),departmentId:D[d][0][0],departmentPathIds:D[d][0],departmentPath:D[d][1],roles,active:true,managerId,feishuManagerId:managerId,hrbpId:null,hrdId:null,feishuOpenId:'ou_'+id});
 s.people=[P('admin','管理员','hr',['admin']),P('ceo','总经理','ceo',['viewer']),P('hrbpA','HRBP甲','hr',['hrbp'],'ceo'),P('hrbpB','HRBP乙','hr',['hrbp'],'ceo'),
  P('mgrR','研发负责人','rd',['manager'],'ceo'),P('feLead','前端组长','fe',['manager'],'mgrR'),P('e1','员工一','cmp',[],'feLead'),P('e2','员工二','fe',[],'feLead'),P('f1','财务一','fin',[],'ceo')];
 s.hrbpRules=[{departmentId:'rd',departmentName:'研发中心',hrbpId:'hrbpA'},{departmentId:'fin',departmentName:'财务部',hrbpId:'hrbpB'},{departmentId:'hr',departmentName:'人力资源部',hrbpId:'hrbpA'},{departmentId:'ceo',departmentName:'总经办',hrbpId:'hrbpB'}];
 s.people.find(p=>p.id==='hrbpA').hrbpId='hrbpB';s.people.find(p=>p.id==='hrbpA').hrbpAssignmentSource='manual';
 applyHrbpRules(s);
 const person=id=>s.people.find(p=>p.id===id);
 s.cycles=[{id:'c10',month:'2026-10',due:'2026-11-07'},{id:'c11',month:'2026-11',due:'2026-12-07'}];
 for(const c of s.cycles)mutate(s,person('admin'),'enrollCycle',{cycleId:c.id});
 const form=(id,c='c11')=>s.assessments.find(a=>a.cycleId===c&&a.employeeId===id);
 return {s,person,form};
}
const names=(s,u)=>[...new Set((view(s,u,false).reports?.cycles||[]).flatMap(c=>c.records.map(r=>r.name)))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
const publish=(s,c='c10')=>{for(const a of s.assessments.filter(a=>a.cycleId===c)){a.status='published';a.finalScore=80;a.grade='合格';a.calculationSnapshot={hrbpOkr:80,quality:75,collaboration:8,finalScore:80,grade:'合格'};}};

test('绩效报告向直属上级开放：直接下属和下属的下属，不含本人、上级、平级和其他部门',()=>{
 const {s,person}=fixture();publish(s);
 assert.deepEqual([...managedPeople(s,person('mgrR'))].sort(),['e1','e2','feLead']);assert.deepEqual([...managedPeople(s,person('feLead'))].sort(),['e1','e2']);assert.equal(managedPeople(s,person('e1')).size,0);
 assert.deepEqual(names(s,person('mgrR')).sort(),['前端组长','员工一','员工二'].sort());assert.deepEqual(names(s,person('feLead')).sort(),['员工一','员工二'].sort());assert.equal(view(s,person('e1'),false).reports,null);
 const v=view(s,person('feLead'),false);assert(v.workspace.pages.includes('report'));assert.equal(v.reports.scope,'team');assert(!view(s,person('e1'),false).workspace.pages.includes('report'));
 const c11=buildReport(v.reports,{from:'2026-11',to:'2026-11'});assert.equal(c11.published,0);assert(c11.records.every(r=>r.scores===null&&r.grade===''),'未发布的不显示分数');
 person('e2').managerId='mgrR';for(const a of s.assessments.filter(a=>a.employeeId==='e2'&&a.cycleId==='c11'))a.managerId='mgrR';
 const rec=view(s,person('feLead'),false).reports.cycles;assert(rec.find(c=>c.month==='2026-10').records.some(r=>r.name==='员工二'),'任上级期间的结果保留');assert(!rec.find(c=>c.month==='2026-11').records.some(r=>r.name==='员工二'));
});
test('部门负责人看本部门及下级部门；上级在同一部门时不出现；汇报关系成环不报错',()=>{
 const {s,person}=fixture();publish(s);s.departmentSettings=[{departmentId:'fe',headId:'e2'}];assert.deepEqual([...managedPeople(s,person('e2'))],['e1']);assert.deepEqual(names(s,person('e2')),['员工一']);
 person('ceo').managerId='e1';assert.doesNotThrow(()=>managedPeople(s,person('mgrR')));assert(!managedPeople(s,person('e1')).has('e1'));
});
test('历史导入的绩效：上级能看管辖人员的，看不到HRBP备注',()=>{
 const {s,person}=fixture();s.historyScores=[{id:'x1',employeeId:'e1',name:'员工一',month:'2026-05',scores:{total:88},grade:'良好',note:'内部备注'},{id:'x2',employeeId:'f1',name:'财务一',month:'2026-05',scores:{total:70},grade:'待改进'}];
 const r=view(s,person('feLead'),false).reports.cycles.find(c=>c.month==='2026-05').records;assert.deepEqual(r.map(x=>x.name),['员工一']);assert.equal(r[0].scores.total,88);assert(!JSON.stringify(r).includes('内部备注'));
});
const at=(g,v)=>g.bands.find(b=>{const n=b.range.match(/[\d.]+/g).map(Number);return /以下/.test(b.range)?v<n[0]:n.length>1?v>=n[0]&&v<=n[1]:v>=n[0];}).label;
test('绩效归档规则按员工类型显示，档位与系统实际定级一致',()=>{
 const rule=gradingRuleFields(),regular=gradeGuide({},null,rule),probation=gradeGuide({employmentType:'probation'},null,rule),production=gradeGuide({staffCategory:'production',employmentType:'probation'},null,rule);
 assert.deepEqual([regular.typeLabel,probation.typeLabel,production.typeLabel],['正式员工','试用期员工','产线员工']);assert.deepEqual(regular.bands.map(b=>b.range),['90分及以上','85—89.99分','75—84.99分','70—74.99分','70分以下']);assert(regular.notes.some(n=>/7\.5分/.test(n)));assert(!production.notes.some(n=>/7\.5分/.test(n)));
 for(const v of [100,98,97.99,95,94.99,90,89.99,85,80,79.99,75,74.99,70,69.99,0]){assert.equal(at(regular,v),evaluateGrade({total:v,work:90,quality:90}).grade,'正式'+v);assert.equal(at(probation,v),evaluateProbationGrade({total:v}).grade,'试用'+v);assert.equal(at(production,v),evaluateProductionGrade({total:v}).grade,'产线'+v);}
 assert.equal(gradeGuide({staffCategory:'production'},{kind:'quarter',status:'active'},rule).bands[0].label,'优秀');assert.match(gradeGuide({},{kind:'quarter',status:'active'},rule).basis,/季度考核只看总分/);assert.equal(gradeGuide({},{kind:'regular',status:'active'},rule).bands[0].label,'达到转正分数线');
 const past=gradeGuide({employmentType:'regular'},{status:'published',grade:'达到转正分数线',calculationSnapshot:{employmentType:'probation'}},rule);assert.equal(past.typeLabel,'试用期员工');assert.equal(past.grade,'达到转正分数线');
});
