'use client';
import React,{useState} from 'react';
import {CheckCircle2,ChevronDown,ChevronRight,Eye,PenLine,UserCheck} from 'lucide-react';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {selfScoredSummary} from '../lib/self-scoring.mjs';
import {qualityName} from '../lib/quarter-items.mjs';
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
  <p className="subtle">授权后，下属在自己的考评表里打分并提交，在下面“确认评分”里由你确认或修改。授权一直有效，直到你取消。</p>
  {open&&<ul className="self-scoring-list">{people.map(p=><li key={p.id}><div><b>{p.name}</b><small>{[p.dept,p.position].filter(Boolean).join(' · ')}</small></div>{p.problem?<small>{p.problem}</small>:<label><input type="checkbox" role="switch" aria-label={'授权'+p.name+'直接打分'} checked={p.on} disabled={locked} onChange={e=>set([p.id],e.target.checked)}/>{p.on?'已授权':'未授权'}</label>}</li>)}</ul>}
 </section>;
}
// 确认评分：下属提交的打分在这里等上级确认；同意就直接确认，要改就打开考评表。
export function ConfirmScores({data,rows,pending,people,onOpen,onAction,busy}:Any){
 const [saving,S]=useState(''),mine=rows.filter((r:Any)=>r.a.selfScoring&&r.a.status==='active'),due=mine.filter((r:Any)=>pending.includes(r)),confirmed=mine.filter((r:Any)=>!due.includes(r)&&r.a.selfScoreConfirm).length,waiting=mine.length-due.length-confirmed,granted=data.selfScoring.people.some((p:Any)=>p.on),locked=busy||!!saving;
 async function confirm(a:Any,x:Any){
  if(locked||!window.confirm('确认 '+a.employeeName+' 的打分？\n'+[x.work!==null&&'工作任务 '+x.work+' 分',qualityName(a)+' '+x.quality+' 分（10分制）'].filter(Boolean).join('，')+'\n确认后交HRBP，发布前仍可以修改。'))return;
  S(a.id);try{await onAction('submitManagerReview',{id:a.id,source:monthlyFormSource(data,a,'manager'),rating:x.rating},false);}finally{S('');}
 }
 return <section className="panel self-scoring" id="wb-confirm-scores"><div className="panel-heading"><h3>确认评分 <span>{mine.length?'待确认 '+due.length+' 人 · 待下属打分 '+waiting+' 人 · 已确认 '+confirmed+' 人':'暂无'}</span></h3></div>
  <p className="subtle">{due.length?'同意下属的打分就点“确认评分”，有不同意见点“修改”，改完再确认。确认后交HRBP发布。':!granted?'先在上面授权。下属提交打分后，会在这里等你确认。':waiting?'下属提交打分后，会在这里等你确认。':'当前没有需要你确认的打分。'}</p>
  {due.length>0&&<ul className="self-scoring-list confirm-scores">{due.map((r:Any)=>{const a=r.a,x=selfScoredSummary(a,data.user.id),p=people.find((p:Any)=>p.id===a.employeeId);return <li key={a.id} className="is-todo"><div className="confirm-who"><b>{a.employeeName}{formKind(a)!=='monthly'&&<em className="kind-tag">{(KIND_LABELS as Any)[formKind(a)]}</em>}</b><small>{[p?.dept||a.department,p?.position].filter(Boolean).join(' · ')}</small></div>
   {x&&<dl>{x.work!==null&&<div><dt>工作任务</dt><dd>{x.work}<small> 分</small></dd></div>}<div><dt>{qualityName(a)}</dt><dd>{x.quality??'—'}<small> / 10</small></dd></div></dl>}
   {!x?.direct&&<p className="confirm-note">{x?.quarter?'还需要你填写人才建设，填完一起确认。':x?.draft?'你有保存的草稿，请打开核对后确认。':'请打开考评表核对后确认。'}</p>}
   <div className="button-row">{x?.direct?<><button type="button" disabled={locked} onClick={()=>onOpen(a.id)}><PenLine size={13}/>修改</button><button type="button" className="primary" disabled={locked} onClick={()=>confirm(a,x)}><CheckCircle2 size={14}/>{saving===a.id?'确认中…':'确认评分'}</button></>:<button type="button" className="primary" disabled={locked} onClick={()=>onOpen(a.id)}><PenLine size={13}/>去填写并确认</button>}</div></li>;})}</ul>}
 </section>;
}
const state=(r:Any)=>r.a.status==='published'?{state:'done',label:'已发布'}:r.a.status!=='active'?{state:'closed',label:'已归档'}:r.a.setupGate?{state:'waiting',label:'待HRBP确认考评表'}:tasksOnly(r.a)&&r.quality.state!=='pending'?r.task:r.quality;
const TONE:Any={done:'accepted',pending:'submitted'};
// 下属的考评表由HRBP或下属本人维护，这里只查看；要评分或确认的排在前面，其余收起。
// 等待确认的下属已列在“确认评分”里，这里不重复。
export function SubordinateForms({rows:all,pending:due,people,onOpen}:Any){
 const rows=all.filter((r:Any)=>!(r.a.selfScoring&&due.includes(r))),pending=due.filter((r:Any)=>!r.a.selfScoring),[open,O]=useState(false),rest=rows.filter((r:Any)=>!pending.includes(r)),list=open?[...pending,...rest]:pending;
 if(!rows.length)return null;
 return <section className="panel self-scoring" id="wb-subordinates"><div className="panel-heading"><h3>下属考评表 <span>{rows.length} 人{pending.length?' · '+pending.length+' 人待你评分':''}</span></h3>{rest.length>0&&<div className="button-row"><button type="button" aria-expanded={open} onClick={()=>O(!open)}>{open?<ChevronDown size={14}/>:<ChevronRight size={14}/>}{open?'收起':'查看全部'}</button></div>}</div>
  <p className="subtle">考评表由HRBP或下属本人维护，你可以随时查看。</p>
  {list.length>0&&<ul className="self-scoring-list">{list.map((r:Any)=>{const p=people.find((p:Any)=>p.id===r.a.employeeId),todo=pending.includes(r),s=todo?{state:'pending',label:'待评分'}:state(r);return <li key={r.a.id} className={todo?'is-todo':undefined}><div><b>{r.a.employeeName}{formKind(r.a)!=='monthly'&&<em className="kind-tag">{(KIND_LABELS as Any)[formKind(r.a)]}</em>}</b><small>{[p?.dept||r.a.department,p?.position].filter(Boolean).join(' · ')}</small><span className={'badge '+(TONE[s.state]||'planned')}><i/>{s.label}</span></div><button type="button" className={todo?'primary':''} onClick={()=>onOpen(r.a.id)}>{todo?<PenLine size={13}/>:<Eye size={13}/>}{todo?'去评分':'查看'}</button></li>;})}</ul>}
 </section>;
}
