import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,view,mutate} from '../lib/performance.mjs';
import {resultScores} from '../lib/result-history.mjs';
import {workspaceAccess} from '../lib/workspace-access.mjs';

function fixture(){
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const P=(id,name,dept,roles,extra={})=>({id,name,dept,roles,active:true,managerId:null,hrbpId:null,hrdId:null,...extra});
 s.people=[P('admin','管理员','人力资源部',['admin']),P('ceo','总经理','总经办',['viewer']),P('hrbpA','HRBP甲','人力资源部',['hrbp'],{managerId:'ceo'}),
  P('mgrA','研发主管','研发中心',['manager'],{managerId:'ceo',hrbpId:'hrbpA'}),P('e1','员工一','研发中心',[],{managerId:'mgrA',hrbpId:'hrbpA'}),P('e2','员工二','研发中心',[],{managerId:'mgrA',hrbpId:'hrbpA'}),
  P('f1','财务一','财务部',[],{managerId:'ceo',hrbpId:'hrbpA'})];
 const person=id=>s.people.find(p=>p.id===id);
 s.cycles=[{id:'c09',month:'2026-09',due:'2026-10-09'},{id:'c10',month:'2026-10',due:'2026-11-07'},{id:'c11',month:'2026-11',due:'2026-12-07'}];
 for(const c of s.cycles)mutate(s,person('admin'),'enrollCycle',{cycleId:c.id});
 // Publish September and October with frozen snapshots; November stays in progress.
 for(const a of s.assessments.filter(a=>a.cycleId!=='c11')){a.status=a.cycleId==='c09'?'archived':'published';a.finalScore=80;a.grade='B';a.calculationSnapshot={hrbpOkr:90,quality:75.5,collaboration:8.2,finalScore:80,grade:'B'};}
 return {s,person};
}
const who=(data)=>[...new Set(data.results.map(r=>r.employeeId))].sort();

test('结果查询：员工只看本人全部已发布月份，进行中的不显示',()=>{
 const {s,person}=fixture(),rows=view(s,person('e1'),false).results;
 assert.deepEqual(rows.map(r=>[r.employeeId,r.month,r.status]),[['e1','2026-09','archived'],['e1','2026-10','published']]);
});
test('结果查询：主管看下属全部周期，HRBP看负责人员，CEO与管理员看全员',()=>{
 const {s,person}=fixture();
 assert.deepEqual(who(view(s,person('mgrA'),false)),['e1','e2','mgrA']);
 assert.deepEqual(who(view(s,person('hrbpA'),false)),['e1','e2','f1','mgrA']);
 const everyone=[...new Set(s.assessments.map(a=>a.employeeId))].sort();
 assert.deepEqual(who(view(s,person('ceo'),false)),everyone);assert.deepEqual(who(view(s,person('admin'),false)),everyone);
 assert.equal(view(s,person('mgrA'),false).results.filter(r=>r.employeeId==='e1').length,2);
});
test('结果查询：各大项统一为百分制，关闭的项目和独立模块不合成总分',()=>{
 assert.deepEqual(resultScores({finalScore:80,calculationSnapshot:{hrbpOkr:90,quality:75.5,collaboration:8.2}}),{total:80,work:90,quality:75.5,collaboration:82});
 assert.deepEqual(resultScores({finalScore:null,assessmentScope:'ratings_only',collaborationMode:'monthly',calculationSnapshot:{moduleScores:{quality:70,collaboration:88}}}),{total:null,work:null,quality:70,collaboration:88});
 const partial={collaborationMode:'monthly',assessmentScope:'hrbp_okr',moduleParticipation:{collaboration:false},finalScore:null,calculationSnapshot:{moduleScores:{quality:70,collaboration:null,okr:60}}};
 assert.deepEqual(resultScores(partial),{total:null,work:60,quality:70,collaboration:null});
});
test('导航：结果查询在我的绩效中，团队评分仍可从工作台进入；绩效报告对上级、HRBP、全员查看和管理员开放',()=>{
 const {s,person}=fixture();
 assert.deepEqual(workspaceAccess(s,person('e2')).pages,['mine']);
 const m=workspaceAccess(s,person('mgrA'));assert(m.pages.includes('mine'));assert(m.pages.includes('team'));assert(m.pages.includes('report'));assert(!m.pages.includes('org'));
 assert(workspaceAccess(s,person('ceo')).pages.includes('report'));assert(!workspaceAccess(s,person('ceo')).pages.includes('org'));
 const h=workspaceAccess(s,person('hrbpA'));assert(h.pages.includes('report'));assert(h.pages.includes('org'));
});
