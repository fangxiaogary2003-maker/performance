'use client';
import {isHrbpOf} from '../lib/hrbp-of.mjs';
import React,{useRef,useState} from 'react';
import {moduleEnabled} from '../lib/module-policy.mjs';

function displayTime(value:any){
 const date=value?new Date(value):null;
 return date&&Number.isFinite(date.getTime())?date.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'尚未同步';
}

export function ExternalOkrEntry({data,a,onAction,busy}:any){
 const sync=a.externalOkrSync,source=a.externalOkr,roles=data.user?.roles||[],admin=roles.includes('admin'),canView=admin||roles.includes('hrbp')||roles.includes('manager')||roles.includes('viewer')||a.access?.canReadFull||isHrbpOf(data.user,a)||a.status==='published';
 const [working,setWorking]=useState(''),[unlocking,setUnlocking]=useState(false),[reason,setReason]=useState(''),[error,setError]=useState(''),pending=useRef(false);
 if(!source||!canView)return null;
 const score=typeof source.score==='number'&&Number.isFinite(source.score)?source.score:null,confirmed=source.state==='confirmed',ready=source.state==='pending'&&score!==null,person=data.people?.find((p:any)=>p.id===a.employeeId),editable=admin&&!data.pilot&&a.status==='active'&&person?.active===true&&!person.assessmentPaused&&moduleEnabled(a,'okr'),disabled=!!busy||!!working;
 const month=source.month||data.cycles?.find((c:any)=>c.id===a.cycleId)?.month||'',context=[data.pilot?'独立测试':'正式考核',a.employeeName,month?month+'工作':''].filter(Boolean).join(' · ');
 const status=confirmed?'已确认，自动更新已锁定':source.state==='error'?'来源同步异常':ready?'待管理员确认':source.dashboardOrigin?'已关联 · 待看板总分':'待来源评分';
 const problems=Array.isArray(source.problems)?source.problems.map((p:any)=>typeof p==='string'?p:p?.message||p?.reason||'来源记录需要核对'):[];
 async function run(action:string,body:any){
  if(pending.current||disabled)return false;
  pending.current=true;setWorking(action);setError('');
  try{return await onAction(action,body,false);}catch{setError('操作未完成，请稍后重试。');return false;}finally{pending.current=false;setWorking('');}
 }
 async function confirm(){
  if(!ready||!editable||disabled||!source.fingerprint)return;
  if(window.confirm('确认'+a.employeeName+' '+month+'工作月份的 OKR 得分为 '+score+' / 100？\n确认后，这张考核单将停止从多维表格自动更新。'))await run('confirmExternalOkr',{id:a.id,fingerprint:source.fingerprint});
 }
 async function reopen(e:React.FormEvent){
  e.preventDefault();const note=reason.trim();
  if(!note){setError('请填写重新开启同步的原因。');return;}
  if(!confirmed||!editable||disabled)return;
  if(window.confirm('重新开启'+a.employeeName+' '+month+'工作月份的 OKR 同步？\n原因：'+note+'\n来源表的后续更新将重新同步到本单，并需要管理员再次确认。')){
   const ok=await run('reopenExternalOkr',{id:a.id,reason:note});
   if(ok){setUnlocking(false);setReason('');}
  }
 }
 return <section className="sheet-section external-okr-entry" aria-label="多维表格同步OKR分数" aria-busy={disabled}>
  <div className="sheet-section-title"><div><h4>{a.employeeName} · OKR 得分</h4><p className="okr-record-context">{context}</p><p>由{source.sourceName||'关联多维表格'}同步，管理员确认后生效。</p></div><span className={'external-okr-status '+(confirmed?'is-confirmed':source.state==='error'?'is-error':'')}>{status}</span></div>
  <div className="external-okr-overview">
   <div className="external-okr-score"><span>{source.dashboardOrigin&&score!==null&&!ready&&!confirmed?'上次分数（待核对）':'来源分数'}</span><strong>{score===null?'—':score}<small> / 100</small></strong><span>{score===null?'等待来源表完成评分':confirmed?'已确认分数':'同步预览，尚未确认'}</span></div>
   <dl className="external-okr-meta">
    <div><dt>数据来源</dt><dd><a href={source.sourceUrl} target="_blank" rel="noreferrer">{source.sourceName||'OKR多维表格'} <span aria-hidden="true">↗</span></a></dd></div>
    {source.dashboardOrigin?<div><dt>取分方式</dt><dd>{source.dashboardOrigin==='chart'?'看板总分已核对':source.dashboardOrigin==='monthly'?'按看板计分列分月汇总':'等待本月看板总分'}</dd></div>:<div><dt>来源评分</dt><dd>已评分 {source.ratedCount??0} / {source.recordCount??0} 条任务记录</dd></div>}
    <div><dt>最近同步</dt><dd>{displayTime(source.syncedAt)}</dd></div>
    {sync?.lastRead?<div><dt>最近读取原表</dt><dd>{displayTime(sync.lastRead)}</dd></div>:source.checkedAt&&<div><dt>最近检查</dt><dd>{displayTime(source.checkedAt)}</dd></div>}
    {confirmed&&<div><dt>确认记录</dt><dd>{source.confirmedByName||'管理员'} · {displayTime(source.confirmedAt)}</dd></div>}
   </dl>
  </div>
  <p className="external-okr-help">{confirmed?'管理员已确认本月份分数，来源表的后续修改不会自动覆盖本单。':(sync?.refreshMinutes?'约每 '+sync.refreshMinutes+' 分钟读取一次飞书原表。':'每天北京时间 09:00 自动读取来源表。')+'评分完整后由管理员确认，确认前不计入正式 OKR 得分。'}</p>
  {sync?.failed&&<p className="sheet-warning" role="alert">最近一次读取未成功，已保留上次数据。请核对飞书原表或稍后重新同步。</p>}
  {problems.length>0&&<div className="sheet-warning external-okr-problems" role={source.state==='error'?'alert':undefined}><b>{source.dashboardOrigin&&source.state==='incomplete'?'本月暂未取分的原因':'来源数据需核对'}</b><ul>{problems.map((p:string,i:number)=><li key={i}>{p}</li>)}</ul></div>}
  {editable&&!confirmed&&<div className="external-okr-actions"><button type="button" disabled={disabled} onClick={()=>run('forceSyncExternalOkr',{id:a.id})}>{working==='forceSyncExternalOkr'?'正在同步…':'立即同步来源数据'}</button><button type="button" className="primary" disabled={disabled||!ready||!source.fingerprint} onClick={confirm}>{working==='confirmExternalOkr'?'正在确认…':'确认本月 OKR 分数'}</button></div>}
  {editable&&confirmed&&!unlocking&&<div className="external-okr-actions"><button type="button" disabled={disabled} onClick={()=>{setError('');setUnlocking(true);}}>重新开启同步</button></div>}
  {editable&&confirmed&&unlocking&&<form className="external-okr-reopen" onSubmit={reopen}><label className="sheet-field">重新开启同步的原因（必填）<textarea required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} disabled={disabled} placeholder="说明为什么需要更新已确认的 OKR 分数"/></label><p className="subtle">重新开启后，分数恢复同步，需由管理员再次确认。</p><div className="external-okr-actions"><button type="button" disabled={disabled} onClick={()=>{setUnlocking(false);setReason('');setError('');}}>取消</button><button type="submit" className="primary" disabled={disabled||!reason.trim()}>{working==='reopenExternalOkr'?'正在重新开启…':'确认重新开启同步'}</button></div></form>}
  {!admin&&!confirmed&&<p className="subtle">请由系统管理员确认来源分数；本单不再由 HRBP 手工录入。</p>}
  {error&&<p className="external-okr-error" role="alert">{error}</p>}
 </section>;
}
