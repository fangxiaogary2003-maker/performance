import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {launchCycle,startRegular} from '../lib/assess-setup.mjs';
import {maintainableCycles,cycleStats,cycleFinished,isEarlierCycle} from '../lib/cycle-finish.mjs';
// 产品部由 h1 负责，销售部由 h2 负责。
const AT='2026-12-28T03:00:00.000Z';
function fixture(){
 const s=emptyState(),p=(id,dept,roles=[],x={})=>({id,name:'姓名'+id,dept,position:'',roles,active:true,managerId:'boss',hrbpId:null,hrdId:null,...x});
 s.people=[p('admin','人力',['admin'],{managerId:null}),p('boss','总经办',['manager'],{managerId:null}),p('h1','人力',['hrbp']),p('h2','人力',['hrbp']),p('a1','产品',[],{hrbpId:'h1'}),p('a2','产品',[],{hrbpId:'h1',employmentType:'probation'}),p('b1','销售',[],{hrbpId:'h2'})];
 enableHrbpOkr(s,monthlyFormSource);const P=id=>s.people.find(x=>x.id===id),f={s,P,
  go:(who,month,ids)=>launchCycle(s,P(who),{month,personIds:ids},AT),cycle:m=>s.cycles.find(c=>c.month===m&&!c.regular),form:(m,id)=>s.assessments.find(a=>a.employeeId===id&&a.cycleId===f.cycle(m).id),
  months:who=>maintainableCycles(view(s,P(who),false)).map(c=>c.month),mark:(who,m,on=true)=>mutate(s,P(who),'setCycleFinished',{cycleId:f.cycle(m).id,on})};
 f.go('h1','2026-11',['a1','a2']);f.go('h2','2026-11',['b1']);f.go('h1','2026-12',['a1','a2']);f.go('h2','2026-12',['b1']);return f;}

test('自己负责的人员结果全部发布后，该周期不再出现在维护页面；其他HRBP还没完成的仍然出现',()=>{const f=fixture();assert.deepEqual(f.months('h1'),['2026-12','2026-11']);
 f.form('2026-11','a1').status='published';assert.deepEqual(f.months('h1'),['2026-12','2026-11']);f.form('2026-11','a2').status='archived';
 assert.deepEqual(f.months('h1'),['2026-12']);assert.deepEqual(f.months('h2'),['2026-12','2026-11']);assert.deepEqual(f.months('admin'),['2026-12','2026-11']);
 f.form('2026-11','b1').status='published';assert.deepEqual(f.months('admin'),['2026-12']);
 // 撤回发布后重新出现。
 f.form('2026-11','a1').status='active';assert.deepEqual(f.months('h1'),['2026-12','2026-11']);});
test('已停用人员没有完成的考核单不影响判断；没有人发布过的周期不算完毕',()=>{const f=fixture(),v=()=>view(f.s,f.P('h1'),false),nov=f.cycle('2026-11');assert.deepEqual(cycleStats(v(),nov.id),{total:2,open:2,done:0});
 f.P('a2').active=false;assert.equal(cycleFinished(v(),nov),false);f.form('2026-11','a1').status='published';assert.equal(cycleFinished(v(),nov),true);});
test('管理员可以标记考核完毕和重新打开，数据不变；其他人不能标记',()=>{const f=fixture();for(const who of ['h1','boss','a1'])assert.throws(()=>f.mark(who,'2026-11'),/仅管理员/);
 const before=JSON.stringify(f.s.assessments);f.mark('admin','2026-11');for(const who of ['h1','h2','admin'])assert.deepEqual(f.months(who),['2026-12']);assert.equal(JSON.stringify(f.s.assessments),before);
 assert.equal(f.cycle('2026-11').finished.byName,'姓名admin');assert.throws(()=>f.mark('admin','2026-11'),/已经标记/);
 // 员工页面不显示标记人，原来的月份仍可查看。
 const c=view(f.s,f.P('a1'),false).cycles.find(c=>c.month==='2026-11');assert.equal(c.finished,true);
 f.mark('admin','2026-11',false);assert.deepEqual(f.months('h1'),['2026-12','2026-11']);assert.throws(()=>f.mark('admin','2026-11',false),/没有标记/);
 assert.throws(()=>mutate(f.s,f.P('admin'),'setCycleFinished',{cycleId:'none',on:true}),/不存在/);assert.throws(()=>mutate(f.s,f.P('admin'),'setCycleFinished',{cycleId:f.cycle('2026-11').id}),/请选择/);});
test('标记完毕后又补发起人员的，周期自动重新打开；转正批次同样处理',()=>{const f=fixture();f.s.people.push({...structuredClone(f.P('a1')),id:'a3',name:'姓名a3'});f.mark('admin','2026-12');assert.deepEqual(f.months('h1'),['2026-11']);
 f.go('h1','2026-12',['a3']);assert.equal(f.cycle('2026-12').finished,undefined);assert.deepEqual(f.months('h1'),['2026-12','2026-11']);
 f.s.cycles.push({id:'reg',month:'2026-12',regular:true,due:'2026-12-31',ruleId:null,finished:{at:AT}});startRegular(f.s,f.P('h1'),{personId:'a2'},AT);assert.equal(f.s.cycles.find(c=>c.regular).finished,undefined);});
test('还有更新的月份在进行时，较早的月份给出提醒；转正批次不提醒',()=>{const l=[{id:'d',month:'2026-12'},{id:'n',month:'2026-11'},{id:'r',month:'2026-10',regular:true}];assert.equal(isEarlierCycle(l,l[1]),true);assert.equal(isEarlierCycle(l,l[0]),false);assert.equal(isEarlierCycle(l,l[2]),false);assert.equal(isEarlierCycle(l,undefined),false);});
