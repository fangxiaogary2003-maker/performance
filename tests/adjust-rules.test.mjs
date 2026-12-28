import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,demoState,mutate,view,publishBlockers} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {BASE_ADJUST_RULES,adjustRules,adjustApplies,normalizeExtraRules,normalizeRules} from '../lib/score-adjust.mjs';
import {assessmentSheet} from '../lib/assessment-sheet.mjs';
import {resultMailContent} from '../lib/result-publishing.mjs';
import {cycleProgress,cycleReportSheets} from '../lib/cycle-progress.mjs';
import {completedResults} from '../lib/completed-results.mjs';
import {workbench} from '../lib/workbench.mjs';
const plus=(points,reason='挽回大客户',ruleId='base-plus')=>({kind:'plus',points,reason,ruleId}),zero=(reason='泄露薪资信息')=>({kind:'minus',reason,ruleId:'base-zero'});
function fixture({type='regular',plan='monthly',regular=false}={}){
 const s=emptyState();s.people=demoState().people;const [e,m,h]=s.people.map(p=>p.id),P=id=>s.people.find(p=>p.id===id),act=(who,name,b)=>mutate(s,P(who),name,b);enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);
 act(h,'setPersonType',{personIds:[e],type});act(h,'saveFormRule',{name:'规则',approvalReference:'原表',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 if(plan!=='monthly')act(h,'setAssessPlan',{personIds:[e],plan});act(h,'openCycle',{month:'2026-12'});if(regular)act(h,'startRegular',{personId:e});
 const c=regular?s.cycles.find(c=>c.regular):s.cycles[0];if(!c.ruleId)act(h,'bindRule',{cycleId:c.id,ruleId:s.rules.at(-1).id});
 const id=s.assessments.find(a=>a.employeeId===e&&a.cycleId===c.id).id;
 return {s,e,m,h,P,act,c,id,get a(){return s.assessments.find(a=>a.id===id);},get p(){return formPreview(s,this.a,s.rules.find(r=>r.id===c.ruleId));},adjust(items,who=h,extra={}){return act(who,'saveScoreAdjust',{id,expected:this.a.scoreAdjust?.at??null,items,...extra});},extra(list,who=h,expected=this.a.extraAdjustRules?.at??null){act(who,'saveFormSetup',{id,extra:{expected,rules:list}});return this.a.extraAdjustRules.rules;},rules(list,who=h,expected=s.adjustRules?.at??null){return act(who,'saveAdjustRules',{expected,rules:list});}};
}
const CASES=[['正式员工月度',{},'不合格'],['试用期员工月度',{type:'probation'},'试用期不合格'],['产线员工月度',{type:'production'},'不合格'],['季度考核',{plan:'quarter'},'不合格'],['转正考核',{type:'probation',regular:true},'试用期不合格']];
for(const [name,opt,grade] of CASES)test(name+'：可加减分；严重违规直接判0分，不等其他评分，加分不能抵消',()=>{
 const f=fixture(opt);if(opt.plan==='quarter')assert.equal(f.a.kind,'quarter');if(opt.regular)assert.equal(f.a.kind,'regular');assert(adjustApplies(f.s,f.a));
 f.adjust([plus(3)]);assert.equal(f.p.adjust.plus,3);assert.equal(f.p.ready,false);assert(publishBlockers(f.s,f.a).length);
 f.adjust([plus(10),zero()]);const p=f.p;assert.equal(p.finalScore,0);assert.equal(p.grade,grade);assert.match(p.gradeReason,/绩效不合规/);assert.deepEqual(p.adjust,{plus:10,minus:0,zero:true});assert.deepEqual(publishBlockers(f.s,f.a),[]);
 const own=JSON.stringify(view(f.s,f.P(f.e),false).assessments);assert(!/绩效不合规|泄露薪资/.test(own));
 const row=cycleProgress(f.s,f.c.id).rows.find(r=>r.id===f.id);assert.equal(row.scoringReady,true);assert.deepEqual(row.pending.map(x=>x.key),['publish']);assert.equal(row.score,0);
 f.act(f.h,'publish',{id:f.id});assert.equal(f.a.finalScore,0);assert.equal(f.a.grade,grade);
 const over=Object.fromEntries(assessmentSheet(f.s,f.P(f.e),f.id).sheets[0][1]);assert.match(over['总分计算'],/直接判 0 分/);assert.equal(over['等级判定依据'],`0分，${grade}（绩效不合规：泄露薪资信息）`);
 assert.match(resultMailContent(f.s,f.a,{publisher:'x'}).text,/减分项：绩效不合规，直接判0分（泄露薪资信息）/);
 const report=cycleProgress(f.s,f.c.id),t=cycleReportSheets(report)[0][1],line=t.find(r=>r[1]===f.P(f.e).name);assert.equal(line[t[0].indexOf('加分')],'判0分');assert.equal(completedResults(report.rows).rows.find(r=>r.id===f.id).score,0);
});
test('违规判0分可以在发布前撤销；撤销后恢复原来的进度',()=>{
 const f=fixture(),before=JSON.stringify(cycleProgress(f.s,f.c.id).rows.find(r=>r.id===f.id).pending);f.adjust([zero()]);assert.equal(f.p.finalScore,0);
 const w=()=>workbench(view(f.s,f.P(f.h),false),f.P(f.h),f.c.id);assert(!w().hrbpPending.some(r=>r.a.id===f.id));assert.equal(w().hrbpPeople.find(r=>r.a.id===f.id).adjust.label,'违规判0分');
 f.adjust([]);assert.equal(f.p.finalScore,null);assert.equal(JSON.stringify(cycleProgress(f.s,f.c.id).rows.find(r=>r.id===f.id).pending),before);
});
test('上级建议判0分：HRBP采纳后才生效，也可以改用其他减分规则',()=>{
 const f=fixture();const late=f.extra([{kind:'minus',effect:'points',max:5,name:'迟报数据',text:'未按时提交数据'}])[0].id;
 f.act(f.m,'suggestScoreAdjust',{id:f.id,item:zero('私自报价')});assert.equal(f.p.finalScore,null);const x=f.a.adjustSuggestions[0];assert.equal(x.zero,true);assert.equal(x.points,undefined);
 f.adjust([{kind:'minus',points:4,reason:'经核实为迟报',ruleId:late,suggestionId:x.id}],f.h,{decisions:[{id:x.id,approve:true}]});assert.deepEqual(f.p.adjust,{plus:0,minus:4});assert.equal(f.a.scoreAdjust.items[0].rule,'迟报数据');
 f.act(f.m,'suggestScoreAdjust',{id:f.id,item:zero('弄虚作假')});const y=f.a.adjustSuggestions[1];f.adjust([{...zero('弄虚作假'),suggestionId:y.id}],f.h,{decisions:[{id:y.id,approve:true}]});assert.equal(f.p.finalScore,0);
});
test('减分必须选规则，分数不超过该规则上限',()=>{
 const f=fixture();const id=f.extra([{kind:'minus',effect:'points',max:2,name:'迟到',text:'当月迟到3次以上'}])[0].id,item=points=>({kind:'minus',points,reason:'迟到4次',ruleId:id});
 assert.throws(()=>f.adjust([{kind:'minus',points:1,reason:'x'}]),/请选择减分规则/);assert.throws(()=>f.adjust([item(2.5)]),/不超过2/);assert.throws(()=>f.adjust([{...plus(1),ruleId:id}]),/类别不一致/);assert.throws(()=>f.adjust([{...plus(1),ruleId:'nope'}]),/已删除/);assert.throws(()=>f.adjust([{...zero(),reason:' '}]),/填写原因/);
 f.adjust([item(2)]);f.extra([]);f.adjust([item(2),plus(1)]);assert.equal(f.a.scoreAdjust.items[0].rule,'迟到');
});
test('统一规则：HRBP只能改文字，不能增删或改变性质；其他人不能改；旧页面不能覆盖',()=>{
 const f=fixture(),base=structuredClone(BASE_ADJUST_RULES);
 for(const t of ['岗位职责之外','不服从上级合理安排','泄露商业机密','职场霸凌','损害客户利益'])assert(JSON.stringify(adjustRules(f.s)).includes(t));
 const next=[base[0],{...base[1],text:base[1].text+'\n⑤ 私自对外承诺',effect:'points',kind:'plus'},base[2]];
 for(const who of [f.e,f.m])if(!f.P(who).roles.some(r=>['hrbp','admin'].includes(r)))assert.throws(()=>f.rules(next,who),/仅HRBP或管理员/);
 f.rules(next);const now=adjustRules(f.s);assert.equal(now[1].effect,'zero');assert.equal(now[1].kind,'minus');assert.match(now[1].text,/⑤/);assert.equal(f.s.adjustRules.history.length,1);
 assert.throws(()=>f.rules(base,f.h,null),/刚被他人更新/);assert.throws(()=>f.rules(now),/没有变化/);assert.throws(()=>f.rules(now.slice(0,2)),/不能删除/);
 assert.throws(()=>f.rules([...now,{kind:'plus',effect:'points',max:3,name:'合理化建议',text:'建议被采纳'}]),/单个员工的考评表/);assert.throws(()=>normalizeRules([base[0],base[1],{...base[2],text:' '}]),/适用情形/);
 assert.equal(view(f.s,f.P(f.h),false).adjustRules.canEdit,true);assert.equal(view(f.s,f.P(f.e),false).adjustRules.byName,undefined);
});
test('单个员工的考评表：HRBP可额外添加加减分项，只用于这张表；员工发布前看不到',()=>{
 const f=fixture(),idea={kind:'plus',effect:'points',max:3,name:'合理化建议',text:'建议被采纳'},[r]=f.extra([idea]);assert(r.id);
 f.adjust([plus(2,'建议已落地',r.id)]);assert.equal(f.a.scoreAdjust.items[0].rule,'合理化建议');assert.throws(()=>f.adjust([plus(4,'x',r.id)]),/不超过3/);
 const other=f.s.assessments.find(a=>a.cycleId===f.c.id&&a.id!==f.id&&a.hrbpId===f.h&&a.employeeId!==f.h);if(other)assert.throws(()=>f.act(f.h,'saveScoreAdjust',{id:other.id,expected:null,items:[plus(2,'x',r.id)]}),/已删除/);
 assert(!JSON.stringify(view(f.s,f.P(f.e),false)).includes('合理化建议'));assert.equal(view(f.s,f.P(f.m),false).assessments.find(a=>a.id===f.id).extraAdjustRules.rules.length,1);
 for(const who of [f.e,f.m])assert.throws(()=>f.extra([],who),/仅负责该员工的HRBP/);assert.throws(()=>f.extra([],f.h,null),/刚被更新/);
 for(const [x,why] of [[{...idea,max:11},/不超过10/],[{...idea,effect:'zero'},/计分方式/],[{...idea,name:''},/名称/],[{...idea,text:' '},/适用情形/],[{...idea,name:'突出贡献'},/重复/],[{...idea,id:'base-plus'},/编号/]])assert.throws(()=>normalizeExtraRules([x],BASE_ADJUST_RULES),why);
});
