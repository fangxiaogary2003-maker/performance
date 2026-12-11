import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,view,mutate} from '../lib/performance.mjs';
import {workspaceAccess} from '../lib/workspace-access.mjs';
import {canReadFull} from '../lib/data-access.mjs';
import {workbench,taskScore,qualityScore,collaborationScore} from '../lib/workbench.mjs';
import {rosterExcluded} from '../lib/assessment-eligibility.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';

// Two departments, two HRBPs, a CEO-type viewer and an admin; all forms use HRBP-entered work-task scores.
function fixture(){
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const P=(id,name,dept,roles,extra={})=>({id,name,dept,roles,active:true,managerId:null,hrbpId:null,hrdId:null,...extra});
 s.people=[
  P('admin','管理员','人力资源部',['admin']),P('ceo','总经理','总经办',['viewer']),
  P('hrbpA','HRBP甲','人力资源部',['hrbp'],{managerId:'ceo'}),P('hrbpB','HRBP乙','人力资源部',['hrbp'],{managerId:'ceo'}),
  P('mgrA','研发主管','研发中心',['manager'],{managerId:'ceo',hrbpId:'hrbpA'}),P('e1','员工一','研发中心',[],{managerId:'mgrA',hrbpId:'hrbpA'}),P('e2','员工二','研发中心',[],{managerId:'mgrA',hrbpId:'hrbpA'}),
  P('mgrB','财务主管','财务部',['manager'],{managerId:'ceo',hrbpId:'hrbpB'}),P('f1','财务一','财务部',[],{managerId:'mgrB',hrbpId:'hrbpB'})
 ];
 const person=id=>s.people.find(p=>p.id===id);
 s.cycles=[{id:'c11',month:'2026-11',due:'2026-12-07'}];
 mutate(s,person('admin'),'enrollCycle',{cycleId:'c11'});
 const form=id=>s.assessments.find(a=>a.cycleId==='c11'&&a.employeeId===id);
 return {s,person,form};
}
const ids=(data)=>data.assessments.filter(a=>!a.reviewOnly).map(a=>a.employeeId).sort();

test('结果可见范围：员工本人、HRBP管辖、主管本部门及下级、CEO与管理员全员',()=>{
 const {s,person}=fixture();
 assert.deepEqual(ids(view(s,person('e1'),false)),['e1']);
 assert.deepEqual(ids(view(s,person('hrbpA'),false)),['e1','e2','mgrA']);
 assert.deepEqual(ids(view(s,person('hrbpB'),false)),['f1','mgrB']);
 assert.deepEqual(ids(view(s,person('mgrA'),false)),['e1','e2','mgrA']);
 assert.deepEqual(ids(view(s,person('mgrB'),false)),['f1','mgrB']);
 const everyone=s.assessments.map(a=>a.employeeId).sort();
 assert.deepEqual(ids(view(s,person('ceo'),false)),everyone);
 assert.deepEqual(ids(view(s,person('admin'),false)),everyone);
 // An employee never receives anyone else's people details or scores.
 const own=view(s,person('e1'),false);assert(own.people.every(p=>p.id==='e1'||!('managerId' in p)||p.id==='e1'));
});

test('全员结果查看角色只读：看得到全部考核，不能评分、录入、分派或发布',()=>{
 const {s,person,form}=fixture(),ceo=person('ceo');
 assert(s.assessments.every(a=>canReadFull(s,ceo,a)));
 const access=workspaceAccess(s,ceo);assert.equal(access.mode,'professional');assert.equal(access.defaultPage,'overview');assert(access.pages.includes('team'));
 for(const p of ['people','settings','reports','schemes','assign'])assert(!access.pages.includes(p),p);
 const a=form('e1'),source=view(s,ceo,false).assessments.find(x=>x.id===a.id);assert(source&&!source.reviewOnly);
 assert.throws(()=>mutate(s,ceo,'saveHrbpOkr',{id:a.id,score:90,source:'x'}),/仅本单HRBP/);
 assert.throws(()=>mutate(s,ceo,'publish',{id:a.id}),/管理员/);
 assert.throws(()=>mutate(s,ceo,'setRosterParticipation',{cycleId:'c11',personId:'e1',include:false,reason:'测试'}),/仅管理员或该员工的HRBP/);
});

