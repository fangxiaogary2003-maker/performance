'use client';
import React,{useState} from 'react';
import {ChevronDown,ChevronRight,Eye,PenLine,UserCheck} from 'lucide-react';
import {tasksOnly} from '../lib/module-policy.mjs';
import {KIND_LABELS,formKind} from '../lib/assess-kind.mjs';
type Any=any;
// 授权下属直接打分：只有CEO、品牌事业部总经理看得到，可以逐个授权，也可以一键授权。
export function SelfScoringPanel({data,onAction,busy}:Any){
 const [open,O]=useState(false),[saving,S]=useState(false),people=data.selfScoring.people as Any[],can=people.filter(p=>!p.problem),on=can.filter(p=>p.on),locked=busy||saving;
 if(!people.length)return null;
 async function set(ids:string[],yes:boolean){if(locked||!ids.length)return;S(true);try{await onAction('setSelfScoring',{ids,on:yes},false);}finally{S(false);}}
 const all=can.length>0&&on.length===can.length;
 return <section className="panel self-scoring" id="wb-self-scoring"><div className="panel-heading"><h3>授权下属直接打分 <span>已授权 {on.length} / {can.length} 人</span></h3><div className="button-row">
   <button type="button" aria-expanded={open} onClick={()=>O(!open)}>{open?<ChevronDown size={14}/>:<ChevronRight size={14}/>}{open?'收起名单':'单个授权'}</button>
   {all?<button type="button" disabled={locked} onClick={()=>{if(window.confirm('取消全部 '+on.length+' 人的授权？取消后由你逐项评分。'))set(on.map(p=>p.id),false);}}>全部取消</button>:<button type="button" className="primary" disabled={locked||!can.length} onClick={()=>set(can.filter(p=>!p.on).map(p=>p.id),true)}><UserCheck size={14}/>一键授权</button>}</div></div>
  <p className="subtle">授权后，下属在自己的考评表里打分并提交，你确认或修改后交HRBP发布。授权一直有效，直到你取消。</p>
  {open&&<ul className="self-scoring-list">{people.map(p=><li key={p.id}><div><b>{p.name}</b><small>{[p.dept,p.position].filter(Boolean).join(' · ')}</small></div>{p.problem?<small>{p.problem}</small>:<label><input type="checkbox" role="switch" aria-label={'授权'+p.name+'直接打分'} checked={p.on} disabled={locked} onChange={e=>set([p.id],e.target.checked)}/>{p.on?'已授权':'未授权'}</label>}</li>)}</ul>}
 </section>;
}
const state=(r:Any)=>r.a.status==='published'?{state:'done',label:'已发布'}:r.a.status!=='active'?{state:'closed',label:'已归档'}:r.a.setupGate?{state:'waiting',label:'待HRBP确认考评表'}:tasksOnly(r.a)&&r.quality.state!=='pending'?r.task:r.quality;
const TONE:Any={done:'accepted',pending:'submitted'};
// 下属的考评表由HRBP或下属本人维护，这里只查看；要评分或确认的排在前面，其余收起。
export function SubordinateForms({rows,pending,people,onOpen}:Any){
 const [open,O]=useState(false),rest=rows.filter((r:Any)=>!pending.includes(r)),list=open?[...pending,...rest]:pending;
 return <section className="panel self-scoring" id="wb-subordinates"><div className="panel-heading"><h3>下属考评表 <span>{rows.length} 人{pending.length?' · '+pending.length+' 人待你处理':''}</span></h3>{rest.length>0&&<div className="button-row"><button type="button" aria-expanded={open} onClick={()=>O(!open)}>{open?<ChevronDown size={14}/>:<ChevronRight size={14}/>}{open?'收起':'查看全部'}</button></div>}</div>
  <p className="subtle">考评表由HRBP或下属本人维护，你可以随时查看。{!pending.length&&'当前没有需要你评分或确认的。'}</p>
  {list.length>0&&<ul className="self-scoring-list">{list.map((r:Any)=>{const p=people.find((p:Any)=>p.id===r.a.employeeId),todo=pending.includes(r),s=todo?{state:'pending',label:r.a.selfScoring?'已打分，待确认':'待评分'}:state(r);return <li key={r.a.id} className={todo?'is-todo':undefined}><div><b>{r.a.employeeName}{formKind(r.a)!=='monthly'&&<em className="kind-tag">{(KIND_LABELS as Any)[formKind(r.a)]}</em>}</b><small>{[p?.dept||r.a.department,p?.position].filter(Boolean).join(' · ')}</small><span className={'badge '+(TONE[s.state]||'planned')}><i/>{s.label}</span></div><button type="button" className={todo?'primary':''} onClick={()=>onOpen(r.a.id)}>{todo?<PenLine size={13}/>:<Eye size={13}/>}{todo?(r.a.selfScoring?'去确认':'去评分'):'查看'}</button></li>;})}</ul>}
 </section>;
}
