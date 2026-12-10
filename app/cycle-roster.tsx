'use client';
import React,{useState} from 'react';
import {Search,UserMinus,UserPlus} from 'lucide-react';
import {periodLabel} from '../lib/assessment-period.mjs';
const STATE:any={included:['accepted','参加考核'],excluded:['returned','本期不考核'],absent:['planned','未纳入']};
const STATUS:any={active:'进行中',published:'已发布',archived:'已归档'};
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
// Per-cycle roster maintained by admins and each person's HRBP. Removal keeps the record on the server.
export function CycleRosterPanel({data,cycleId,onAction,busy}:any){
 const [dept,SD]=useState(''),[query,SQ]=useState(''),[state,SS]=useState(''),[editing,E]=useState<any>(null),[reason,R]=useState('');
 const cycle=data.cycles.find((c:any)=>c.id===cycleId),name=(id:string)=>data.people.find((p:any)=>p.id===id)?.name||'—';
 const all=(data.roster||[]).filter((r:any)=>r.cycleId===cycleId),departments=[...new Set(all.map((r:any)=>r.dept||'未设置部门'))].sort(compare as any) as string[];
 const q=query.trim().toLocaleLowerCase(),rows=all.filter((r:any)=>(!dept||(r.dept||'未设置部门')===dept)&&(!state||r.state===state)&&(!q||r.name.toLocaleLowerCase().includes(q))).sort((a:any,b:any)=>compare(a.dept||'',b.dept||'')||compare(a.name,b.name));
 const count=(s:string)=>all.filter((r:any)=>r.state===s).length;
 async function save(r:any,include:boolean){const ok=await onAction('setRosterParticipation',{cycleId,personId:r.personId,include,reason:include?'':reason},false);if(ok){E(null);R('');}}
 if(!cycle)return null;
 return <section className="panel roster-panel"><div className="panel-heading"><h3>本期考核名单 <span>{periodLabel(cycle.month)}</span></h3></div>
  <div className="setting-bottom"><p>按考核周期维护名单：可将人员设为本期不考核，或重新纳入本期。移出时保留已填写的内容和评分，重新纳入后原样恢复；已发布或归档的结果不能移出。{data.user.roles.includes('admin')?'':' 你可以维护自己负责的人员。'}</p></div>
  <div className="roster-tools"><span className="roster-count"><b>{count('included')}</b> 参加考核<b>{count('excluded')}</b> 本期不考核<b>{count('absent')}</b> 未纳入</span>
   <select aria-label="筛选部门" value={dept} onChange={e=>SD(e.target.value)}><option value="">全部部门</option>{departments.map(d=><option key={d} value={d}>{d}</option>)}</select>
   <select aria-label="筛选名单状态" value={state} onChange={e=>SS(e.target.value)}><option value="">全部状态</option><option value="included">参加考核</option><option value="excluded">本期不考核</option><option value="absent">未纳入</option></select>
   <label className="roster-search"><Search size={14}/><input aria-label="搜索姓名" placeholder="搜索姓名" value={query} onChange={e=>SQ(e.target.value)}/></label></div>
  <div className="table-scroll"><table className="people-table"><thead><tr>{['姓名','部门','直属上级 / HRBP','本期状态','说明','操作'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((r:any)=>{const [tone,label]=STATE[r.state];return <tr key={r.personId}>
   <td><b>{r.name}</b>{!r.active&&<small>账号已停用</small>}</td><td>{r.dept||'—'}</td><td>{name(r.managerId)}<small>HRBP {name(r.hrbpId)}</small></td>
   <td><span className={'badge '+tone}><i/>{label}</span>{r.state==='included'&&r.assessmentStatus!=='active'&&<small>{STATUS[r.assessmentStatus]}</small>}</td>
   <td>{r.state==='excluded'?<>{r.reason}<small>{r.actorName} · {r.at?.slice(0,10)}{r.keptRecord?' · 已保留原记录':''}</small></>:r.state==='absent'?(r.issue||'尚未生成考核单'):'—'}</td>
   <td>{!r.canManage?<small>无维护权限</small>:editing===r.personId?<div className="roster-reason"><input autoFocus maxLength={500} placeholder="本期不考核的原因" value={reason} onChange={e=>R(e.target.value)}/><button className="primary" disabled={busy||!reason.trim()} onClick={()=>save(r,false)}>确认移出</button><button disabled={busy} onClick={()=>{E(null);R('');}}>取消</button></div>:r.state==='included'?<button disabled={busy||r.assessmentStatus!=='active'} onClick={()=>{E(r.personId);R('');}}><UserMinus size={13}/>本期不考核</button>:<button disabled={busy||(r.state==='absent'&&!!r.issue)} title={r.state==='absent'&&r.issue?r.issue:''} onClick={()=>save(r,true)}><UserPlus size={13}/>纳入本期</button>}</td>
  </tr>;})}</tbody></table>{!rows.length&&<div className="setting-bottom"><p>{all.length?'没有符合筛选条件的人员。':'本期没有你可以维护的人员。'}</p></div>}</div>
 </section>;
}
