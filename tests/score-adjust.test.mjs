import {test} from 'node:test';
import assert from 'node:assert/strict';
import {confirmSetup} from './confirm-setup.mjs';
import {emptyState,demoState,mutate,view} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource,monthlyFormValues} from '../lib/monthly-form.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {assessmentSheet} from '../lib/assessment-sheet.mjs';
import {resultMailContent} from '../lib/result-publishing.mjs';
import {BASE_ADJUST_RULES,normalizeAdjust,normalizeRules,applyAdjust,adjustRules} from '../lib/score-adjust.mjs';
import {hrbpReviewSource} from '../lib/hrbp-review.mjs';
import {workbench} from '../lib/workbench.mjs';
import {publishBlockers} from '../lib/performance.mjs';
import {cycleProgress,cycleReportSheets} from '../lib/cycle-progress.mjs';
const vals=(items,n)=>Object.fromEntries(items.map(i=>[i.key,n])),plus=(points,reason='重大贡献')=>({kind:'plus',points,reason}),minus=(points,reason='迟报数据')=>({kind:'minus',points,reason,ruleId:'late'}),zero=(reason='泄露薪资信息')=>({kind:'minus',reason,ruleId:'base-zero'}),LATE={id:'late',kind:'minus',effect:'points',max:10,name:'工作疏漏',text:'迟报、漏报'};
function fixture(month='2026-12',okr=80,quality=8){
 const s=emptyState();s.people=demoState().people;const [e,m,h]=s.people;enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);mutate(s,h,'openCycle',{month});const c=s.cycles[0],id=s.assessments.find(a=>a.employeeId===e.id).id;s.assessments.find(a=>a.id===id).extraAdjustRules={rules:[LATE],at:null};
 mutate(s,h,'saveFormRule',{name:'规则',approvalReference:'原表',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});mutate(s,h,'bindRule',{cycleId:c.id,ruleId:s.rules.at(-1).id});
 const f={s,e,m,h,c,id,get a(){return s.assessments.find(x=>x.id===id);},get p(){return formPreview(s,this.a,s.rules.at(-1));},adjust:(items,u=h,expected=f.a.scoreAdjust?.at??null)=>mutate(s,u,'saveScoreAdjust',{id,expected,items})};
 confirmSetup(s,id);mutate(s,e,'submitMonthlyForm',{id,kind:'employee',source:monthlyFormSource(s,f.a,'employee'),form:{tasks:[],qualitySelfValues:vals(FORM_TEMPLATE.quality,8),cases:vals(FORM_TEMPLATE.quality,'事例')}});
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
 const out=assessmentSheet(f.s,f.e,f.id),last=out.sheets.at(-1);assert.equal(last[0],'加分项与减分项');assert.deepEqual(last[1].slice(1),[['加分','+5','挽回大客户',''],['减分','-2','漏报周报','工作疏漏']]);
 assert.equal(out.sheets[0][1].find(r=>r[0]==='总分计算')[1],'（工作事项 × 70% + 核心素质 × 30%）× 10 + 加分 - 减分 = （8 × 70% + 8 × 30%）× 10 + 5 - 2 = 83 分');
 assert(resultMailContent(f.s,f.a,{publisher:'x'}).text.includes('加分项：+5（挽回大客户）'));
 const table=cycleReportSheets(cycleProgress(f.s,f.c.id))[0][1],row=table.find(r=>r[1]===f.e.name);assert.equal(row[table[0].indexOf('加分')],3);assert.equal(table[0].length,16);assert.equal(row.length,16);
});

