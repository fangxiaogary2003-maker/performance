'use client';
import React,{useState} from 'react';
import {Send} from 'lucide-react';
// 转正考核：HRBP随时发起，不需要管理员开启月份。
export function RegularStart({data,cycleId,onAction,busy}:any){
 const seen=new Set<string>(),people=(data.roster||[]).filter((r:any)=>r.regularIssue!==undefined&&r.active!==false&&!seen.has(r.personId)&&(seen.add(r.personId),true)),regular=data.cycles.filter((c:any)=>c.regular).map((c:any)=>c.id),running=(id:string)=>(data.roster||[]).find((r:any)=>regular.includes(r.cycleId)&&r.personId===id&&r.assessmentStatus==='active');
 const [open,O]=useState(''),[due,D]=useState('');if(!people.length)return null;
 return <section className="panel"><div className="panel-heading"><h3>转正考核 <span>试用期员工 {people.length} 人 · 随时发起</span></h3></div><div className="setting-bottom"><p>内容和权重与月度考核相同，考核整个试用期的表现，按试用期标准定级，不影响当月的月度考核。</p></div>
  <div className="table-scroll"><table className="people-table"><thead><tr>{['员工','部门','直属上级 / HRBP','操作'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{people.map((r:any)=>{const now=running(r.personId);return <tr key={r.personId}><td><b>{r.name}</b></td><td>{r.dept||'—'}</td><td>{r.managerName||'—'}<small>HRBP {r.hrbpName||'未设置'}</small></td><td>{now?<span className="badge submitted"><i/>进行中{now.regularDue?' · '+now.regularDue+' 前完成':''}</span>:r.regularIssue?<small>{r.regularIssue}</small>:open===r.personId?<div className="roster-reason"><label>完成日期（默认7天后）<input type="date" aria-label="转正考核完成日期" value={due} onChange={e=>D(e.target.value)}/></label><button className="primary" disabled={busy} onClick={async()=>{if(await onAction('startRegular',{personId:r.personId,...(due?{due}:{})},false)){O('');D('');}}}>发起并通知员工</button><button disabled={busy} onClick={()=>O('')}>取消</button></div>:<button className="primary" disabled={busy} onClick={()=>{O(r.personId);D('');}}><Send size={13}/>发起转正考核</button>}</td></tr>;})}</tbody></table></div></section>;
}
