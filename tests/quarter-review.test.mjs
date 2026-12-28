import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,demoState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {personFingerprint} from '../lib/person-fingerprint.mjs';
import {QUARTER_ITEMS,quarterOf,quarterLabel,quarterMonths,quarterList,defaultQuarter,quarterView,totalFormula} from '../lib/quarter-review.mjs';
const Q='2026-Q4',vals=n=>Object.fromEntries(FORM_TEMPLATE.collaboration.map(i=>[i.key,n]));
// 被考核经理 mgr，上级 boss，HRBP hr，管理员 admin，评分人 r1/r2，普通员工 emp。
function fixture(){const s=emptyState(),p=(id,dept,roles=[],x={})=>({id,name:'姓名'+id,dept,position:'',roles,active:true,managerId:null,hrbpId:null,hrdId:null,...x});
 s.people=[p('admin','人力',['admin']),p('boss','总经办',['manager']),p('hr','人力',['hrbp']),p('mgr','产品',['manager'],{managerId:'boss',hrbpId:'hr',position:'产品经理'}),p('r1','销售'),p('r2','财务'),p('emp','产品',[],{managerId:'mgr',hrbpId:'hr'})];
 const P=id=>s.people.find(x=>x.id===id),act=(who,name,b)=>mutate(s,P(who),name,b);return {s,P,act,get r(){return s.quarterReviews.find(r=>r.employeeId==='mgr');},see:id=>quarterView(s,P(id))};}
const start=f=>{f.act('admin','setManagerLevel',{personIds:['mgr'],value:true});f.act('admin','openQuarter',{quarter:Q});};
const profit=(f,score=8,expected=null)=>f.act('admin','setQuarterProfit',{quarter:Q,score,note:'利润完成率95%',expected});
const boss=(f,t,v,k)=>f.act('boss','scoreQuarterManager',{id:f.r.id,scores:{target:t,values:v,talent:k},notes:{target:'指标完成',values:'事例',talent:'培养两人'},expected:f.r.manager?.at??null});
const assign=(f,ids=['r1','r2'],who='hr')=>f.act(who,'assignQuarterReviewers',{id:f.r.id,version:f.r.version,reviewerIds:ids});
const rate=(f,who,n)=>f.act(who,'scoreQuarterReviewer',{id:f.r.id,values:vals(n),comment:'协作依据',expected:f.r.reviewers[who]?.at??null});
const full=f=>{start(f);profit(f);boss(f,9,8,7);assign(f);rate(f,'r1',8);rate(f,'r2',9);};

test('权重为利润10、部门指标60、价值观10、跨部门10、人才建设10；首个季度是2026年第四季度',()=>{assert.deepEqual(QUARTER_ITEMS.map(i=>[i.name,i.weight]),[['公司季度利润',10],['部门指标',60],['价值观',10],['跨部门',10],['人才建设',10]]);assert.equal(quarterOf('2026-12'),Q);assert.equal(quarterLabel(Q),'2026年第四季度');assert.deepEqual(quarterMonths(Q),['2026-10','2026-11','2026-12']);assert.deepEqual(quarterList(new Date('2026-12-27')),[Q]);assert.deepEqual(quarterList(new Date('2027-04-05')),['2027-Q2','2027-Q1',Q]);assert.equal(defaultQuarter(new Date('2027-01-05')),Q);});
test('五项评分齐后按权重算总分和等级，发布前核对完整',()=>{const f=fixture();start(f);assert.throws(()=>f.act('admin','publishQuarter',{ids:[f.r.id]}),/利润得分未录入/);profit(f);boss(f,9,8,7);assign(f);rate(f,'r1',8);assert.throws(()=>f.act('admin','publishQuarter',{ids:[f.r.id]}),/跨部门评分 1\/2/);rate(f,'r2',9);
 const x=f.see('admin').reviews[0].result;assert.equal(x.items.collaboration,8.5);assert.equal(x.total,85.5);assert.equal(x.grade,'良好');assert(totalFormula(x).endsWith('= 85.5'));f.act('admin','publishQuarter',{ids:[f.r.id]});assert.equal(f.r.status,'published');assert.equal(f.r.result.total,85.5);assert.throws(()=>boss(f,1,1,1),/已发布/);assert.throws(()=>profit(f,1,f.s.quarterSettings[Q].profit.at),/不能再改/);});
