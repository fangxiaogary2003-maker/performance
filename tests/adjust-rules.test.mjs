import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,demoState,mutate,view,publishBlockers} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {BASE_ADJUST_RULES,adjustRules,adjustApplies,normalizeRules} from '../lib/score-adjust.mjs';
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
 return {s,e,m,h,P,act,c,id,get a(){return s.assessments.find(a=>a.id===id);},get p(){return formPreview(s,this.a,s.rules.find(r=>r.id===c.ruleId));},adjust(items,who=h,extra={}){return act(who,'saveScoreAdjust',{id,expected:this.a.scoreAdjust?.at??null,items,...extra});},rules(list,who=h,expected=s.adjustRules?.at??null){return act(who,'saveAdjustRules',{expected,rules:list});}};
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
 const f=fixture();f.rules([...adjustRules(f.s),{kind:'minus',effect:'points',max:5,name:'迟报数据',text:'未按时提交数据'}]);const late=adjustRules(f.s).at(-1).id;
 f.act(f.m,'suggestScoreAdjust',{id:f.id,item:zero('私自报价')});assert.equal(f.p.finalScore,null);const x=f.a.adjustSuggestions[0];assert.equal(x.zero,true);assert.equal(x.points,undefined);
 f.adjust([{kind:'minus',points:4,reason:'经核实为迟报',ruleId:late,suggestionId:x.id}],f.h,{decisions:[{id:x.id,approve:true}]});assert.deepEqual(f.p.adjust,{plus:0,minus:4});assert.equal(f.a.scoreAdjust.items[0].rule,'迟报数据');
 f.act(f.m,'suggestScoreAdjust',{id:f.id,item:zero('弄虚作假')});const y=f.a.adjustSuggestions[1];f.adjust([{...zero('弄虚作假'),suggestionId:y.id}],f.h,{decisions:[{id:y.id,approve:true}]});assert.equal(f.p.finalScore,0);
});
test('减分必须选规则，分数不超过该规则上限',()=>{
 const f=fixture();f.rules([...adjustRules(f.s),{kind:'minus',effect:'points',max:2,name:'迟到',text:'当月迟到3次以上'}]);const id=adjustRules(f.s).at(-1).id,item=points=>({kind:'minus',points,reason:'迟到4次',ruleId:id});
 assert.throws(()=>f.adjust([{kind:'minus',points:1,reason:'x'}]),/请选择减分规则/);assert.throws(()=>f.adjust([item(2.5)]),/不超过2/);assert.throws(()=>f.adjust([{...plus(1),ruleId:id}]),/类别不一致/);assert.throws(()=>f.adjust([{...plus(1),ruleId:'nope'}]),/已删除/);assert.throws(()=>f.adjust([{...zero(),reason:' '}]),/填写原因/);
 f.adjust([item(2)]);f.rules(adjustRules(f.s).filter(r=>r.id!==id));f.adjust([item(2),plus(1)]);assert.equal(f.a.scoreAdjust.items[0].rule,'迟到');assert.equal(fixture().s.adjustRules,undefined);
});
test('规则维护：HRBP可改文字、可添加；基本规则不能删除或改变性质；其他人不能改；旧页面不能覆盖',()=>{
 const f=fixture(),base=structuredClone(BASE_ADJUST_RULES);
 for(const t of ['岗位职责之外','不服从上级合理安排','泄露商业机密','职场霸凌','损害客户利益'])assert(JSON.stringify(adjustRules(f.s)).includes(t));
 for(const who of [f.e,f.m])if(!f.P(who).roles.some(r=>['hrbp','admin'].includes(r)))assert.throws(()=>f.rules([...base,{kind:'plus',effect:'points',max:3,name:'x',text:'y'}],who),/仅HRBP或管理员/);
 const next=[base[0],{...base[1],text:base[1].text+'\n⑤ 私自对外承诺',effect:'points',kind:'plus'},{kind:'plus',effect:'points',max:3,name:'合理化建议',text:'建议被采纳'},...base.slice(2)];f.rules(next);
 const now=adjustRules(f.s);assert.equal(now[1].effect,'zero');assert.equal(now[1].kind,'minus');assert.match(now[1].text,/⑤/);assert.equal(now.at(-1).name,'合理化建议');assert(now.at(-1).id);assert.equal(f.s.adjustRules.history.length,1);
 assert.throws(()=>f.rules(base,f.h,null),/刚被他人更新/);assert.throws(()=>f.rules(now),/没有变化/);assert.throws(()=>f.rules(base.filter(r=>r.id!=='red-1')),/不能删除/);
 for(const [r,why] of [[{kind:'plus',effect:'points',max:11,name:'a',text:'b'},/不超过10/],[{kind:'plus',effect:'zero',name:'a',text:'b'},/计分方式/],[{kind:'minus',effect:'zero',name:'',text:'b'},/规则名称/],[{kind:'minus',effect:'zero',name:'a',text:' '},/适用情形/],[{kind:'minus',effect:'zero',name:base[0].name,text:'b'},/重复/]])assert.throws(()=>normalizeRules([...base,r]),why);
 assert.equal(view(f.s,f.P(f.h),false).adjustRules.canEdit,true);assert.equal(view(f.s,f.P(f.e),false).adjustRules.byName,undefined);
});
