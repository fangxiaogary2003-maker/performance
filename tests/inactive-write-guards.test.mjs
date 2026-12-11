import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate} from '../lib/performance.mjs';
import {newAssessment,FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {assessmentWorkflowEnabled} from '../lib/assessment-eligibility.mjs';
import {okrImportForms,importHrbpOkr} from '../lib/hrbp-okr-import.mjs';
import {monthlyFormSource,monthlyFormValues,monthlyFormCandidate,monthlyFormMutate} from '../lib/monthly-form.mjs';
import {returnForReassessment,returnToScorer,scorerReturnTargets} from '../lib/reassessment.mjs';
import {canPublishResult,publishingView} from '../lib/result-publishing.mjs';
import {performanceReports,buildReport} from '../lib/performance-report.mjs';

const at='2026-12-11T03:00:00.000Z';
const values=n=>Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,n]));
function fixture(){
 const s=emptyState(),person=(id,dept,roles=[],extra={})=>({id,name:id,dept,roles,active:true,...extra});
 s.people=[person('employee','研发',[],{managerId:'manager',hrbpId:'hrbp'}),person('other','研发',[],{managerId:'manager',hrbpId:'hrbp'}),person('manager','研发',['manager']),person('hrbp','人力',['hrbp']),person('admin','人力',['admin']),person('reviewer','销售')];
 s.cycles=[{id:'c11',month:'2026-11',due:'2026-12-07'}];
 for(const p of s.people.filter(p=>p.managerId))s.assessments.push(newAssessment(p,'c11',{assessmentScope:'hrbp_okr',qualitySelfReviewVersion:1}));
 const P=id=>s.people.find(p=>p.id===id),A=id=>s.assessments.find(a=>a.employeeId===id&&a.cycleId==='c11'),a=A('employee');
 a.monthlySubmission={id:'submitted',status:'submitted'};a.qualitySelfEvaluation={values:values(8),at};a.qualityEvaluations={manager:{values:values(8),actorId:'manager',at,comment:'原主管评分'}};a.qualityCases=Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,'']));
 a.hrbpOkrEvaluation={score:91,actorId:'hrbp',at,comment:'原OKR分数'};a.collaborationReviewerIds=['reviewer','other'];a.collaborationAssignmentVersion=1;a.monthlyCollaborationEvaluations={reviewer:{values:{},comment:'原协作记录'}};
 return {s,P,A,a};
}
function unchanged(s,operation){const before=structuredClone(s);assert.throws(operation,e=>e.status===409);assert.deepEqual(s,before,'拒绝时不能改动评分、历史、草稿、通知或审计');}
const targetUnavailable=[f=>f.P('employee').active=false,f=>f.P('employee').assessmentPaused=true,f=>f.s.rosterExclusions=[{cycleId:'c11',personId:'employee'}],f=>f.s.people=f.s.people.filter(p=>p.id!=='employee')];

test('停用、暂缓、移出名单或缺失账号均不进入OKR批量模板；混合导入整批拒绝',()=>{
 for(const change of targetUnavailable){
  const f=fixture();change(f);assert.deepEqual(okrImportForms(f.s,f.P('hrbp'),'c11').map(x=>x.employeeId),['other']);
  unchanged(f.s,()=>importHrbpOkr(f.s,f.P('hrbp'),{cycleId:'c11',items:[{id:f.A('other').id,score:87},{id:f.a.id,score:60}]},at));
  assert.equal(f.A('other').hrbpOkrEvaluation,undefined);assert.equal(f.a.hrbpOkrEvaluation.score,91);
 }
});

test('统一表单草稿及提交流程重新检查目标员工状态，旧表单版本不能继续写停用记录',()=>{
 for(const change of targetUnavailable){
  const f=fixture(),body={id:f.a.id,kind:'manager',source:monthlyFormSource(f.s,f.a,'manager'),form:{...monthlyFormValues(f.s,f.a,'manager'),values:values(9),comment:'新的主管评分'}};
  change(f);
  unchanged(f.s,()=>monthlyFormMutate(f.s,f.P('manager'),'saveMonthlyFormDraft',body,mutate));
  unchanged(f.s,()=>monthlyFormCandidate(f.s,f.P('manager'),body,mutate));
  unchanged(f.s,()=>monthlyFormMutate(f.s,f.P('manager'),'submitMonthlyForm',body,mutate));
 }
});

