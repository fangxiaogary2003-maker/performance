import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,demoState,mutate,view} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource,monthlyFormValues} from '../lib/monthly-form.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {assessmentSheet} from '../lib/assessment-sheet.mjs';
import {resultMailContent} from '../lib/result-publishing.mjs';
import {normalizeAdjust,applyAdjust} from '../lib/score-adjust.mjs';
import {cycleProgress,cycleReportSheets} from '../lib/cycle-progress.mjs';
const vals=(items,n)=>Object.fromEntries(items.map(i=>[i.key,n])),plus=(points,reason='重大贡献')=>({kind:'plus',points,reason}),minus=(points,reason='迟报数据')=>({kind:'minus',points,reason});
function fixture(month='2026-12',okr=80,quality=8){
 const s=emptyState();s.people=demoState().people;const [e,m,h]=s.people;enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);mutate(s,h,'openCycle',{month});const c=s.cycles[0],id=s.assessments.find(a=>a.employeeId===e.id).id;
 mutate(s,h,'saveFormRule',{name:'规则',approvalReference:'原表',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});mutate(s,h,'bindRule',{cycleId:c.id,ruleId:s.rules.at(-1).id});
 const f={s,e,m,h,c,id,get a(){return s.assessments.find(x=>x.id===id);},get p(){return formPreview(s,this.a,s.rules.at(-1));},adjust:(items,u=h,expected=f.a.scoreAdjust?.at??null)=>mutate(s,u,'saveScoreAdjust',{id,expected,items})};
 mutate(s,e,'submitMonthlyForm',{id,kind:'employee',source:monthlyFormSource(s,f.a,'employee'),form:{tasks:[],qualitySelfValues:vals(FORM_TEMPLATE.quality,8),cases:vals(FORM_TEMPLATE.quality,'事例')}});
 for(const [u,kind] of [[m,'manager'],[h,'hrbp']])mutate(s,u,'submitMonthlyForm',{id,kind,source:monthlyFormSource(s,f.a,kind),form:{...monthlyFormValues(s,f.a,kind),values:vals(FORM_TEMPLATE.quality,quality),comment:'依据'}});
 mutate(s,h,'saveHrbpOkr',{id,source:hrbpOkrSource(s,f.a),score:okr,comment:''});
 const a=f.a,ids=s.people.filter(p=>![e.id,m.id,h.id].includes(p.id)).slice(0,2).map(p=>p.id);a.collaborationReviewerIds=ids;a.collaborationAssignmentVersion=(a.collaborationAssignmentVersion||0)+1;
 a.monthlyCollaborationEvaluations=Object.fromEntries(ids.map(i=>[i,{actorId:i,values:vals(FORM_TEMPLATE.collaboration,okr/10),comment:'协作',submissionId:a.monthlySubmission.id,assignmentVersion:a.collaborationAssignmentVersion,at:'2027-01-02T00:00:00Z'}]));
 return f;
}
test('加减分在总分基础上直接加减，影响等级，不改变各模块得分；清空后恢复',()=>{
 const f=fixture(),before=f.p;assert.equal(before.finalScore,80,before.blockers.join());assert.equal(before.grade,'合格');assert.deepEqual(before.adjust,{plus:0,minus:0});
 f.adjust([plus(6),plus(1.5),minus(2)]);let p=f.p;assert.equal(p.finalScore,85.5);assert.equal(p.grade,'良好');assert.equal(p.referenceTotal,80);assert.equal(p.work,before.work);assert.equal(p.quality,before.quality);
 f.adjust([minus(8)]);assert.equal(f.p.finalScore,72);assert.equal(f.p.grade,'待改进');f.adjust([]);assert.equal(f.p.finalScore,80);assert.equal(f.a.scoreAdjustHistory.length,2);
});
test('总分限制在0—100；加分不能抵消双门槛；红线仍归零',()=>{
 let f=fixture('2026-12',98,9.8);f.adjust([plus(10)]);assert.equal(f.p.finalScore,100);
 f=fixture('2026-12',2,0.2);f.adjust([minus(10)]);assert.equal(f.p.finalScore,0);
 f=fixture('2026-12',95,7.2);f.adjust([plus(10)]);assert(f.p.finalScore>90);assert.equal(f.p.grade,'待改进');
 f=fixture();f.adjust([plus(10)]);mutate(f.s,f.s.people.find(p=>p.roles.includes('admin')),'redline',{id:f.id,reason:'违规'});assert.equal(f.p.finalScore,0);
 assert.equal(applyAdjust(null,{plus:5,minus:0}),null);
});
test('仅负责的HRBP能填；分数、原因、合计和过期页面逐项校验',()=>{
 const f=fixture();for(const u of [f.e,f.m])assert.throws(()=>f.adjust([plus(1)],u),/仅负责该员工的HRBP/);
 assert.throws(()=>normalizeAdjust([plus(0)]),/大于0/);assert.throws(()=>normalizeAdjust([plus('5')]),/大于0/);assert.throws(()=>normalizeAdjust([plus(10.1)]),/不超过10/);assert.throws(()=>normalizeAdjust([plus(1.234)]),/两位小数/);assert.throws(()=>normalizeAdjust([plus(1,' ')]),/填写原因/);assert.throws(()=>normalizeAdjust([{kind:'x',points:1,reason:'a'}]),/选择/);
 assert.throws(()=>normalizeAdjust([plus(6),plus(5)]),/加分合计不能超过10分，目前是11/);assert.throws(()=>normalizeAdjust([minus(6),minus(4.01)]),/减分合计/);assert.equal(normalizeAdjust([plus(10),minus(10)]).length,2);
 f.adjust([plus(3)]);assert.throws(()=>f.adjust([plus(5)],f.h,null),/刚被更新/);
 const old=fixture('2026-11');assert.throws(()=>old.adjust([plus(1)]),/2026年12月/);assert.equal(old.p.adjust,undefined);
});
test('发布前员工看不到，发布后可见；考核表、邮件和汇总写明加减分',()=>{
 const f=fixture();f.adjust([plus(5,'挽回大客户'),minus(2,'漏报周报')]);
 let own=view(f.s,f.e,false).assessments.find(a=>a.id===f.id);assert(!/挽回大客户|漏报周报/.test(JSON.stringify(view(f.s,f.e,false))));assert.equal(own.scoreAdjustAccess.canEdit,false);
 assert.equal(view(f.s,f.m,false).assessments.find(a=>a.id===f.id).scoreAdjust.items.length,2);assert.equal(view(f.s,f.h,false).assessments.find(a=>a.id===f.id).scoreAdjustAccess.canEdit,true);
 mutate(f.s,f.h,'publish',{id:f.id});assert.equal(f.a.finalScore,83);assert.throws(()=>f.adjust([plus(1)]),/已发布/);
 own=view(f.s,f.e,false).assessments.find(a=>a.id===f.id);assert.equal(own.scoreAdjust.items[0].reason,'挽回大客户');
 const out=assessmentSheet(f.s,f.e,f.id),last=out.sheets.at(-1);assert.equal(last[0],'加分项与减分项');assert.deepEqual(last[1].slice(1),[['加分','+5','挽回大客户'],['减分','-2','漏报周报']]);
 assert.equal(out.sheets[0][1].find(r=>r[0]==='总分计算')[1],'（工作事项 × 70% + 核心素质 × 30%）× 10 + 加分 - 减分 = （8 × 70% + 8 × 30%）× 10 + 5 - 2 = 83 分');
 assert(resultMailContent(f.s,f.a,{publisher:'x'}).text.includes('加分项：+5（挽回大客户）'));
 const table=cycleReportSheets(cycleProgress(f.s,f.c.id))[0][1],row=table.find(r=>r[1]===f.e.name);assert.equal(row[table[0].indexOf('加分')],3);assert.equal(table[0].length,16);assert.equal(row.length,16);
});