test('管理员可在人员维护中授予全员结果查看角色，无效角色仍被拒绝',()=>{
 const {s,person}=fixture(),admin=person('admin'),ceo=person('ceo');
 mutate(s,admin,'savePerson',{personId:'hrbpB',name:'HRBP乙',dept:'人力资源部',managerId:'ceo',roles:['hrbp','viewer'],active:true});
 assert.deepEqual(person('hrbpB').roles,['hrbp','viewer']);
 assert.throws(()=>mutate(s,admin,'savePerson',{personId:'e1',name:'员工一',dept:'研发中心',managerId:'mgrA',hrbpId:'hrbpA',roles:['owner'],active:true}),/角色无效/);
 assert.deepEqual(ids(view(s,person('hrbpB'),false)),s.assessments.map(a=>a.employeeId).sort());
 assert(ceo.roles.includes('viewer'));
});

test('HRBP按周期维护本人负责人员名单：移出保留记录，重新纳入原样恢复',()=>{
 const {s,person,form}=fixture(),hrbp=person('hrbpA'),a=form('e1');
 a.hrbpOkrEvaluation={score:88,comment:'按季度目标',actorId:'hrbpA',at:'2026-12-01T00:00:00Z'};a.qualityCases={drive:'事例'};
 s.tasks.push({id:'legacy-task',assessmentId:a.id,title:'历史事项',versions:[],attachments:[],reviews:[]});
 const before=structuredClone(a);
 assert.throws(()=>mutate(s,hrbp,'setRosterParticipation',{cycleId:'c11',personId:'e1',include:false,reason:' '}),/原因/);
 mutate(s,hrbp,'setRosterParticipation',{cycleId:'c11',personId:'e1',include:false,reason:'本月长期病假'});
 assert(!form('e1'));assert(!s.tasks.some(t=>t.id==='legacy-task'));assert(rosterExcluded(s,'c11','e1'));
 assert.equal(s.audit.at(-1).action,'setRosterParticipation');
 // Re-running enrolment never brings a removed person back on its own.
 mutate(s,person('admin'),'enrollCycle',{cycleId:'c11'});assert(!form('e1'));
 // The stored record is never projected to the browser; only the roster summary is.
 const hv=view(s,hrbp,false),row=hv.roster.find(r=>r.cycleId==='c11'&&r.personId==='e1');
 assert.equal(row.state,'excluded');assert.equal(row.reason,'本月长期病假');assert.equal(row.keptRecord,true);assert.equal(row.canManage,true);
 assert(!JSON.stringify(hv).includes('按季度目标'));assert(!('rosterExclusions' in hv));
 assert(!view(s,person('e1'),false).roster);
 assert.throws(()=>mutate(s,hrbp,'setRosterParticipation',{cycleId:'c11',personId:'e1',include:false,reason:'重复'}),/已移出/);
 mutate(s,hrbp,'setRosterParticipation',{cycleId:'c11',personId:'e1',include:true});
 assert.deepEqual(form('e1'),before);assert(s.tasks.some(t=>t.id==='legacy-task'));assert(!rosterExcluded(s,'c11','e1'));
 assert.equal(view(s,hrbp,false).roster.find(r=>r.cycleId==='c11'&&r.personId==='e1').state,'included');
});

