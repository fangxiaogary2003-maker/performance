import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,demoState,mutate,view,publishBlockers} from '../lib/performance.mjs';
import {bindMissingRules,currentRule,guideRule} from '../lib/cycle-rule.mjs';
import {performanceGuide} from '../lib/performance-guide.mjs';
import {workspaceAccess,workspaceEntry} from '../lib/workspace-access.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {scoreExplanation} from '../lib/score-explain.mjs';
const share=w=>[w.work*w.okr/100,w.work*w.collaboration/100,w.quality].map(n=>Math.round(n*1e6)/1e6);
const fields={name:'月度方案',approvalReference:'制度',weights:{...FORM_TEMPLATE.referenceWeights,managerQuality:70,hrQuality:30},qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true};
function fixture(){const s=emptyState();s.people=demoState().people;const admin=s.people.find(p=>p.id==='chen');return {s,admin,open:month=>{mutate(s,admin,'openCycle',{month});return s.cycles.find(c=>c.month===month);}};}
test('新考核周期自动沿用正在用的评分规则，不需要按月份设置方案',()=>{
 const f=fixture(),dec=f.open('2026-12');mutate(f.s,f.admin,'saveFormRule',fields);const rule=f.s.rules[0];mutate(f.s,f.admin,'bindRule',{cycleId:dec.id,ruleId:rule.id});
 mutate(f.s,f.admin,'saveFormRule',{...fields,name:'后批准、没有用过的'});const jan=f.open('2027-01');delete f.s.assessments.find(a=>a.cycleId===jan.id).formVersion;const before=JSON.stringify(f.s.assessments);
 assert(publishBlockers(f.s,f.s.assessments.find(a=>a.cycleId===jan.id)).some(x=>/没有评分规则/.test(x)));
 assert.equal(bindMissingRules(f.s),true);const used=f.s.rules.find(r=>r.id===jan.ruleId);assert.equal(used.basedOn,rule.id);assert.equal(dec.ruleId,jan.ruleId);assert.deepEqual([used.weights.managerQuality,used.weights.hrQuality],[70,30]);assert.equal(JSON.stringify(f.s.assessments),before,'不改动考核单');assert.equal(bindMissingRules(f.s),false);
 assert(!publishBlockers(f.s,f.s.assessments.find(a=>a.cycleId===jan.id)).some(x=>/没有评分规则/.test(x)));
});
test('正在用的规则停用后改用最近批准的可用规则；从来没有规则时用系统统一标准',()=>{
 const f=fixture(),dec=f.open('2026-12');mutate(f.s,f.admin,'saveFormRule',fields);mutate(f.s,f.admin,'bindRule',{cycleId:dec.id,ruleId:f.s.rules[0].id});mutate(f.s,f.admin,'saveFormRule',{...fields,name:'新的'});f.s.rules[0].retiredAt='2026-12-20';assert.equal(currentRule(f.s).name,'新的');
 const g=fixture(),c=g.open('2026-12');bindMissingRules(g.s);assert.deepEqual(share(g.s.rules.find(r=>r.id===c.ruleId).weights),[50,20,30]);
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
test('12月起月度考核占比为工作任务50%、跨部门20%、综合素质30%；原规则保留，11月和已有发布结果的月份不变',()=>{
 const f=fixture(),nov=f.open('2026-11'),dec=f.open('2026-12');mutate(f.s,f.admin,'saveFormRule',{...fields,weights:FORM_TEMPLATE.referenceWeights});const rule=f.s.rules[0];for(const c of [nov,dec])mutate(f.s,f.admin,'bindRule',{cycleId:c.id,ruleId:rule.id});
 f.s.assessments.find(a=>a.cycleId===dec.id).status='published';assert.equal(bindMissingRules(f.s),false);assert.equal(f.s.cycles.find(c=>c.id===dec.id).ruleId,rule.id);
 f.s.assessments.find(a=>a.cycleId===dec.id).status='active';assert.equal(bindMissingRules(f.s),true);const at=m=>f.s.rules.find(r=>r.id===f.s.cycles.find(c=>c.month===m).ruleId);
 assert.deepEqual(share(at('2026-12').weights),[50,20,30]);assert.deepEqual(share(at('2026-11').weights),[49,21,30]);assert.deepEqual(rule.weights,FORM_TEMPLATE.referenceWeights);assert.equal(at('2026-12').version,2);
 assert.equal(bindMissingRules(f.s),false,'重复执行不再变化');f.open('2027-01');bindMissingRules(f.s);assert.equal(at('2027-01').id,at('2026-12').id);assert.equal(f.s.rules.length,2);
 f.open('2026-10');bindMissingRules(f.s);assert.equal(at('2026-10').id,rule.id,'补发起以前月份仍用原占比');
 const d=Object.fromEntries(performanceGuide({rule:at('2026-12')}).dimensions.map(x=>[x.key,x]));assert.deepEqual([d.okr.monthly,d.collaboration.monthly,d.quality.monthly,d.okr.noCross],['50%','20%','30%','70%']);assert.equal(d.okr.quarter,'60%','季度考核不变');
});
test('说明页显示现行占比，不随所选月份变化',()=>{
 const f=fixture(),nov=f.open('2026-11');assert.deepEqual(share(guideRule([],[]).weights),[50,20,30]);mutate(f.s,f.admin,'saveFormRule',fields);mutate(f.s,f.admin,'bindRule',{cycleId:nov.id,ruleId:f.s.rules[0].id});
 const r=guideRule(f.s.cycles,f.s.rules);assert.deepEqual(share(r.weights),[50,20,30]);assert.equal(r.weights.managerQuality,70);
});
test('按新占比计算总分，考核表写出直观的算式',()=>{
 const f=fixture(),c=f.open('2026-12');f.s.assessments.forEach(a=>{a.assessmentScope='hrbp_okr';});bindMissingRules(f.s);const a=f.s.assessments[0],rule=f.s.rules.find(r=>r.id===c.ruleId)||f.s.rules.at(-1),all=(items,v)=>Object.fromEntries(items.map(i=>[i.key,v]));
 a.hrbpOkrEvaluation={score:90,at:'2026-12-01',actorId:'chen'};a.qualityEvaluations={manager:{values:all(FORM_TEMPLATE.quality,8)},hrbp:{values:all(FORM_TEMPLATE.quality,8)}};
 a.monthlySubmission={id:'x',status:'submitted'};a.collaborationReviewerIds=['zhou','xu'];a.collaborationAssignmentVersion=1;a.monthlyCollaborationEvaluations=Object.fromEntries(['zhou','xu'].map(id=>[id,{values:all(FORM_TEMPLATE.collaboration,7),actorId:id,assignmentVersion:1,submissionId:'x'}]));
 const p=formPreview(f.s,a,rule);assert.equal(p.okr,9);assert.equal(p.collaboration,7);assert.equal(p.finalScore,90*.5+70*.2+80*.3);
 const x=scoreExplanation({p,rule,finalScore:p.finalScore,grade:p.grade});assert.match(x.total,/工作任务 × 50% \+ 跨部门 × 20% \+ 核心素质 × 30%/);assert.match(x.total,/9 × 50% \+ 7 × 20% \+ 8 × 30%.* = 83 分/);assert(!/71\.43|28\.57/.test(JSON.stringify(x)));
});
