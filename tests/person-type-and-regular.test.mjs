import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {launchView} from '../lib/assess-setup.mjs';
import {rosterView} from '../lib/cycle-roster.mjs';
import {personType} from '../lib/employment-type.mjs';
function fixture(){
 const s=emptyState(),p=(id,roles=[],x={})=>({id,name:'姓名'+id,dept:'产品',position:'',roles,active:true,managerId:'boss',hrbpId:null,hrdId:null,...x});
 s.people=[p('admin',['admin'],{managerId:null}),p('boss',['manager'],{managerId:null}),p('h1',['hrbp'],{hrbpId:'h2'}),p('h2',['hrbp']),p('a1',[],{hrbpId:'h1'}),p('a2',[],{hrbpId:'h1'}),p('b1',[],{hrbpId:'h2'})];
 enableHrbpOkr(s,monthlyFormSource);const P=id=>s.people.find(x=>x.id===id);return {s,P,set:(who,ids,type)=>mutate(s,P(who),'setPersonType',{personIds:ids,type}),regular:who=>launchView(s,P(who)).people.filter(p=>p.regularIssue!==undefined)};
}
test('HRBP设置员工类别：正式、试用期、产线三选一，可批量',()=>{
 const {s,P,set}=fixture();set('h1',['a1','a2'],'probation');assert.deepEqual(['a1','a2'].map(i=>personType(P(i))),['probation','probation']);
 set('h1',['a1'],'production');assert.equal(personType(P('a1')),'production');set('h1',['a1'],'regular');assert.equal(personType(P('a1')),'regular');assert.equal(s.audit.filter(e=>e.action==='setPersonType').length,3);
});
test('不能设置本人、别人负责的员工；员工和上级不能设置；整批要么都改要么都不改',()=>{
 const {P,set}=fixture();assert.throws(()=>set('h1',['a1','b1'],'probation'),/HRBP可以设置/);assert.equal(personType(P('a1')),'regular');
 assert.throws(()=>set('h1',['h1'],'probation'),/本人/);for(const u of ['a1','boss'])assert.throws(()=>set(u,['a2'],'probation'),/HRBP可以设置/);assert.throws(()=>set('admin',['a1'],'x'),/请选择员工类别/);assert.throws(()=>set('admin',[],'regular'),/请选择员工/);
});
test('设为试用期后出现在转正发起名单；还没有开启任何月份也能为单个员工发起',()=>{
 const {s,P,set,regular}=fixture();assert.equal(regular('h1').length,0);set('h1',['a1'],'probation');
 const [x]=regular('h1');assert.deepEqual([x.id,x.regularIssue,x.managerName,x.hrbpName],['a1',null,'姓名boss','姓名h1']);assert.equal(regular('h2').length,0);
 mutate(s,P('h1'),'startRegular',{personId:'a1'});assert.match(regular('h1')[0].regularIssue,/进行中/);
 const c=s.cycles.find(c=>c.regular);assert.equal(s.assessments.length,1);const r=rosterView(s,P('h1')).find(r=>r.cycleId===c.id&&r.state==='included');assert.deepEqual([r.personId,r.canManage,r.assessmentStatus],['a1',true,'active']);
 assert.throws(()=>mutate(s,P('h1'),'startRegular',{personId:'a2'}),/仅试用期员工/);
});
