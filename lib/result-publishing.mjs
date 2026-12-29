import {round2} from './rounding.mjs';
import {isHrbpOf} from './hrbp-of.mjs';
import {isQuarter,isRegular,formPeriod} from './assess-kind.mjs';
import {ADJUST_LABEL,adjustPoints} from './score-adjust.mjs';
import {externalOkrExport} from './external-okr.mjs';
// Publishing results from the workbench: who may publish, the per-person publish list, and the result email.
import {resultScores} from './result-history.mjs';
import {assessmentWorkflowEnabled} from './assessment-eligibility.mjs';

export const MAIL_STATUS={sent:'已发送',failed:'发送失败',no_email:'无邮箱',not_authorized:'未授权邮箱',disabled:'账号已停用',demo:'演示未发送',pilot:'试跑不发送'};

// 确认并发布由该员工的HRBP完成（任何一位负责的HRBP都可以，本人除外），管理员可以代办；直属上级只评分，不发布。
export const isFormHrbp=(u,a)=>!!u?.roles?.includes('hrbp')&&!!a?.hrbpId&&isHrbpOf(u,a);
export function canPublishResult(s,u,a){
 if(!a||!u)return false;
 if(a.status==='active'&&!assessmentWorkflowEnabled(s,a))return false;
 if(u.roles?.includes('admin'))return true;
 if(s.pilotWorkspace)return false;
 return a.employeeId!==u.id&&isFormHrbp(u,a);
}
const accountEnabled=(s,a)=>s.people?.some(p=>p.id===a.employeeId&&p.active===true);
export const resultPublisher=(s,u)=>s.assessments.some(a=>a.status!=='archived'&&accountEnabled(s,a)&&canPublishResult(s,u,a));

// Per-cycle list of the people this user may publish, with readiness, scores and email status.
export function publishingView(s,u,{blockers,preview,typeMismatches=()=>[]}){
 if(!resultPublisher(s,u))return null;
 const cycles=[...s.cycles].sort((a,b)=>b.month.localeCompare(a.month)||Number(!!b.regular)-Number(!!a.regular));
 const out=[];
 for(const c of cycles){
  const forms=s.assessments.filter(a=>a.cycleId===c.id&&a.status!=='archived'&&accountEnabled(s,a)&&canPublishResult(s,u,a));
  if(!forms.length)continue;
  const rows=forms.map(a=>{
   const p=s.people.find(x=>x.id===a.employeeId),active=a.status==='active';
   const why=active?blockers(s,a):[];const pv=active&&!why.length?preview(s,a):null;
   const scores=active?(pv?resultScores({...a,calculationSnapshot:pv,finalScore:pv.finalScore}):null):resultScores(a);
   return {id:a.id,employeeId:a.employeeId,direct:a.managerId===u.id,hrbp:isFormHrbp(u,a),name:a.employeeName,department:p?.departmentPath||a.departmentPath||a.department||p?.dept||'',status:a.status,kind:a.kind,quarter:a.quarter,
    ready:active&&!why.length,blockers:why,
    total:active?(pv?.finalScore??null):scores.total,grade:active?(pv?.grade||''):(a.grade||a.calculationSnapshot?.grade||''),scores,
    publishedAt:a.publishedAt||null,publishedByName:s.people.find(x=>x.id===a.publishedBy)?.name||'',
    email:p?.email||'',mail:a.resultMail||null,viewedAt:a.resultViewedAt||null};
  }).sort((x,y)=>x.department.localeCompare(y.department,'zh-CN')||x.name.localeCompare(y.name,'zh-CN'));
  out.push({cycleId:c.id,month:c.month,...(c.regular?{regular:true}:{}),rows});
  if(out.length>=8)break;
 }
 return {cycles:out,typeMismatches:u.roles?.includes('admin')&&!s.pilotWorkspace?typeMismatches():[]};
}