test('名单维护权限：只能维护自己负责的人员，不能调整本人；已发布结果不能移出；测试工作区禁止',()=>{
 const {s,person,form}=fixture(),hrbp=person('hrbpA'),admin=person('admin');
 assert.throws(()=>mutate(s,hrbp,'setRosterParticipation',{cycleId:'c11',personId:'f1',include:false,reason:'不属于我'}),/仅管理员或该员工的HRBP/);
 s.people.find(p=>p.id==='hrbpA').hrbpId='hrbpA';
 assert.throws(()=>mutate(s,hrbp,'setRosterParticipation',{cycleId:'c11',personId:'hrbpA',include:false,reason:'本人'}),/本人/);
 assert.deepEqual(view(s,hrbp,false).roster.filter(r=>r.cycleId==='c11').map(r=>r.personId).sort(),['e1','e2','mgrA']);
 form('e2').status='published';
 assert.throws(()=>mutate(s,admin,'setRosterParticipation',{cycleId:'c11',personId:'e2',include:false,reason:'已发布'}),/已发布/);
 mutate(s,admin,'setRosterParticipation',{cycleId:'c11',personId:'f1',include:false,reason:'管理员调整'});assert(!form('f1'));
 s.pilotWorkspace={id:'pilot-x'};
 assert.throws(()=>mutate(s,admin,'setRosterParticipation',{cycleId:'c11',personId:'f1',include:true}),/独立测试/);
 assert(!workspaceAccess(s,hrbp).pages.includes('people'));
});

test('新员工可由HRBP纳入本期；资料不全时说明原因且不建单',()=>{
 const {s,person,form}=fixture(),hrbp=person('hrbpA');
 s.people.push({id:'e3',name:'新员工',dept:'研发中心',roles:[],active:true,managerId:'mgrA',hrbpId:'hrbpA',hrdId:null});
 s.people.push({id:'e4',name:'待补员工',dept:'研发中心',roles:[],active:true,managerId:null,hrbpId:'hrbpA',hrdId:null});
 const roster=view(s,hrbp,false).roster.filter(r=>r.cycleId==='c11');
 assert.equal(roster.find(r=>r.personId==='e3').state,'absent');assert.equal(roster.find(r=>r.personId==='e3').issue,null);
 assert.equal(roster.find(r=>r.personId==='e4').issue,'缺少直属上级');
 mutate(s,hrbp,'setRosterParticipation',{cycleId:'c11',personId:'e3',include:true});
 const created=form('e3');assert(created);assert.equal(created.hrbpId,'hrbpA');assert.equal(created.managerId,'mgrA');assert.equal(created.assessmentScope,'hrbp_okr');assert.equal(created.collaborationMode,'monthly');
 assert.throws(()=>mutate(s,hrbp,'setRosterParticipation',{cycleId:'c11',personId:'e4',include:true}),/缺少直属上级/);assert(!form('e4'));
 assert.throws(()=>mutate(s,hrbp,'setRosterParticipation',{cycleId:'c11',personId:'e3',include:true}),/已在本期名单/);
});

test('停用账号保留已填内容和历史名单，但管理员和HRBP都不能从已保存记录重新纳入',()=>{
 for(const actorId of ['admin','hrbpA']){
  const {s,person,form}=fixture(),actor=person(actorId),a=form('e1');
  a.hrbpOkrEvaluation={score:88,actorId:'hrbpA',comment:'需保留的原始评分'};
  mutate(s,actor,'setRosterParticipation',{cycleId:'c11',personId:'e1',include:false,reason:'本期暂不考核'});
  person('e1').active=false;const before=structuredClone(s);
  assert.throws(()=>mutate(s,actor,'setRosterParticipation',{cycleId:'c11',personId:'e1',include:true}),e=>e.status===409&&/账号已停用/.test(e.message));
  assert.deepEqual(s,before);assert(!form('e1'));
  const row=view(s,actor,false).roster.find(r=>r.cycleId==='c11'&&r.personId==='e1');assert.equal(row.active,false);assert.equal(row.state,'excluded');assert.equal(row.keptRecord,true);
  person('e1').active=true;
  mutate(s,actor,'setRosterParticipation',{cycleId:'c11',personId:'e1',include:true});
  assert.equal(form('e1').hrbpOkrEvaluation.score,88);assert.equal(form('e1').id,a.id);
 }
});

