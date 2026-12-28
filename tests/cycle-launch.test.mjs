import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {launchCycle,launchMonths,launchView,openCyclePreview,setAssessPlan} from '../lib/assess-setup.mjs';
import {ensureCurrentPeriods} from '../lib/assessment-period.mjs';
// 产品部由 h1 负责，销售部由 h2 负责；h1 本人由 h2 负责；gm 为仅季度考核。
const AT='2026-12-28T03:00:00.000Z',NOW=new Date(AT);
function fixture(){
 const s=emptyState(),p=(id,dept,roles=[],x={})=>({id,name:'姓名'+id,dept,position:'',roles,active:true,managerId:'boss',hrbpId:null,hrdId:null,...x});
 s.people=[p('admin','人力',['admin'],{managerId:null}),p('boss','总经办',['manager'],{managerId:null}),p('h1','人力',['hrbp'],{hrbpId:'h2'}),p('h2','人力',['hrbp']),p('h3','人力',['hrbp']),p('a1','产品',[],{hrbpId:'h1'}),p('a2','产品',[],{hrbpId:'h1'}),p('gm','产品',['manager'],{hrbpId:'h1',assessPlan:'quarter'}),p('bad','产品',[],{hrbpId:'h1',managerId:null}),p('b1','销售',[],{hrbpId:'h2'})];
 enableHrbpOkr(s,monthlyFormSource);const P=id=>s.people.find(x=>x.id===id),go=(who,month,ids)=>launchCycle(s,P(who),{month,personIds:ids},AT);
 return {s,P,go,cycle:m=>s.cycles.find(c=>c.month===m),names:m=>s.assessments.filter(a=>a.cycleId===s.cycles.find(c=>c.month===m)?.id).map(a=>a.employeeId).sort()};}

test('HRBP为自己负责的人员发起，各HRBP在同一月份分别发起',()=>{const f=fixture();f.go('h1','2026-12',['a1','a2','gm','bad']);assert.deepEqual(f.names('2026-12'),['a1','a2','gm']);const c=f.cycle('2026-12');assert.equal(c.partial,true);assert.equal(c.due,'2027-01-07');assert.equal(f.s.assessments.find(a=>a.employeeId==='gm').kind,'quarter');
 f.go('h2','2026-12',['b1','h1']);assert.equal(f.s.cycles.length,1);assert.deepEqual(f.names('2026-12'),['a1','a2','b1','gm','h1']);assert.equal(c.partial,undefined);assert.throws(()=>f.go('h1','2026-12',['a1']),/已发起/);});
test('不能为别人负责的人员、本人发起；员工、上级和没有归属人员的HRBP不能发起；月份有范围',()=>{const f=fixture();assert.throws(()=>f.go('h1','2026-12',['a1','b1']),/自己负责/);assert.throws(()=>f.go('h1','2026-12',['h1']),/本人/);for(const who of ['a1','boss','h3'])assert.throws(()=>f.go(who,'2026-12',['a1']),/仅HRBP/);assert.throws(()=>f.go('h1','2026-10',['a1']),/月份/);assert.throws(()=>f.go('h1','2026-12',[]),/选择/);assert.equal(f.s.cycles.length,0);assert.deepEqual(launchMonths(NOW),['2026-11','2026-12','2027-01','2027-02']);});
test('仅季度考核的人员在非季度末月份不生成考核单',()=>{const f=fixture();f.go('h1','2027-01',['a1','a2','gm']);assert.deepEqual(f.names('2027-01'),['a1','a2']);const g=fixture();assert.throws(()=>g.go('h1','2027-01',['gm']),/不考核/);});
test('自动开启和管理员发起会补齐其余人员，已发起的考核单不变；已完整开启的月份不重复处理',()=>{const f=fixture();f.go('h1','2026-12',['a1']);const before=f.s.assessments[0].id;assert.equal(openCyclePreview(f.s,'2026-12').monthly,3);const open=b=>mutate(f.s,f.P('admin'),'openCycle',b);assert.equal(ensureCurrentPeriods(f.s,f.P('admin'),open,NOW),true);assert.deepEqual(f.names('2026-12'),['a1','a2','b1','gm','h1']);assert.equal(f.s.assessments.filter(a=>a.id===before).length,1);assert.equal(f.s.cycles.filter(c=>c.month==='2026-12').length,1);assert.equal(ensureCurrentPeriods(f.s,f.P('admin'),open,NOW),false);assert.throws(()=>open({month:'2026-12'}),/已开启/);});
test('部分发起的月份里，移出的人员不会被补回，改周期类别也不会提前生成考核单',()=>{const f=fixture();f.go('h1','2026-12',['a1']);const c=f.cycle('2026-12');setAssessPlan(f.s,f.P('h1'),{personIds:['a2'],plan:'both'},AT);assert.deepEqual(f.names('2026-12'),['a1']);mutate(f.s,f.P('h1'),'setRosterParticipation',{cycleId:c.id,personId:'a1',include:false,reason:'休假'});mutate(f.s,f.P('admin'),'openCycle',{month:'2026-12'});assert.deepEqual(f.names('2026-12'),['a2','b1','gm','h1']);assert.equal(f.s.assessments.find(a=>a.employeeId==='a2').kind,'quarter');});
test('发起页面只列自己负责的人员；员工和上级看不到发起信息',()=>{const f=fixture();f.go('h1','2026-12',['a1']);const v=launchView(f.s,f.P('h1'),NOW);assert.deepEqual(v.people.map(p=>p.id),['a1','a2','gm','bad']);assert.deepEqual(v.people.map(p=>p.states[1]),['in','monthly','quarter','monthly']);assert.match(v.people[3].issue,/直属上级/);assert.equal(v.people[2].states[2],'none');assert.equal(v.months[1].launches[0].count,1);assert.equal(launchView(f.s,f.P('h2'),NOW).months[1].launches.length,0);assert.equal(launchView(f.s,f.P('admin'),NOW).people.length,10);
 for(const id of ['a1','boss','h3']){const x=view(f.s,f.P(id),false);assert.equal(x.launch,undefined);assert(!/launches/.test(JSON.stringify(x.cycles)));assert(!x.workspace.pages.includes('launch'));}assert(view(f.s,f.P('h1'),false).workspace.pages.includes('launch'));});
