import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demoState,view,mutate,publishBlockers} from '../lib/performance.mjs';
import {assessmentWorkflowEnabled} from '../lib/assessment-eligibility.mjs';

function fixture(){const s=demoState(),admin=s.people.find(p=>p.id==='chen'),employee=s.people.find(p=>p.id==='lin'),a=s.assessments.find(a=>a.employeeId===employee.id);a.qualityCases={drive:'保留原填写内容'};return {s,admin,employee,a};}
test('停用员工未发布单及任务不进入默认API状态；历史名单摘要保留，账号恢复后原样返回',()=>{
 const {s,admin,employee,a}=fixture(),old=structuredClone(s);employee.active=false;const before=structuredClone(s),d=view(s,admin,false);
 assert(!d.assessments.some(a=>a.employeeId===employee.id&&a.status==='active'));
 assert(!d.tasks.some(t=>s.assessments.some(a=>a.id===t.assessmentId&&a.employeeId===employee.id)));
 assert(d.roster.some(r=>r.personId===employee.id&&r.active===false&&r.state==='included'));
 assert(d.assessments.some(a=>a.employeeId==='he'));assert.deepEqual(s,before);
 employee.active=true;assert.equal(view(s,admin,false).assessments.find(x=>x.id===a.id).qualityCases.drive,'保留原填写内容');assert.deepEqual(s,old);
});
test('停用员工已发布结果继续可读，未发布旧页面的评分、退回、发布请求拒绝且不改任何数据',()=>{
 const {s,admin,employee,a}=fixture(),published=s.assessments.find(x=>x.employeeId===employee.id&&x.id!==a.id);published.status='published';published.finalScore=88;employee.active=false;
 assert.equal(view(s,admin,false).assessments.find(x=>x.id===published.id).finalScore,88);
 for(const action of ['saveHrbpOkr','scoreQuality','saveQualityCases','saveMonthlyFormDraft','submitMonthlyForm','returnAssessment','clearScores','publish']){
  const before=structuredClone(s);assert.throws(()=>mutate(s,admin,action,{id:a.id,kind:'manager',score:99,reason:'旧页面请求'}),e=>e.status===409&&/账号已停用/.test(e.message));assert.deepEqual(s,before);
 }
 assert(publishBlockers(s,a).some(x=>x.includes('账号已停用')));
});
test('批量分派包含停用目标时整体拒绝，正常目标不先写入；仅负责人停用不隐藏正常员工',()=>{
 const {s,admin,employee,a}=fixture(),other=s.assessments.find(x=>x.employeeId==='he'&&x.cycleId===a.cycleId);employee.active=false;
 const before=structuredClone(s);assert.throws(()=>mutate(s,admin,'assignMonthlyCollaboration',{assessmentIds:[other.id,a.id],reviewerIds:['xu','zhou']}),/账号已停用/);assert.deepEqual(s,before);
 employee.active=true;s.people.find(p=>p.id===employee.managerId).active=false;assert.equal(assessmentWorkflowEnabled(s,a),true);assert(view(s,admin,false).assessments.some(x=>x.id===a.id));
});