const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const fmt=v=>typeof v==='number'?String(round2(v)):'—';
// The full-detail result email sent to the employee from the publisher's Feishu mailbox.
export function resultMailContent(s,a,{base='',publisher}={}){
 const cycleMonth=s.cycles.find(c=>c.id===a.cycleId)?.month||'',month=formPeriod(a,cycleMonth);const sc=resultScores(a),grade=a.grade||a.calculationSnapshot?.grade||'—';
 const items=[['总分',fmt(sc.total)],['等级',grade],['工作任务（OKR）',fmt(sc.work)],[isQuarter(a)?'价值观（综合素质）':'综合素质',fmt(sc.quality)],['跨部门评分',fmt(sc.collaboration)],...(isQuarter(a)?[['公司季度利润',fmt(sc.profit)],['人才建设',fmt(sc.talent)]]:[]),...(a.scoreAdjust&&a.calculationSnapshot?.adjust?a.scoreAdjust.items.map(i=>[ADJUST_LABEL[i.kind]+'项',adjustPoints(i)+'（'+i.reason+'）']):[])];
 const comments=[['直属上级评语',a.qualityEvaluations?.manager?.comment],['人才建设评语（直属上级）',a.talentEvaluations?.manager?.comment],['人才建设评语（HRBP）',a.talentEvaluations?.hrbp?.comment],['HRBP评语',a.qualityEvaluations?.hrbp?.comment],['OKR评分说明',a.externalOkr?externalOkrExport(a)?.comment:a.hrbpOkrEvaluation?.comment],['等级说明',a.gradeReason]]
  .filter(([,v])=>typeof v==='string'&&v.trim()).map(([k,v])=>[k,v.trim()]);
 let link='';if(base){const url=new URL(base);url.pathname=url.pathname.replace(/\/+$/,'')+'/';url.searchParams.set('page','mine');if(cycleMonth)url.searchParams.set('month',cycleMonth);url.searchParams.set('sheet',a.id);link=url.href;}
 const subject=`【绩效结果】${month}${isRegular(a)?'':' 绩效考核'}结果 · ${a.employeeName}`;
 const text=[`${a.employeeName}，你好：`,`你的 ${month}${isRegular(a)?'':' 绩效考核'}结果已发布。`,...items.map(([k,v])=>`${k}：${v}`),...comments.map(([k,v])=>`${k}：${v}`),
  link?`查看本月绩效考核表：${link}`:'',`发布人：${publisher||''}`,'本邮件由绩效系统发出，结果同时可在绩效系统“我的绩效”中查看。'].filter(Boolean).join('\n');
 const html=`<div style="font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;color:#1f2d26;font-size:14px;line-height:1.7">
<p>${esc(a.employeeName)}，你好：</p><p>你的 <b>${esc(month)}</b>${isRegular(a)?'':' 绩效考核'}结果已发布。</p>
<table style="border-collapse:collapse;min-width:320px">${items.map(([k,v])=>`<tr><td style="border:1px solid #d7e3dc;padding:6px 12px;background:#f6faf8">${esc(k)}</td><td style="border:1px solid #d7e3dc;padding:6px 12px"><b>${esc(v)}</b></td></tr>`).join('')}</table>
${comments.map(([k,v])=>`<p><b>${esc(k)}：</b>${esc(v).replace(/\n/g,'<br>')}</p>`).join('')}
${link?`<p><a href="${esc(link)}">查看本月绩效考核表</a>（考核内容与打分明细，可下载 Excel）</p>`:''}
<p style="color:#6b7f72;font-size:12px">发布人：${esc(publisher||'')}。本邮件由绩效系统发出，结果同时可在绩效系统“我的绩效”中查看。</p></div>`;
 return {subject,text,html};
}

// A test email the publisher sends to their own mailbox to check that Feishu mail works; it contains no one's result.
export function testMailContent({base='',publisher='',at=new Date()}={}){
 const when=at.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
 const subject='【绩效系统】飞书邮箱测试邮件';
 const lines=[`${publisher}，你好：`,'这是一封由绩效系统发出的测试邮件，用于确认“发布考核结果”可以通过你的飞书邮箱正常发信。','本邮件不包含任何员工的考核结果，无需回复。',`发送时间：${when}`,base?`绩效系统：${base}`:''].filter(Boolean);
 const html=`<div style="font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;color:#1f2d26;font-size:14px;line-height:1.7">${lines.map(l=>`<p>${esc(l)}</p>`).join('')}</div>`;
 return {subject,text:lines.join('\n'),html};
}
