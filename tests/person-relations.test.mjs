import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,view,mutate} from '../lib/performance.mjs';
import {mergeDirectory} from '../lib/feishu-directory.mjs';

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

test('HRBP可调整所负责员工的直属上级与HRBP，本期未发布考核单同步并保留原评分',()=>{
 const {s,person,form}=fixture();const a=form('e1');
 a.qualityEvaluations={manager:{scores:{a:5},actorId:'mgrA'},hrbp:{scores:{a:4},actorId:'hrbpA'}};a.hrbpOkrEvaluation={score:88,comment:'',actorId:'hrbpA',at:'x'};
 mutate(s,person('hrbpA'),'setPersonRelations',{personId:'e1',managerId:'mgrC',hrbpId:'hrbpB',reason:'组织调整'});
 const p=person('e1');
 assert.equal(p.managerId,'mgrC');assert.equal(p.managerAssignmentSource,'manual');assert.equal(p.hrbpId,'hrbpB');assert.equal(p.hrbpAssignmentSource,'manual');
 assert.equal(a.managerId,'mgrC');assert.equal(a.hrbpId,'hrbpB');assert.equal(a.managerSource,'manual');
 assert.deepEqual(a.qualityEvaluations,{});assert.equal(a.hrbpOkrEvaluation,undefined);
 assert.equal(a.qualityEvaluationHistory.length,2);assert.equal(a.hrbpOkrHistory[0].score,88);
 assert.equal(a.managerBindingHistory.at(-1).oldManagerId,'mgrA');assert.equal(a.hrbpReassignmentHistory.at(-1).oldHrbpId,'hrbpA');
 assert.equal(p.relationHistory.length,1);
 // The new owners now see the form; the old HRBP no longer manages the person.
 assert(view(s,person('hrbpB'),false).assessments.some(x=>x.id===a.id));
 assert.throws(()=>mutate(s,person('hrbpA'),'setPersonRelations',{personId:'e1',managerId:'mgrA',hrbpId:'hrbpA',reason:'撤回'}),/仅管理员或该员工当前的HRBP/);
});

test('权限：非负责HRBP、主管、本人不能调整；必须填写原因；不能设本人为上级',()=>{
 const {s,person}=fixture();
 const body={personId:'e1',managerId:'mgrC',hrbpId:'hrbpA',reason:'调整'};
 assert.throws(()=>mutate(s,person('hrbpB'),'setPersonRelations',body),/仅管理员或该员工当前的HRBP/);
 assert.throws(()=>mutate(s,person('mgrA'),'setPersonRelations',body),/仅管理员或该员工当前的HRBP/);
 assert.throws(()=>mutate(s,person('e1'),'setPersonRelations',body),/不能调整本人/);
 assert.throws(()=>mutate(s,person('hrbpA'),'setPersonRelations',{...body,reason:' '}),/调整原因/);
 assert.throws(()=>mutate(s,person('admin'),'setPersonRelations',{...body,managerId:'e1'}),/不能将员工本人设为直属上级/);
 assert.throws(()=>mutate(s,person('admin'),'setPersonRelations',{...body,hrbpId:'mgrA'}),/HRBP不存在、已停用或没有HRBP角色/);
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

test('管理员在人员维护中修改上级：标记为手动，不改写既有考核单（需用“调整”同步当期）',()=>{
 const {s,person,form}=fixture();const p=person('e1');
 mutate(s,person('admin'),'savePerson',{personId:'e1',name:p.name,dept:p.dept,roles:[],managerId:'mgrC',hrbpId:'hrbpB',active:true});
 assert.equal(p.managerAssignmentSource,'manual');assert.equal(form('e1').managerId,'mgrA');assert.equal(form('e1').hrbpId,'hrbpA');
 // The explicit adjustment then moves the current form.
 mutate(s,person('admin'),'setPersonRelations',{personId:'e1',managerId:'mgrC',hrbpId:'hrbpB',reason:'同步当期'});
 assert.equal(form('e1').managerId,'mgrC');assert.equal(form('e1').hrbpId,'hrbpB');
});

test('名单视图提供调整权限与候选人',()=>{
 const {s,person}=fixture();
 const hrbp=view(s,person('hrbpA'),false),row=hrbp.roster.find(r=>r.personId==='e1');
 assert.equal(row.canEditRelations,true);assert.equal(row.managerName,'研发主管');
 assert(hrbp.relationCandidates.hrbps.some(p=>p.id==='hrbpB'));
 assert.equal(view(s,person('e1'),false).relationCandidates,null);
});
