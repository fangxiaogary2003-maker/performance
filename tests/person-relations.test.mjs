import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,view,mutate} from '../lib/performance.mjs';
import {mergeDirectory,normalizedDirectory} from '../lib/feishu-directory.mjs';

function fixture(){
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const P=(id,name,dept,roles,extra={})=>({id,name,dept,roles,active:true,managerId:null,hrbpId:null,hrdId:null,feishuOpenId:'ou_'+id,...extra});
 s.people=[
  P('admin','管理员','人力资源部',['admin']),P('ceo','总经理','总经办',[]),
  P('hrbpA','HRBP甲','人力资源部',['hrbp'],{managerId:'ceo'}),P('hrbpB','HRBP乙','人力资源部',['hrbp'],{managerId:'ceo'}),
  P('mgrA','研发主管','研发中心',['manager'],{managerId:'ceo',hrbpId:'hrbpA'}),P('mgrC','测试主管','研发中心',['manager'],{managerId:'ceo',hrbpId:'hrbpA'}),
  P('e1','员工一','研发中心',[],{managerId:'mgrA',hrbpId:'hrbpA'}),P('f1','财务一','财务部',[],{managerId:'ceo',hrbpId:'hrbpB'})
 ];
 const person=id=>s.people.find(p=>p.id===id);
 s.cycles=[{id:'c11',month:'2026-11',due:'2026-12-07'}];
 mutate(s,person('admin'),'enrollCycle',{cycleId:'c11'});
 const form=id=>s.assessments.find(a=>a.cycleId==='c11'&&a.employeeId===id);
 return {s,person,form};
}

test('HRBP可调整所负责员工的直属上级（HRBP不在此调整），本期未发布考核单同步并保留原评分',()=>{
 const {s,person,form}=fixture();const a=form('e1');
 a.qualityEvaluations={manager:{scores:{a:5},actorId:'mgrA'},hrbp:{scores:{a:4},actorId:'hrbpA'}};a.hrbpOkrEvaluation={score:88,comment:'',actorId:'hrbpA',at:'x'};
 mutate(s,person('hrbpA'),'setPersonRelations',{personId:'e1',managerId:'mgrC',hrbpId:'hrbpB',reason:'组织调整'});
 const p=person('e1');
 assert.equal(p.managerId,'mgrC');assert.equal(p.managerAssignmentSource,'manual');assert.equal(p.hrbpId,'hrbpA');
 assert.equal(a.managerId,'mgrC');assert.equal(a.hrbpId,'hrbpA');assert.equal(a.managerSource,'manual');
 // The manager's score moves to history; the HRBP's own scores stay.
 assert.equal(a.qualityEvaluations.manager,undefined);assert.equal(a.qualityEvaluations.hrbp.actorId,'hrbpA');assert.equal(a.hrbpOkrEvaluation.score,88);
 assert.equal(a.qualityEvaluationHistory.length,1);assert.equal(a.managerBindingHistory.at(-1).oldManagerId,'mgrA');
 assert.equal(p.relationHistory.length,1);
 assert(view(s,person('mgrC'),false).assessments.some(x=>x.id===a.id));
 assert(!view(s,person('hrbpB'),false).assessments.some(x=>x.id===a.id));
});

test('权限：非负责HRBP、主管、本人不能调整；必须填写原因；不能设本人为上级',()=>{
 const {s,person}=fixture();
 const body={personId:'e1',managerId:'mgrC',hrbpId:'hrbpA',reason:'调整'};
 assert.throws(()=>mutate(s,person('hrbpB'),'setPersonRelations',body),/仅管理员或该员工当前的HRBP/);
 assert.throws(()=>mutate(s,person('mgrA'),'setPersonRelations',body),/仅管理员或该员工当前的HRBP/);
 assert.throws(()=>mutate(s,person('e1'),'setPersonRelations',body),/不能调整本人/);
 assert.throws(()=>mutate(s,person('hrbpA'),'setPersonRelations',{...body,reason:' '}),/调整原因/);
 assert.throws(()=>mutate(s,person('admin'),'setPersonRelations',{...body,managerId:'e1'}),/不能将员工本人设为直属上级/);
  mutate(s,person('admin'),'setPersonRelations',body);assert.equal(person('e1').managerId,'mgrC');
 assert.throws(()=>mutate(s,person('admin'),'setPersonRelations',{...body,reason:'重复'}),/没有变化/);
});

test('已发布的考核单不随调整改变',()=>{
 const {s,person,form}=fixture();const a=form('e1');a.status='published';
 mutate(s,person('admin'),'setPersonRelations',{personId:'e1',managerId:'mgrC',hrbpId:'hrbpA',reason:'调整'});
 assert.equal(a.managerId,'mgrA');assert.equal(person('e1').managerId,'mgrC');
});

test('手动指定的直属上级不被飞书通讯录同步覆盖，改回“跟随飞书”后恢复同步',()=>{
 const {s,person,form}=fixture();
 mutate(s,person('admin'),'setPersonRelations',{personId:'e1',managerId:'mgrC',hrbpId:'hrbpA',reason:'调整'});
 const contacts=s.people.map(p=>({openId:p.feishuOpenId,name:p.name,dept:p.dept,active:true,leaderOpenId:p.id==='e1'?'ou_mgrA':(s.people.find(x=>x.id===p.managerId)?.feishuOpenId||null)}));
 mergeDirectory(s,contacts);assert.equal(person('e1').managerId,'mgrC');
 mutate(s,person('admin'),'setPersonRelations',{personId:'e1',managerFollowFeishu:true,hrbpId:'hrbpA',reason:'恢复跟随飞书'});
 assert.equal(person('e1').managerAssignmentSource,'feishu');assert.notEqual(form('e1').managerSource,'manual');
 mergeDirectory(s,contacts);assert.equal(person('e1').managerId,'mgrA');
});