test('停用已有考核的账号不会被删除数据，也不会在纳入请求中恢复账号',()=>{
 const {s,person,form}=fixture(),a=form('e1');a.qualityCases={drive:'当月已填写内容'};person('e1').active=false;
 const before=structuredClone(s),admin=person('admin');
 assert.throws(()=>mutate(s,admin,'setRosterParticipation',{cycleId:'c11',personId:'e1',include:true}),/账号已停用/);
 assert.deepEqual(s,before);assert.equal(person('e1').active,false);
 const row=view(s,admin,false).roster.find(r=>r.cycleId==='c11'&&r.personId==='e1');assert.equal(row.active,false);assert.equal(row.assessmentId,a.id);assert.equal(form('e1').qualityCases.drive,'当月已填写内容');
});

test('绩效考核工作台：主管看到下属三项评分，HRBP看到录入、分派、综合素质待办',()=>{
 const {s,person,form}=fixture(),values=Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,8]));
 const e1=form('e1'),e2=form('e2');
 e1.monthlySubmission={id:'sub1',status:'submitted'};e1.hrbpOkrEvaluation={score:92,actorId:'hrbpA',at:'2026-12-02T00:00:00Z'};e1.collaborationReviewerIds=['mgrB','f1'];
 e2.qualityEvaluations={manager:{values,actorId:'mgrA'}};e2.monthlySubmission={id:'sub2',status:'submitted'};
 const mgr=view(s,person('mgrA'),false),mw=workbench(mgr,mgr.user,'c11');
 assert.deepEqual(mw.subordinates.map(r=>r.a.employeeId).sort(),['e1','e2']);
 const r1=mw.subordinates.find(r=>r.a.employeeId==='e1'),r2=mw.subordinates.find(r=>r.a.employeeId==='e2');
 assert.equal(r1.task.state,'done');assert.equal(r1.task.score,92);assert.equal(r1.quality.state,'pending');assert.equal(r1.collaboration.state,'pending');
 assert.equal(r2.task.state,'pending');assert.equal(r2.quality.state,'done');assert.equal(r2.collaboration.state,'unassigned');
 assert.deepEqual(mw.managerQualityPending.map(r=>r.a.employeeId),['e1']);assert.equal(mw.own.employeeId,'mgrA');
 const hr=view(s,person('hrbpA'),false),hw=workbench(hr,hr.user,'c11');
 assert.deepEqual(hw.taskEntryPending.map(r=>r.a.employeeId).sort(),['e2','mgrA']);
 assert.deepEqual(hw.assignPending.map(r=>r.a.employeeId).sort(),['e2','mgrA']);
 assert.deepEqual(hw.hrbpQualityPending.map(r=>r.a.employeeId).sort(),['e1','e2']);
 assert.equal(hw.own,null);assert.equal(hw.ownTodo.stage,'none');
 // Cross-department reviewers see their pending reviews on the workbench.
 const f1=view(s,person('f1'),false);assert.deepEqual(workbench(f1,f1.user,'c11').crossReviews.map(a=>a.employeeId),['e1']);
});

test('工作台单元格状态覆盖关闭项目与无需HRBP评分的方案',()=>{
 const base={collaborationMode:'monthly',assessmentScope:'hrbp_okr',status:'active'};
 assert.equal(taskScore({...base,moduleParticipation:{okr:false}}).state,'closed');
 assert.equal(taskScore({...base,assessmentScope:'ratings_only'}).state,'na');
 assert.equal(qualityScore({...base,moduleParticipation:{quality:false}},'manager').state,'closed');
 assert.equal(qualityScore({...base,preview:{weights:{hrQuality:0}}},'hrbp').state,'na');
 assert.equal(qualityScore({...base,monthlySubmission:{status:'returned'}},'manager').state,'waiting');
 assert.equal(collaborationScore({...base,moduleParticipation:{collaboration:false}}).state,'closed');
 assert.equal(collaborationScore({...base,collaborationReviewerIds:['a','b'],preview:{collaboration:8.5}}).score,85);
});
