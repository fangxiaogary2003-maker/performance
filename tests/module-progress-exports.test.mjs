import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {emptyState,demoState,mutate} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {cycleProgress,cyclePendingFor,cycleReportSheets} from '../lib/cycle-progress.mjs';
import {cycleReporting} from '../local/cycle-reporting.mjs';
import {manualNudgePlan} from '../lib/manual-nudges.mjs';
import {employeeTodo} from '../lib/employee-todos.mjs';
import {formSheets,formPdfLines} from '../lib/form-export.mjs';
import {personalReportSheets} from '../lib/personal-report.mjs';
import {workbookBytes,pdfBytes} from '../lib/exports.mjs';
const all={quality:true,collaboration:true,okr:true};
function fixture(){
 const s=emptyState();s.people=demoState().people;for(const p of s.people)p.feishuOpenId='ou_'+p.id;
 const [e,m,h]=s.people;enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);
 mutate(s,h,'openCycle',{month:'2026-11'});const c=s.cycles[0],a=s.assessments.find(a=>a.employeeId===e.id);s.assessments=[a];
 mutate(s,h,'saveFormRule',{name:'本地测试批准规则',approvalReference:'仅自动测试',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 mutate(s,h,'bindRule',{cycleId:c.id,ruleId:s.rules.at(-1).id});mutate(s,h,'confirmCalendar',{cycleId:c.id});
 const set=modules=>mutate(s,h,'setAssessmentModules',{id:a.id,modules,reason:'本地测试单月范围',expectedVersion:a.moduleParticipationVersion||0});
 return {s,e,m,h,c,a,set};
}
const ownRow=f=>cycleProgress(f.s,f.c.id).rows.find(r=>r.id===f.a.id);
const archive=f=>{mutate(f.s,f.h,'publish',{id:f.a.id});mutate(f.s,f.h,'archive',{id:f.a.id});return f.s.archives.at(-1);};

test('关闭核心素质与跨部门后只催HRBP录入OKR，不催员工或主管；全部关闭仅待管理员发布',()=>{
 const f=fixture();f.set({...all,quality:false,collaboration:false});
 assert.deepEqual(ownRow(f).pending.map(p=>p.key),['hrbp_okr']);assert.equal(cyclePendingFor(cycleProgress(f.s,f.c.id),f.e.id).length,0);
 const plan=manualNudgePlan(f.s,f.h,f.c.id,'company',{workflowEnabled:true},[],new Date('2026-12-03T01:00:00Z'));assert.equal(plan.pending,0);
 const db=new DatabaseSync(':memory:');try{
  const reporting=cycleReporting(db,{clock:()=>new Date('2026-12-03T01:00:00Z')});
  assert.deepEqual(reporting.scheduled(f.s).map(e=>e.recipientId),[f.h.id]);
  f.set({quality:false,collaboration:false,okr:false});
  assert.deepEqual(ownRow(f).pending.map(p=>p.key),['publish']);assert.equal(ownRow(f).score,null);assert.equal(reporting.scheduled(f.s).length,0);
  assert.equal(employeeTodo(f.a,[],f.e).stage,'exempt');
  archive(f);assert.equal(cycleProgress(f.s,f.c.id).allPublished,true);assert.equal(reporting.scheduled(f.s).length,0);
 }finally{db.close();}
});

test('关闭本人项目不消除其给其他员工评分的定时待办',()=>{
 const f=fixture();f.set({quality:false,collaboration:false,okr:false});
 const other=structuredClone(f.a);Object.assign(other,{id:'other-assessment',employeeId:'xu',employeeName:'许航',department:'研发工程部',moduleParticipation:{quality:false,collaboration:true,okr:false},moduleParticipationVersion:1,moduleWorkflowId:'independent-cross',collaborationStartedByExemption:true,collaborationReviewerIds:[f.e.id,'he'],collaborationAssignmentVersion:1,monthlyCollaborationEvaluations:{}});f.s.assessments.push(other);
 const pending=cyclePendingFor(cycleProgress(f.s,f.c.id),f.e.id);assert.equal(pending.length,1);assert.equal(pending[0].assessmentId,other.id);assert.equal(pending[0].key,'monthly_collaboration');
 const db=new DatabaseSync(':memory:');try{const reporting=cycleReporting(db,{clock:()=>new Date('2026-12-03T01:00:00Z')});assert(reporting.scheduled(f.s).some(e=>e.recipientId===f.e.id));}finally{db.close();}
});

test('部分项目导出区别未评、真实0分和本月关闭，个人汇总只读取不可变发布快照',()=>{
 const f=fixture();f.a.qualityCases={q1:'保留但不计分的旧说明'};f.set({...all,quality:false,collaboration:false});
 let row=cycleReportSheets(cycleProgress(f.s,f.c.id))[0][1][1];assert.equal(row[5],'暂不合成总分');assert.equal(row[8],'未评');assert.equal(row[9],'本月关闭');assert.equal(row[11],'本月关闭');
 mutate(f.s,f.h,'saveHrbpOkr',{id:f.a.id,source:hrbpOkrSource(f.s,f.a),score:0,comment:'真实零分'});
 const ar=archive(f),before=structuredClone(ar),sheets=personalReportSheets(ar);row=sheets[0][1][1];
 assert.equal(row[8],0);assert.equal(row[5],'暂不合成总分');assert.equal(row[9],'本月关闭');assert.equal(row[11],'本月关闭');
 assert.equal(sheets[0][1].length,2);assert.equal(sheets[0][1][0].length,16);assert(!JSON.stringify(sheets).includes('保留但不计分的旧说明'));
 assert(formSheets(ar).some(([name])=>name==='HRBP直接录入OKR'));assert(!formSheets(ar).some(([name])=>name==='核心素质六项'));
 assert(formPdfLines(ar).includes('OKR：0 / 100'));assert.equal(new TextDecoder().decode(workbookBytes(ar)).includes('本月关闭'),true);assert.deepEqual(ar,before);
});

test('免考档案与PDF明确显示本月免考，不能生成null分或零分总成绩',()=>{
 const f=fixture();f.set({quality:false,collaboration:false,okr:false});const ar=archive(f),sheets=personalReportSheets(ar);
 assert.equal(sheets[0][1][1][5],'本月免考');assert.equal(ar.score,null);assert.equal(ar.snapshot.assessment.grade,null);
 for(const index of [8,9,11])assert.equal(sheets[0][1][1][index],'本月关闭');
 assert(formPdfLines(ar).some(line=>line.includes('本月免考')));
 const bytes=new TextDecoder().decode(pdfBytes(ar)),hex=text=>Array.from(text).map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
 assert(bytes.includes(hex('本月免考')));assert(!bytes.includes(hex('最终得分：null')));assert(!bytes.includes(hex('最终得分：0')));
});

test('本月免考人员不列入考核进度与人数统计，但仍保留在结果导出中',()=>{
 const f=fixture();f.set({quality:false,collaboration:false,okr:false});
 const report=cycleProgress(f.s,f.c.id),row=report.rows.find(r=>r.id===f.a.id);
 assert.equal(row.participationStatus,'本月免考');
 assert.equal(report.counts.exempt,1);assert.equal(report.counts.total,report.rows.length-1);assert.equal(report.counts.unfinished,report.rows.filter(r=>!r.published&&r.participationStatus!=='本月免考').length);
 const sheets=cycleReportSheets(report),pendingSheet=sheets.find(([n])=>n==='流程未完成清单')[1];
 assert(!pendingSheet.some(r=>r.includes(row.name)&&r.some(c=>String(c).includes('待管理员发布'))),'免考 not in the unfinished list');
});
