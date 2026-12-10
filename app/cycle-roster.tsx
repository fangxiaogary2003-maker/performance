'use client';
import React,{useState} from 'react';
import {Search,UserMinus,UserPlus,UserCog} from 'lucide-react';
import {periodLabel} from '../lib/assessment-period.mjs';
import {DepartmentGroups,departmentLabel} from './department-groups';
const STATE:any={included:['accepted','参加考核'],excluded:['returned','本期不考核'],absent:['planned','未纳入']};
const STATUS:any={active:'进行中',published:'已发布',archived:'已归档'};
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
const FEISHU='__feishu__',RULE='__rule__';
// Direct manager / HRBP editor; unpublished forms of the person move to the new owner on save.
function RelationEditor({r,data,busy,onAction,onClose}:any){
 const c=data.relationCandidates||{managers:[],hrbps:[]},label=(p:any)=>p.name+(p.dept?' · '+p.dept:'');
 const [manager,M]=useState(r.managerSource==='manual'?r.managerId||'':FEISHU),[hrbp,H]=useState(r.hrbpSource==='rule'?RULE:r.hrbpId||''),[reason,R]=useState('');
 const managers=c.managers.filter((p:any)=>p.id!==r.personId).sort((a:any,b:any)=>compare(a.name,b.name)),hrbps=[...c.hrbps].sort((a:any,b:any)=>compare(a.name,b.name));
 async function save(){const body:any={personId:r.personId,reason};if(manager===FEISHU)body.managerFollowFeishu=true;else body.managerId=manager;if(hrbp===RULE)body.hrbpFollowRule=true;else body.hrbpId=hrbp;if(await onAction('setPersonRelations',body,false))onClose();}
 return <div className="relation-editor">
  <label>直属上级<select value={manager} onChange={e=>M(e.target.value)}><option value={FEISHU}>跟随飞书通讯录{r.managerSource!=='manual'&&r.managerName?`（当前：${r.managerName}）`:''}</option>{managers.map((p:any)=><option key={p.id} value={p.id}>{label(p)}</option>)}</select></label>
  <label>HRBP<select value={hrbp} onChange={e=>H(e.target.value)}><option value={RULE}>按部门HRBP规则</option>{hrbps.map((p:any)=><option key={p.id} value={p.id}>{label(p)}</option>)}</select></label>
  <label className="relation-reason">调整原因<input maxLength={500} placeholder="必填，例如：组织调整后改由新上级评分" value={reason} onChange={e=>R(e.target.value)}/></label>
  <p>手动指定的直属上级不会被飞书同步覆盖。本期未发布的考核单将改由新负责人评分，原负责人已给出的评分移入历史记录，由新负责人重新评分。</p>
  <div className="relation-actions"><button className="primary" disabled={busy||!reason.trim()||(manager!==FEISHU&&!manager)||(hrbp!==RULE&&!hrbp)} onClick={save}>保存调整</button><button disabled={busy} onClick={onClose}>取消</button></div>
 </div>;
}
// Per-cycle roster maintained by admins and each person's HRBP. Removal keeps the record on the server.
export function CycleRosterPanel({data,cycleId,onAction,busy}:any){
 const [dept,SD]=useState(''),[query,SQ]=useState(''),[state,SS]=useState(''),[editing,E]=useState<any>(null),[reason,R]=useState(''),[relating,RL]=useState<any>(null);
 const cycle=data.cycles.find((c:any)=>c.id===cycleId),name=(id:string)=>data.people.find((p:any)=>p.id===id)?.name||'—';
 const all=(data.roster||[]).filter((r:any)=>r.cycleId===cycleId),departments=[...new Set(all.map(departmentLabel))].sort(compare as any) as string[];
 const q=query.trim().toLocaleLowerCase(),rows=all.filter((r:any)=>(!dept||departmentLabel(r)===dept)&&(!state||r.state===state)&&(!q||r.name.toLocaleLowerCase().includes(q))).sort((a:any,b:any)=>compare(a.dept||'',b.dept||'')||compare(a.name,b.name));
 const count=(s:string)=>all.filter((r:any)=>r.state===s).length;
 async function save(r:any,include:boolean){const ok=await onAction('setRosterParticipation',{cycleId,personId:r.personId,include,reason:include?'':reason},false);if(ok){E(null);R('');}}
 if(!cycle)return null;
 return <section className="panel roster-panel"><div className="panel-heading"><h3>本期考核名单 <span>{periodLabel(cycle.month)}</span></h3></div>
  <div className="setting-bottom"><p>按考核周期维护名单：可将人员设为本期不考核，或重新纳入本期。移出时保留已填写的内容和评分，重新纳入后原样恢复；已发布或归档的结果不能移出。也可以在这里调整人员的直属上级和HRBP。{data.user.roles.includes('admin')?'':' 你可以维护自己负责的人员。'}</p></div>
  <div className="roster-tools"><span className="roster-count"><b>{count('included')}</b> 参加考核<b>{count('excluded')}</b> 本期不考核<b>{count('absent')}</b> 未纳入</span>
   <select aria-label="筛选部门" value={dept} onChange={e=>SD(e.target.value)}><option value="">全部部门</option>{departments.map(d=><option key={d} value={d}>{d}</option>)}</select>
   <select aria-label="筛选名单状态" value={state} onChange={e=>SS(e.target.value)}><option value="">全部状态</option><option value="included">参加考核</option><option value="excluded">本期不考核</option><option value="absent">未纳入</option></select>
   <label className="roster-search"><Search size={14}/><input aria-label="搜索姓名" placeholder="搜索姓名" value={query} onChange={e=>SQ(e.target.value)}/></label></div>
  <DepartmentGroups rows={rows} head={['姓名','部门','直属上级 / HRBP','本期状态','说明','操作']} colSpan={6} expandAll={!!(q||state||dept)} empty={all.length?'没有符合筛选条件的人员。':'本期没有你可以维护的人员。'}
   summary={(list:any[])=>['included','excluded','absent'].map(k=>[k,list.filter((r:any)=>r.state===k).length]).filter(([,n])=>n).map(([k,n])=>STATE[k as string][1]+' '+n).join(' · ')}
   renderRow={(r:any)=>{const [tone,label]=STATE[r.state];return <><tr>
   <td><b>{r.name}</b>{!r.active&&<small>账号已停用</small>}</td><td>{r.dept||'—'}</td><td>{r.managerName||name(r.managerId)}{r.managerSource==='manual'&&<em className="relation-tag">手动</em>}<small>HRBP {r.hrbpName||name(r.hrbpId)}{r.hrbpSource==='manual'&&r.hrbpId?' · 手动':''}</small>{r.canEditRelations&&relating!==r.personId&&<button className="link-button" disabled={busy} onClick={()=>RL(r.personId)}><UserCog size={12}/>调整</button>}</td>
   <td><span className={'badge '+tone}><i/>{label}</span>{r.state==='included'&&r.assessmentStatus!=='active'&&<small>{STATUS[r.assessmentStatus]}</small>}</td>
   <td>{r.state==='excluded'?<>{r.reason}<small>{r.actorName} · {r.at?.slice(0,10)}{r.keptRecord?' · 已保留原记录':''}</small></>:r.state==='absent'?(r.issue||'尚未生成考核单'):'—'}</td>
   <td>{!r.canManage?<small>无维护权限</small>:editing===r.personId?<div className="roster-reason"><input autoFocus maxLength={500} placeholder="本期不考核的原因" value={reason} onChange={e=>R(e.target.value)}/><button className="primary" disabled={busy||!reason.trim()} onClick={()=>save(r,false)}>确认移出</button><button disabled={busy} onClick={()=>{E(null);R('');}}>取消</button></div>:r.state==='included'?<button disabled={busy||r.assessmentStatus!=='active'} onClick={()=>{E(r.personId);R('');}}><UserMinus size={13}/>本期不考核</button>:<button disabled={busy||(r.state==='absent'&&!!r.issue)} title={r.state==='absent'&&r.issue?r.issue:''} onClick={()=>save(r,true)}><UserPlus size={13}/>纳入本期</button>}</td>
  </tr>{relating===r.personId&&<tr className="relation-row"><td colSpan={6}><RelationEditor r={r} data={data} busy={busy} onAction={onAction} onClose={()=>RL(null)}/></td></tr>}</>;}}/>
 </section>;
}