test('停用员工的整单退回和单评委退回均拒绝，原分数及待办历史完整保留',()=>{
 for(const change of targetUnavailable){
  const f=fixture();change(f);assert.deepEqual(scorerReturnTargets(f.s,f.a),[]);
  const body={id:f.a.id,submissionId:'submitted',reason:'旧页面退回'};
  unchanged(f.s,()=>returnForReassessment(f.s,f.P('hrbp'),f.a,body,at));
  unchanged(f.s,()=>returnToScorer(f.s,f.P('admin'),f.a,{...body,target:'manager'},at));
  unchanged(f.s,()=>returnToScorer(f.s,f.P('admin'),f.a,{...body,target:'collab:reviewer'},at));
 }
});

test('发布操作列表不含停用账号，已发布与已归档历史仍可在报表读取',()=>{
 const f=fixture();f.s.cycles.push({id:'c10',month:'2026-10'});
 for(const [id,status,score] of [['history-published','published',83],['history-archived','archived',84]])f.s.assessments.push({...structuredClone(f.a),id,cycleId:'c10',status,finalScore:score,grade:'合格',calculationSnapshot:{finalScore:score,quality:80,hrbpOkr:91,collaboration:8}});
 f.P('employee').active=false;const before=structuredClone(f.s),admin=f.P('admin');
 assert.equal(canPublishResult(f.s,admin,f.a),false);assert.equal(canPublishResult(f.s,f.P('hrbp'),f.a),false);
 const publishing=publishingView(f.s,admin,{blockers:()=>[],preview:()=>({finalScore:80,grade:'合格'})});
 assert.deepEqual(publishing.cycles.find(c=>c.cycleId==='c11').rows.map(r=>r.employeeId),['other']);
 assert(!publishing.cycles.some(c=>c.rows.some(r=>r.employeeId==='employee')),'发布操作页和待发邮件计数不含停用账号');
 const report=performanceReports(f.s,admin),rows=report.cycles.flatMap(c=>c.records);
 assert(!rows.some(r=>r.id===f.a.id));assert(rows.some(r=>r.id==='history-published'));assert(rows.some(r=>r.id==='history-archived'));
 const summary=buildReport(report,{from:'2026-10',to:'2026-11'});assert.equal(summary.published,2);assert.equal(summary.inProgress,1);assert.equal(summary.total.avg,83.5);
 assert.deepEqual(f.s,before,'只读筛选不能删除或重写考核记录');
});

test('恢复账号后原单重新可录入及提交，保留同一个考核单和历史数据',()=>{
 const f=fixture(),id=f.a.id,oldEvaluation=structuredClone(f.a.hrbpOkrEvaluation);f.P('employee').active=false;
 assert(!okrImportForms(f.s,f.P('hrbp'),'c11').some(x=>x.id===id));
 f.P('employee').active=true;assert(okrImportForms(f.s,f.P('hrbp'),'c11').some(x=>x.id===id));assert.deepEqual(f.a.hrbpOkrEvaluation,oldEvaluation);
 importHrbpOkr(f.s,f.P('hrbp'),{cycleId:'c11',items:[{id,score:88}]},at);assert.equal(f.a.id,id);assert.equal(f.a.hrbpOkrHistory.at(-1).score,91);
 const body={id,kind:'manager',source:monthlyFormSource(f.s,f.a,'manager'),form:{...monthlyFormValues(f.s,f.a,'manager'),values:values(9),comment:'恢复后继续保存'}};
 monthlyFormMutate(f.s,f.P('manager'),'saveMonthlyFormDraft',body,mutate);assert.equal(f.a.monthlyFormDrafts.manager.form.values.q1,9);
});

test('评分负责人停用不会把仍启用的员工从待发布或报表中隐藏',()=>{
 const f=fixture();f.P('manager').active=false;f.P('hrbp').active=false;f.P('reviewer').active=false;
 assert.equal(assessmentWorkflowEnabled(f.s,f.a),true);assert.equal(canPublishResult(f.s,f.P('admin'),f.a),true);
 const publishing=publishingView(f.s,f.P('admin'),{blockers:()=>['评分负责人待核对'],preview:()=>null});assert(publishing.cycles[0].rows.some(r=>r.id===f.a.id));
 const records=performanceReports(f.s,f.P('admin')).cycles[0].records;assert(records.some(r=>r.id===f.a.id));
});