test('管理员在人员维护中修改上级：标记为手动，未发布考核单同步改到新上级；HRBP仍以架构管理为准',()=>{
 const {s,person,form}=fixture();const p=person('e1');
 p.departmentId='rd';p.departmentPathIds=['rd'];
 mutate(s,person('admin'),'savePerson',{personId:'e1',name:p.name,dept:p.dept,roles:[],managerId:'mgrC',hrbpId:'hrbpB',active:true});
 assert.equal(p.managerAssignmentSource,'manual');assert.equal(p.hrbpId,'hrbpA');assert.equal(form('e1').managerId,'mgrC');assert.equal(form('e1').hrbpId,'hrbpA');
 assert.equal(form('e1').managerBindingHistory.at(-1).oldManagerId,'mgrA');assert.equal(form('e1').managerBindingHistory.at(-1).source,'person_profile');
});

test('名单视图提供调整权限与候选人',()=>{
 const {s,person}=fixture();
 const hrbp=view(s,person('hrbpA'),false),row=hrbp.roster.find(r=>r.personId==='e1');
 assert.equal(row.canEditRelations,true);assert.equal(row.managerName,'研发主管');
 assert(hrbp.relationCandidates.hrbps.some(p=>p.id==='hrbpB'));
 assert.equal(view(s,person('e1'),false).relationCandidates,null);
});

test('飞书通讯录改了直属上级后，本期未发布考核单、进度与催办改为新上级；已一致的不改动',async()=>{
 const {s,person,form}=fixture();const {syncOutOfDateAssessments,relationsOutOfSync}=await import('../lib/person-relations.mjs');const {cycleProgress}=await import('../lib/cycle-progress.mjs');
 const a=form('e1');a.qualityEvaluations={manager:{scores:{a:5},actorId:'mgrA'}};
 // The directory sync only rewrites the person record (as mergeDirectory does): 研发主管 → 测试主管.
 const users=s.people.map(p=>({open_id:p.feishuOpenId,name:p.name,leader_user_id:p.id==='e1'?'ou_mgrC':(p.managerId?'ou_'+p.managerId:undefined),department_ids:['od']}));
 mergeDirectory(s,normalizedDirectory({departments:[{open_department_id:'od',name:'研发中心'}],users}));
 assert.equal(person('e1').managerId,'mgrC');assert.equal(a.managerId,'mgrA','directory merge alone leaves the form behind');assert(relationsOutOfSync(s,person('e1')));
 const changed=syncOutOfDateAssessments(s,person('admin'),'飞书通讯录同步：直属上级或HRBP已变更','2026-12-11T00:00:00Z','feishu_directory');
 assert.deepEqual(changed,[a.id]);assert.equal(a.managerId,'mgrC');assert.equal(a.managerBindingHistory.at(-1).source,'feishu_directory');assert.equal(a.managerBindingHistory.at(-1).oldManagerId,'mgrA');
 assert.equal(a.qualityEvaluations.manager,undefined,'old manager score kept in history only');assert.equal(a.qualityEvaluationHistory.at(-1).evaluations.manager.actorId,'mgrA');
 const ids=cycleProgress(s,'c11').rows.find(r=>r.id===a.id).pending.flatMap(p=>p.responsibleIds);assert(!ids.includes('mgrA'));
 assert.deepEqual(syncOutOfDateAssessments(s,person('admin'),'再次同步','2026-12-11T00:01:00Z','feishu_directory'),[],'nothing left to change');
 assert(!relationsOutOfSync(s,person('f1')));
});

test('人员管理保存资料：直属上级已改但考核单仍指向旧上级时，再次保存即可补正；已发布考核单不动',()=>{
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const P=(id,name,roles=[],extra={})=>({id,name,dept:'客服组',roles,active:true,managerId:'old',hrbpId:'h',hrdId:null,...extra});
 s.people=[P('admin','管理员',['admin'],{managerId:null,hrbpId:null,dept:'总经办'}),P('old','原主管',['manager'],{managerId:'admin'}),P('new','新主管',['manager'],{managerId:'admin'}),P('h','HRBP',['hrbp'],{managerId:'admin',hrbpId:null,dept:'人力'}),P('e','客服')];
 const admin=s.people[0];s.cycles=[{id:'c10',month:'2026-10',due:'2026-11-06'},{id:'c11',month:'2026-11',due:'2026-12-07'}];
 mutate(s,admin,'enrollCycle',{cycleId:'c10'});mutate(s,admin,'enrollCycle',{cycleId:'c11'});
 const form=c=>s.assessments.find(a=>a.cycleId===c&&a.employeeId==='e');form('c10').status='published';
 // Simulate data saved before this fix: the person record already says 新主管, the forms still say 原主管.
 s.people.find(p=>p.id==='e').managerId='new';
 const save=()=>mutate(s,admin,'savePerson',{personId:'e',name:'客服',dept:'客服组',roles:[],managerId:'new',hrbpId:'h',hrdId:'',active:true});
 save();
 assert.equal(form('c11').managerId,'new');assert.equal(form('c11').managerBindingHistory.at(-1).source,'person_profile');
 assert.equal(form('c10').managerId,'old','published form unchanged');
 const n=form('c11').managerBindingHistory.length;save();assert.equal(form('c11').managerBindingHistory.length,n,'no duplicate history when nothing changes');
});