test('每一步只有指定的人能做',()=>{const f=fixture();for(const who of ['boss','hr','mgr'])assert.throws(()=>f.act(who,'setManagerLevel',{personIds:['mgr'],value:true}),/管理员/);start(f);for(const who of ['boss','hr'])assert.throws(()=>f.act(who,'setQuarterProfit',{quarter:Q,score:8,note:'x'}),/管理员/);
 for(const who of ['admin','hr','mgr'])assert.throws(()=>f.act(who,'scoreQuarterManager',{id:f.r.id,scores:{target:9,values:9,talent:9},notes:{target:'a',values:'a',talent:'a'},expected:null}),/直属上级/);assert.throws(()=>assign(f,['r1','r2'],'boss'),/HRBP/);assert.throws(()=>assign(f,['r1','emp']),/部门之外/);assert.throws(()=>assign(f,['r1']),/两位/);assert.throws(()=>assign(f,['r1','mgr']),/本人/);assign(f);assert.throws(()=>rate(f,'emp',8),/不是本季度/);assert.throws(()=>f.act('boss','publishQuarter',{ids:[f.r.id]}),/管理员/);});
test('评分缺项、超范围或没写依据都不能保存；过期页面不能覆盖新评分',()=>{const f=fixture();start(f);assert.throws(()=>boss(f,11,8,8),/0—10/);assert.throws(()=>boss(f,undefined,8,8),/0—10/);assert.throws(()=>f.act('boss','scoreQuarterManager',{id:f.r.id,scores:{target:9,values:9,talent:9},notes:{target:'a'},expected:null}),/评分依据/);boss(f,9,8,7);assert.throws(()=>f.act('boss','scoreQuarterManager',{id:f.r.id,scores:{target:9,values:9,talent:9},notes:{target:'a',values:'a',talent:'a'},expected:null}),/刚被更新/);assert.throws(()=>f.act('hr','assignQuarterReviewers',{id:f.r.id,version:0,reviewerIds:['r1','r2']}),/刚被更新/);});
test('本人发布前看不到分数，任何时候都看不到跨部门评分人；无关员工看不到季度考核',()=>{const f=fixture();full(f);let own=f.see('mgr');assert.equal(own.reviews.length,1);assert(!/85\.5|姓名r1|姓名r2|"r1"|协作依据/.test(JSON.stringify(own)));f.act('admin','publishQuarter',{ids:[f.r.id]});own=f.see('mgr');assert.equal(own.reviews[0].result.total,85.5);assert(!/姓名r1|姓名r2|"r1"|"r2"/.test(JSON.stringify(own)));assert(own.reviews[0].comments[0][0].startsWith('跨部门评分人'));
 assert.equal(f.see('emp').relevant,false);assert.equal(f.see('emp').reviews.length,0);const r1=f.see('r1');assert.equal(r1.reviews.length,0);assert.deepEqual(view(f.s,f.P('emp'),false).workspace.pages,['mine']);});
