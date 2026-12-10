import {ensure} from './errors.mjs';
import {formalMessageGate} from './formal-launch.mjs';
import {moduleEnabled} from './module-policy.mjs';
export function manualNudgePlan(s,u,cycleId,key,config,outbox=[],now=new Date()){
 ensure(u?.active&&u.roles.includes('admin'),'仅管理员可一键催促未提交员工',403);const cycle=s.cycles.find(c=>c.id===cycleId);ensure(cycle,'考核月份不存在',404);
 const pending=s.assessments.filter(a=>a.cycleId===cycleId&&a.status==='active'&&moduleEnabled(a,'quality')&&a.monthlySubmission?.status!=='submitted'&&s.people.some(p=>p.id===a.employeeId&&p.active&&!p.assessmentPaused));
 const eligible=[],skipped=[];
 for(const a of pending){const p=s.people.find(p=>p.id===a.employeeId),event={kind:'manual_nudge',cycleId,assessmentId:a.id,recipientId:p.id,month:cycle.month},gate=formalMessageGate(s,event,key,config,now),recent=[...outbox,...(s.notificationEvents||[])].some(e=>e.kind==='manual_nudge'&&(e.recipient_id||e.recipientId)===p.id&&(e.cycleId===cycleId||e.payload&&JSON.parse(e.payload).cycleId===cycleId)&&now-Date.parse(e.created_at||e.at)<30*60000);
  const reason=!p.feishuOpenId?'尚未绑定飞书账号':!config.workflowEnabled?'个人待办推送已关闭':!gate.eligible?'尚未到正式启用日期':recent?'30分钟内已催促，请稍后再试':null;
  (reason?skipped:eligible).push({assessmentId:a.id,employeeId:p.id,name:p.name,department:p.dept,...(reason?{reason}:{})});
 }
 return {cycleId,month:cycle.month,pending:pending.length,eligible,skipped,cooldownMinutes:30};
}

// One-click nudges for scorers: cross-department reviewers, or managers/HRBPs who still owe the quality (综合素质) score.
// Pending work comes from the same progress report the admin sees, one card per scorer listing their employees.
import {cycleProgress,cyclePendingFor} from './cycle-progress.mjs';
export const SCORING_NUDGES={
 collaboration:{kind:'manual_nudge_collab',steps:['monthly_collaboration','collaboration'],label:'跨部门评分'},
 quality:{kind:'manual_nudge_quality',steps:['manager_quality','hrbp_quality'],label:'综合素质评分'}
};
export const scoringNudgeKinds=Object.values(SCORING_NUDGES).map(x=>x.kind);
export function scoringNudgeItems(s,cycleId,recipientId,kind){
 const spec=Object.values(SCORING_NUDGES).find(x=>x.kind===kind);if(!spec)return [];
 return cyclePendingFor(cycleProgress(s,cycleId),recipientId).filter(p=>spec.steps.includes(p.key.split(':')[0]));
}
export function scoringNudgePlan(s,u,cycleId,key,config,outbox=[],now=new Date(),target='collaboration'){
 const spec=SCORING_NUDGES[target];ensure(spec,'催办类型无效',400);
 ensure(u?.active&&u.roles.includes('admin'),'仅管理员可一键催办'+spec.label,403);const cycle=s.cycles.find(c=>c.id===cycleId);ensure(cycle,'考核月份不存在',404);
 const report=cycleProgress(s,cycleId),byRecipient=new Map();
 for(const row of report?.rows||[])for(const p of row.pending)if(spec.steps.includes(p.key.split(':')[0]))for(const rid of p.responsibleIds){if(!rid)continue;if(!byRecipient.has(rid))byRecipient.set(rid,[]);byRecipient.get(rid).push({assessmentId:row.id,employee:row.name,step:p.label});}
 const eligible=[],skipped=[];
 for(const [rid,items] of byRecipient){const p=s.people.find(p=>p.id===rid);if(!p?.active){skipped.push({recipientId:rid,name:p?.name||'未知人员',department:p?.dept||'',items,reason:'评分人不存在或已停用'});continue;}
  const event={kind:spec.kind,cycleId,assessmentId:items[0].assessmentId,recipientId:rid,month:cycle.month},gate=formalMessageGate(s,event,key,config,now);
  const recent=[...outbox,...(s.notificationEvents||[])].some(e=>(e.kind===spec.kind)&&(e.recipient_id||e.recipientId)===rid&&(e.cycleId===cycleId||e.payload&&JSON.parse(e.payload).cycleId===cycleId)&&now-Date.parse(e.created_at||e.at)<30*60000);
  const reason=!p.feishuOpenId?'尚未绑定飞书账号':!config.workflowEnabled?'个人待办推送已关闭':!gate.eligible?'尚未到正式启用日期':recent?'30分钟内已催办，请稍后再试':null;
  (reason?skipped:eligible).push({recipientId:rid,name:p.name,department:p.dept,items,...(reason?{reason}:{})});}
 const sort=(a,b)=>String(a.department).localeCompare(String(b.department),'zh-CN')||a.name.localeCompare(b.name,'zh-CN');
 return {cycleId,month:cycle.month,target,label:spec.label,kind:spec.kind,pending:byRecipient.size,pendingForms:new Set([...byRecipient.values()].flat().map(i=>i.assessmentId)).size,eligible:eligible.sort(sort),skipped:skipped.sort(sort),cooldownMinutes:30};
}