const suggest=(f,u,item)=>mutate(f.s,u,'suggestScoreAdjust',{id:f.id,item}),decide=(f,items,decisions)=>mutate(f.s,f.h,'saveScoreAdjust',{id:f.id,expected:f.a.scoreAdjust?.at??null,items,decisions});
test('直属上级和部门负责人可以建议，未审核不计分并阻止发布，采纳后才计入',()=>{
 const f=fixture(),head=f.s.people.find(p=>![f.e.id,f.m.id,f.h.id].includes(p.id));
 for(const u of [f.e,f.h,head])assert.throws(()=>suggest(f,u,plus(3)),/仅该员工的直属上级或部门负责人/);
 Object.assign(f.s.people.find(p=>p.id===f.e.id),{departmentPathIds:['d2','d1'],departmentPath:'产品中心 > 设计部'});f.s.departmentSettings=[{departmentId:'d1',headId:head.id}];
 suggest(f,f.m,plus(5,'攻克难题'));suggest(f,head,minus(2,'漏交资料'));assert.throws(()=>suggest(f,f.m,plus(11)),/不超过10/);
 assert.equal(f.p.finalScore,80);assert(publishBlockers(f.s,f.a).some(x=>/2条加减分建议/.test(x)));assert.throws(()=>mutate(f.s,f.h,'publish',{id:f.id}));
 const row=cycleProgress(f.s,f.c.id).rows.find(r=>r.id===f.id);assert.deepEqual(row.pending.map(p=>[p.key,p.responsibleIds]),[['adjust_review',[f.h.id]]]);
 const own=JSON.stringify(view(f.s,f.e,false));assert(!/攻克难题|漏交资料|条加减分建议/.test(own));
 const w=workbench(view(f.s,f.h,false),f.h,f.c.id);assert.equal(w.hrbpPending.length>=1&&w.hrbpPending.some(r=>r.a.id===f.id&&r.adjust.state==='pending'),true);
 const [x,y]=f.a.adjustSuggestions;
 assert.throws(()=>decide(f,[],[{id:x.id,approve:true}]),/须计入加减分/);assert.throws(()=>decide(f,[],[{id:y.id,approve:false,note:' '}]),/填写原因/);assert.throws(()=>decide(f,[{...plus(5),suggestionId:x.id}],[]),/未采纳/);assert.throws(()=>decide(f,[{...minus(5),suggestionId:x.id}],[{id:x.id,approve:true}]),/不能把加分改成减分/);
 assert(f.a.adjustSuggestions.every(x=>x.status==='pending'));
 decide(f,[{...plus(4,'攻克难题'),suggestionId:x.id},plus(1,'HRBP补充')],[{id:x.id,approve:true},{id:y.id,approve:false,note:'资料已补交'}]);
 assert.equal(f.p.finalScore,85);assert.deepEqual(f.a.adjustSuggestions.map(x=>x.status),['approved','rejected']);assert.equal(f.a.scoreAdjust.items[0].suggestedBy,f.m.name);assert.throws(()=>decide(f,[],[{id:y.id,approve:false,note:'x'}]),/已处理/);
 suggest(f,f.m,plus(2));const z=f.a.adjustSuggestions.at(-1);assert.throws(()=>mutate(f.s,head,'withdrawScoreSuggestion',{id:f.id,suggestionId:z.id}),/只能撤回自己/);mutate(f.s,f.m,'withdrawScoreSuggestion',{id:f.id,suggestionId:z.id});
 mutate(f.s,f.h,'publish',{id:f.id});assert.equal(f.a.finalScore,85);const seen=view(f.s,f.e,false).assessments.find(a=>a.id===f.id);assert.deepEqual(Object.keys(seen.scoreAdjust.items[0]),['kind','points','reason']);assert.equal(seen.adjustSuggestions,undefined);
 mutate(f.s,f.s.people.find(p=>p.roles.includes('admin')),'archive',{id:f.id});assert(!/漏交资料|资料已补交/.test(JSON.stringify(view(f.s,f.e,false))));
});
test('HRBP一张表一次保存：可只保存填好的部分，任何一部分不通过则全部不保存',()=>{
 const f=fixture(),src=()=>hrbpReviewSource(f.s,f.a),send=(b,u=f.h)=>mutate(f.s,u,'submitHrbpReview',{id:f.id,source:src(),...b});suggest(f,f.m,plus(3));const x=f.a.adjustSuggestions[0];
 assert.throws(()=>send({okr:{score:90}},f.m),/仅负责该员工的HRBP/);assert.throws(()=>send({}),/没有需要保存/);
 const before=JSON.stringify(f.s);assert.throws(()=>send({okr:{score:90},quality:{values:vals(FORM_TEMPLATE.quality,9),comment:'好'},adjust:{items:[plus(11)],decisions:[]}}),/不超过10/);assert.equal(JSON.stringify(f.s),before);
 const old=src();send({okr:{score:90,comment:'达成'},quality:{values:vals(FORM_TEMPLATE.quality,9),comment:'好'},adjust:{items:[{...plus(3),suggestionId:x.id}],decisions:[{id:x.id,approve:true}]}});
 assert.equal(f.a.hrbpOkrEvaluation.score,90);assert.equal(f.a.qualityEvaluations.hrbp.comment,'好');assert.equal(f.a.scoreAdjust.items.length,1);
 assert.throws(()=>mutate(f.s,f.h,'submitHrbpReview',{id:f.id,source:old,okr:{score:80}}),/已更新/);
 send({okr:{score:88}});assert.equal(f.a.hrbpOkrEvaluation.score,88);assert.equal(f.a.scoreAdjust.items.length,1);assert.equal(f.a.qualityEvaluations.hrbp.values[FORM_TEMPLATE.quality[0].key],9);
});
test('员工提交自评前，HRBP可以先保存工作任务得分和加减分；草稿保留三部分输入',()=>{
 const s=emptyState();s.people=demoState().people;const [e,m,h]=s.people;enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);mutate(s,h,'openCycle',{month:'2026-12'});const a=()=>s.assessments.find(a=>a.employeeId===e.id),id=a().id;
 mutate(s,h,'submitHrbpReview',{id,source:hrbpReviewSource(s,a()),okr:{score:85},adjust:{items:[plus(1)],decisions:[]}});assert.equal(a().hrbpOkrEvaluation.score,85);assert.equal(a().scoreAdjust.items[0].points,1);
 assert.throws(()=>mutate(s,h,'submitHrbpReview',{id,source:hrbpReviewSource(s,a()),quality:{values:vals(FORM_TEMPLATE.quality,8),comment:'x'}}),/等待员工提交/);
 confirmSetup(s,id);mutate(s,e,'submitMonthlyForm',{id,kind:'employee',source:monthlyFormSource(s,a(),'employee'),form:{tasks:[],qualitySelfValues:vals(FORM_TEMPLATE.quality,8),cases:vals(FORM_TEMPLATE.quality,'')}});
 const source=hrbpReviewSource(s,a());mutate(s,h,'saveMonthlyFormDraft',{id,kind:'hrbp',source:monthlyFormSource(s,a(),'hrbp'),form:{tasks:[],values:{[FORM_TEMPLATE.quality[0].key]:7},comment:'',review:{source,okr:{score:86,comment:''},adjust:[{kind:'minus',points:'',reason:'待补'}],decisions:[]}}});
 const d=view(s,h,false).assessments.find(x=>x.id===id).monthlyFormDrafts.hrbp.form;assert.equal(d.review.source,source);assert.equal(d.review.okr.score,86);assert.equal(d.review.adjust[0].reason,'待补');assert.equal(a().hrbpOkrEvaluation.score,85);
});
test('上级评分完成后HRBP才审批建议；HRBP自己填写不受限制；判0分的不用等',()=>{
 const f=fixture(),kept=f.a.qualityEvaluations.manager;suggest(f,f.m,plus(3,'攻克难题'));delete f.a.qualityEvaluations.manager;const x=f.a.adjustSuggestions[0];
 const keys=()=>cycleProgress(f.s,f.c.id).rows.find(r=>r.id===f.id).pending.map(p=>p.key),state=()=>workbench(view(f.s,f.h,false),f.h,f.c.id).hrbpPeople.find(r=>r.a.id===f.id).adjust.state;
 for(const d of [[[{...plus(3),suggestionId:x.id}],[{id:x.id,approve:true}]],[[],[{id:x.id,approve:false,note:'不同意'}]]])assert.throws(()=>decide(f,...d),/评分完成后才能审批/);
 assert.equal(x.status,'pending');assert(!keys().includes('adjust_review'));assert(keys().includes('manager_quality'));assert.equal(state(),'waiting');
 decide(f,[plus(1,'HRBP直接填写')],[]);assert.equal(f.a.scoreAdjust.items.length,1,'HRBP可以先直接填写');
 f.a.qualityEvaluations.manager=kept;assert(keys().includes('adjust_review'));assert.equal(state(),'pending');
 decide(f,[plus(1,'HRBP直接填写'),{...plus(3,'攻克难题'),suggestionId:x.id}],[{id:x.id,approve:true}]);assert.equal(f.p.finalScore,84);
 const g=fixture();suggest(g,g.m,zero());delete g.a.qualityEvaluations.manager;const z=g.a.adjustSuggestions[0];decide(g,[{...zero(),suggestionId:z.id}],[{id:z.id,approve:true}]);assert.equal(g.p.finalScore,0);
});