test('评分人只看到待评名单，看不到其他得分；更换一位评分人时另一位评分保留',()=>{const f=fixture();full(f);const r1=f.see('r1');assert.equal(r1.toRate.length,1);assert(!JSON.stringify(r1).includes('指标完成'));assign(f,['r1','boss']);assert(f.r.reviewers.r1);assert.equal(f.r.reviewers.r2,undefined);assert.equal(f.r.history.filter(h=>h.reviewerId==='r2').length,1);});
test('更换直属上级后，由新上级重新评分',()=>{const f=fixture();full(f);f.P('mgr').managerId='admin';assert.equal(f.see('boss').reviews.length,0);const x=f.see('admin').reviews[0];assert(x.canScore);assert.equal(x.manager,null);assert.equal(x.result.total,null);});
test('重复生成不会产生第二份；移出后可以重新加入并保留评分',()=>{const f=fixture();full(f);assert.throws(()=>f.act('admin','openQuarter',{quarter:Q}),/没有需要新增/);f.act('admin','removeQuarterReview',{id:f.r.id,version:f.r.version,reason:'调岗'});assert.equal(f.see('admin').reviews.length,0);f.act('admin','openQuarter',{quarter:Q});assert.equal(f.s.quarterReviews.length,1);assert.equal(f.see('admin').reviews[0].result.total,85.5);});
test('没有直属上级的人员不会生成考核单，并提示原因',()=>{const f=fixture();f.act('admin','setManagerLevel',{personIds:['mgr','boss'],value:true});f.act('admin','openQuarter',{quarter:Q});assert.equal(f.s.quarterReviews.length,1);assert.equal(f.see('admin').members.find(m=>m.id==='boss').issue,'没有直属上级');});
test('季度考核不改动月度考核单、档案和规则',()=>{const f=fixture();const before=JSON.stringify([f.s.assessments,f.s.archives,f.s.rules,f.s.cycles]);full(f);f.act('admin','publishQuarter',{ids:[f.r.id]});assert.equal(JSON.stringify([f.s.assessments,f.s.archives,f.s.rules,f.s.cycles]),before);});
test('人员编辑中可勾选经理级及以上，不勾选时指纹与旧页面一致',()=>{const p=structuredClone(demoState().people[0]),before=personFingerprint(p);assert.equal(personFingerprint({...p,managerLevel:false}),before);assert.notEqual(personFingerprint({...p,managerLevel:true}),before);});

test('季度加分项、减分项：仅负责的HRBP可填，计入总分并封顶，发布前本人看不到',()=>{
 const f=fixture(),adjust=(who,items,expected=f.r.adjust?.at??null)=>f.act(who,'saveQuarterAdjust',{id:f.r.id,expected,items}),plus=points=>({kind:'plus',points,reason:'签下战略客户'}),minus=points=>({kind:'minus',points,reason:'预算超支'});
 full(f);for(const who of ['admin','boss','mgr'])assert.throws(()=>adjust(who,[plus(2)]),/仅负责该员工的HRBP/);
 adjust('hr',[plus(5),minus(1.5)]);let x=f.see('hr').reviews[0];assert.equal(x.result.total,89);assert(x.canAdjust);assert.equal(f.see('boss').reviews[0].canAdjust,false);assert.match(totalFormula(x.result),/× 10 \+ 加分 5 - 减分 1\.5 = 89$/);assert.throws(()=>adjust('hr',[plus(1)],null),/刚被更新/);
 assert(!/签下战略客户|预算超支/.test(JSON.stringify(f.see('mgr'))));
 f.act('admin','publishQuarter',{ids:[f.r.id]});assert.equal(f.r.result.total,89);assert.equal(f.see('mgr').reviews[0].result.adjust.items.length,2);assert.throws(()=>adjust('hr',[]),/已发布/);
 const g=fixture();full(g);boss(g,10,10,10);g.act('hr','saveQuarterAdjust',{id:g.r.id,expected:null,items:[plus(10)]});assert.equal(g.see('hr').reviews[0].result.total,100);
});

test('季度加减分建议：直属上级提出，HRBP采纳前不计分且不能发布',()=>{
 const f=fixture();full(f);const base=f.see('hr').reviews[0].result.total,item={kind:'plus',points:4,reason:'拿下标杆客户'};
 for(const who of ['mgr','hr','admin'])assert.throws(()=>f.act(who,'suggestQuarterAdjust',{id:f.r.id,item}),/直属上级/);
 f.act('boss','suggestQuarterAdjust',{id:f.r.id,item});assert.equal(f.see('hr').reviews[0].result.total,base);assert.throws(()=>f.act('admin','publishQuarter',{ids:[f.r.id]}),/建议待HRBP审核/);assert(!/标杆客户/.test(JSON.stringify(f.see('mgr'))));
 const x=f.r.adjustSuggestions[0];f.act('hr','saveQuarterAdjust',{id:f.r.id,expected:null,items:[{...item,points:3,suggestionId:x.id}],decisions:[{id:x.id,approve:true}]});assert.equal(f.see('boss').reviews[0].result.total,base+3);
 f.act('admin','publishQuarter',{ids:[f.r.id]});assert.deepEqual(Object.keys(f.see('mgr').reviews[0].result.adjust.items[0]),['kind','points','reason']);
});
