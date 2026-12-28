import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workbench,selectedTeamAssessment,withoutSelf} from '../lib/workbench.mjs';
import {monthlyAssessmentsToRate} from '../lib/monthly-collaboration.mjs';

function fixture(){
 const hrbp={id:'hrbp',name:'负责HRBP',dept:'人力资源部',active:true,roles:['hrbp']},manager={id:'manager',name:'直属主管',dept:'业务中心',active:true,roles:['manager']},reviewer={id:'reviewer',name:'异部门评分人',dept:'研发中心',active:true,roles:[]};
 const people=[hrbp,manager,reviewer],assessments=[];
 const add=(id,person={},form={})=>{people.push({id,name:id,dept:'业务中心',active:true,roles:[],managerId:manager.id,hrbpId:hrbp.id,...person});const a={id:'a-'+id,cycleId:'c11',employeeId:id,employeeName:id,department:'业务中心',managerId:manager.id,hrbpId:hrbp.id,status:'active',assessmentScope:'hrbp_okr',collaborationMode:'monthly',monthlySubmission:{id:'submission-'+id,status:'submitted'},collaborationAssignmentVersion:1,collaborationReviewerIds:[],qualityEvaluations:{},preview:{managerQuality:null,hrQuality:null},...form};assessments.push(a);return a;};
 add('在用员工');add('停用员工',{active:false});add('暂缓员工',{assessmentPaused:true});add('本期移出员工');
 add('停用已发布',{active:false},{status:'published',hrbpOkrEvaluation:{score:77,actorId:'hrbp'}});add('停用已归档',{active:false},{status:'archived',hrbpOkrEvaluation:{score:80,actorId:'hrbp'}});
 const cross=add('在用跨评员工',{}, {collaborationReviewerIds:['reviewer','manager']});add('停用跨评员工',{active:false},{collaborationReviewerIds:['reviewer','manager']});
 const s={people,assessments,tasks:[],cycles:[{id:'c11',month:'2026-11'}],rosterExclusions:[{cycleId:'c11',personId:'本期移出员工'}]};
 return {s,hrbp,manager,reviewer,cross,add};
}
const ids=rows=>rows.map(r=>(r.a||r).employeeId).sort();

test('工作台全部当前待办与计数统一排除停用、暂缓、移出本期的员工，已发布归档的停用人员不混入当前操作页且原记录保留',()=>{
 const {s,hrbp,manager}=fixture(),before=structuredClone(s),hw=workbench(s,hrbp,'c11'),mw=workbench(s,manager,'c11');
 for(const rows of [hw.taskEntryPending,hw.hrbpQualityPending,mw.managerQualityPending])assert.deepEqual(ids(rows),['在用员工','在用跨评员工'].sort());
 assert.deepEqual(ids(hw.assignPending),['在用员工']);
 assert.deepEqual(ids(hw.hrbpPeople),['在用员工','在用跨评员工'].sort());
 assert(s.assessments.some(a=>a.employeeId==='停用已发布'&&a.status==='published'));assert(s.assessments.some(a=>a.employeeId==='停用已归档'&&a.status==='archived'));
 assert.deepEqual(s,before,'读取待办不能删除或改写原始考核数据');
});

test('待我跨部门评分按目标员工状态过滤，停用后消失、恢复后同一考核单继续且原记录不变',()=>{
 const {s,reviewer,cross}=fixture(),before=structuredClone(cross);
 assert.deepEqual(ids(monthlyAssessmentsToRate(s,reviewer,'c11')),['在用跨评员工']);
 assert.deepEqual(ids(workbench(s,reviewer,'c11').crossReviews),['在用跨评员工']);
 s.people.find(p=>p.id===cross.employeeId).active=false;assert.deepEqual(monthlyAssessmentsToRate(s,reviewer,'c11'),[]);
 s.people.find(p=>p.id===cross.employeeId).active=true;assert.deepEqual(ids(monthlyAssessmentsToRate(s,reviewer,'c11')),['在用跨评员工']);assert.deepEqual(cross,before);
});

test('仅主管或评分人停用不能隐藏正常员工，自己的暂缓单仍提供暂缓提示',()=>{
 const {s,hrbp,manager}=fixture();manager.active=false;
 assert(ids(workbench(s,hrbp,'c11').hrbpPeople).includes('在用员工'));
 const p=s.people.find(p=>p.id==='暂缓员工'),own=workbench(s,p,'c11');assert.equal(own.own.employeeId,p.id);assert.equal(own.ownTodo.stage,'paused');
});

test('缺少员工资料的旧响应不形成可操作待办，其他月份和只读评审投影也不进入工作台',()=>{
 const {s,hrbp,add}=fixture();const removed=add('资料已删除');s.people=s.people.filter(p=>p.id!==removed.employeeId);add('其他月份',{}, {cycleId:'c12'});add('跨评只读',{}, {reviewOnly:true});
 const w=workbench(s,hrbp,'c11');assert(!ids(w.taskEntryPending).some(id=>['资料已删除','其他月份','跨评只读'].includes(id)));
});

test('失效的团队选择绝不回落其他员工；显式已发布历史只读详情保留而不加入当前名单',()=>{
 const {s,hrbp}=fixture(),current=workbench(s,hrbp,'c11').hrbpPeople.map(r=>r.a);
 assert.equal(selectedTeamAssessment(s,'c11','a-停用员工',current),null);
 assert.equal(selectedTeamAssessment(s,'c11','missing-record',current),null);
 assert.equal(selectedTeamAssessment(s,'c12','a-在用员工',current),null);
 assert.equal(selectedTeamAssessment(s,'c11','',current)?.id,current[0].id);
 const old=selectedTeamAssessment(s,'c11','a-停用已发布',current);assert.equal(old.status,'published');assert(!current.some(a=>a.id===old.id));
 const before=structuredClone(s);selectedTeamAssessment(s,'c11',old.id,current);assert.deepEqual(s,before);
});

test('团队评分名单不列本人：上级、HRBP、管理员相同；授权本人兼任HRBP的保留',()=>{
 const {s,hrbp,manager,add}=fixture(),own=add('manager',{},{employeeId:'manager',managerId:'boss'}),self=add('hrbp',{},{employeeId:'hrbp',managerId:'boss'}),rows=s.assessments;
 const names=u=>withoutSelf(rows,u).map(a=>a.id);
 assert(!names(manager).includes(own.id));assert(names(manager).includes(self.id));assert.equal(names(manager).length,rows.length-1);
 assert(!names(hrbp).includes(self.id));assert(!withoutSelf(rows,{...manager,roles:['admin']}).some(a=>a.id===own.id));
 self.hrbpSelfReviewAuthorized=true;assert(names(hrbp).includes(self.id));
});
