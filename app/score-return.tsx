'use client';
import React,{useState} from 'react';
// HRBP/admin review: choose one scorer to send back for re-scoring (or the employee, for a full return), with a required reason.
// Used inside the assessment form and in the progress table's row dialog.
export function ScoreReturnChoices({a,busy,onSubmit}:any){
 const [target,T]=useState(''),[reason,R]=useState('');
 const targets:any[]=a.access?.returnTargets||[],chosen=targets.find((t:any)=>t.target===target);
 async function go(){
  if(!chosen)return;
  if(!window.confirm(chosen.target==='employee'?'确认退回'+a.employeeName+'本人？当前全部正式评分将转入历史记录，员工补充后全部重新评分。':'确认退回'+chosen.name+'（'+chosen.relation+'）对'+a.employeeName+'的'+chosen.item+'？该评分将转入历史记录，并通知其重新评分。'))return;
  const ok=await onSubmit({id:a.id,target:chosen.target,submissionId:a.monthlySubmission?.id,reason});
  if(ok){R('');T('');}
 }
 return <div className="score-return">
  <div className="return-targets" role="radiogroup" aria-label="退回给">{targets.map((t:any)=><label key={t.target} className={target===t.target?'is-active':''}><input type="radio" name={'return-'+a.id} checked={target===t.target} onChange={()=>T(t.target)}/><b>{t.name}</b><small>{t.relation} · {t.item}</small><span>{t.note}</span></label>)}{!targets.length&&<p className="subtle">目前没有可退回的评分。</p>}</div>
  <label className="sheet-field">退回原因（必填，最多2000字，会发给被退回的人）<textarea required maxLength={2000} value={reason} onChange={e=>R(e.target.value)}/></label>
  <button type="button" className="primary" disabled={busy||!chosen||!reason.trim()} onClick={go}>{chosen?'退回给 '+chosen.name+' 并通知':'请选择退回给谁'}</button>
  {(a.scoreReturns||[]).length>0&&<div className="return-history"><b>退回记录</b>{[...a.scoreReturns].reverse().map((r:any)=><p key={r.id}><span>{new Date(r.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</span>{r.actorName} 退回 {r.recipientName} 的{r.item}：{r.reason}</p>)}</div>}
 </div>;
}
