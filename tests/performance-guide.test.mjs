import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,demoState,mutate,view,publishBlockers} from '../lib/performance.mjs';
import {bindMissingRules,currentRule} from '../lib/cycle-rule.mjs';
import {performanceGuide} from '../lib/performance-guide.mjs';
import {workspaceAccess,workspaceEntry} from '../lib/workspace-access.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
const fields={name:'月度方案',approvalReference:'制度',weights:{...FORM_TEMPLATE.referenceWeights,managerQuality:70,hrQuality:30},qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true};
function fixture(){const s=emptyState();s.people=demoState().people;const admin=s.people.find(p=>p.id==='chen');return {s,admin,open:month=>{mutate(s,admin,'openCycle',{month});return s.cycles.find(c=>c.month===month);}};}
test('新考核周期自动沿用正在用的评分规则，不需要按月份设置方案',()=>{
 const f=fixture(),dec=f.open('2026-12');mutate(f.s,f.admin,'saveFormRule',fields);const rule=f.s.rules[0];mutate(f.s,f.admin,'bindRule',{cycleId:dec.id,ruleId:rule.id});
 mutate(f.s,f.admin,'saveFormRule',{...fields,name:'后批准、没有用过的'});const jan=f.open('2027-01');delete f.s.assessments.find(a=>a.cycleId===jan.id).formVersion;const before=JSON.stringify(f.s.assessments);
 assert(publishBlockers(f.s,f.s.assessments.find(a=>a.cycleId===jan.id)).some(x=>/没有评分规则/.test(x)));
 assert.equal(bindMissingRules(f.s),true);assert.equal(jan.ruleId,rule.id);assert.equal(dec.ruleId,rule.id);assert.equal(JSON.stringify(f.s.assessments),before,'不改动考核单');assert.equal(bindMissingRules(f.s),false);
 assert(!publishBlockers(f.s,f.s.assessments.find(a=>a.cycleId===jan.id)).some(x=>/没有评分规则/.test(x)));
});
test('正在用的规则停用后改用最近批准的可用规则；从来没有规则时用系统统一标准',()=>{
 const f=fixture(),dec=f.open('2026-12');mutate(f.s,f.admin,'saveFormRule',fields);mutate(f.s,f.admin,'bindRule',{cycleId:dec.id,ruleId:f.s.rules[0].id});mutate(f.s,f.admin,'saveFormRule',{...fields,name:'新的'});f.s.rules[0].retiredAt='2026-12-20';assert.equal(currentRule(f.s).name,'新的');
 const g=fixture(),c=g.open('2026-12');bindMissingRules(g.s);assert.equal(g.s.rules.length,1);assert.equal(c.ruleId,g.s.rules[0].id);assert.deepEqual(g.s.rules[0].weights,FORM_TEMPLATE.referenceWeights);
});
test('已经没有进行中考核单、或使用旧结构的月份不补规则',()=>{
 const f=fixture(),c=f.open('2026-12');for(const a of f.s.assessments)a.status='archived';assert.equal(bindMissingRules(f.s),false);for(const a of f.s.assessments){a.status='active';a.collaborationMode='legacy';}assert.equal(bindMissingRules(f.s),false);assert.equal(c.ruleId,null);assert.equal(f.s.rules.length,0);
});
test('绩效管理说明按正在用的规则写出占比、等级和加减分',()=>{
 const g=performanceGuide({rule:{weights:fields.weights}}),d=Object.fromEntries(g.dimensions.map(x=>[x.key,x]));
 assert.deepEqual([d.okr.monthly,d.quality.monthly,d.collaboration.monthly],['49%','30%','21%']);assert.deepEqual([d.okr.noCross,d.quality.noCross,d.collaboration.noCross],['70%','30%','—']);assert.deepEqual(g.dimensions.map(x=>x.quarter),['60%','10%','10%','10%','10%']);assert.match(d.quality.by,/70%.*30%/);
 assert.deepEqual(g.grades.map(x=>x.bands[0].range),['90分及以上','80分及以上','98分及以上','90分及以上']);assert(g.scoring.some(x=>/9分及以上/.test(x)));assert(g.adjust.some(r=>r.id==='red-line'));assert.equal(g.flow.length,6);
});
test('说明页对管理员、HRBP、直属上级开放，旧的方案管理链接转到说明页',()=>{
 const f=fixture();f.open('2026-12');for(const id of ['chen','zhou'])assert(workspaceAccess(f.s,f.s.people.find(p=>p.id===id)).pages.includes('guide'),id);
 const pages=workspaceAccess(f.s,f.admin).pages;assert(!pages.includes('schemes'));assert.equal(workspaceEntry(workspaceAccess(f.s,f.admin),'schemes'),'guide');assert(view(f.s,f.admin,false).workspace.pages.includes('publish'));
});
