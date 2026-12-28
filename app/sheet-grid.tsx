'use client';
import React,{useEffect,useState} from 'react';
import {Trash2,Plus,Maximize2,Minimize2} from 'lucide-react';
import {WORK_SHEET_COLUMNS,extraHeaders,extraValue,noteRequired,rowWeighted} from '../lib/work-sheet.mjs';
type Any=any;
const WIDTH:Any={title:176,weight:84,standard:186,due:112,result:200,finishedAt:112,selfTimeliness:78,selfQuality:78,selfNote:150,managerTimeliness:78,managerQuality:78,weighted:78,managerComment:150,source:116};
const SCORES=['selfTimeliness','selfQuality','managerTimeliness','managerQuality'],LONG:Any={title:300,standard:3000,result:5000,selfNote:3000,managerComment:3000,source:2000},SHORT:Any={due:300,finishedAt:200},PLACE:Any={due:'如 12月20日前',finishedAt:'如 12月18日'};
const SELF=['result','finishedAt','selfTimeliness','selfQuality'],MANAGER=['managerTimeliness','managerQuality','weighted'];
const num=(v:string)=>v===''?null:Number(v);
const r2=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
const plainLabel=(l:string)=>l.replace(/（.*?）/g,'');
// 工作任务考核表：在线录入、明细和上级评分共用这一张表，列名和顺序与导入模板一致，附加列排在最后。
// can(key) 决定哪些列可填；need 为必填列；waiting 是上级评分未出时的提示。
export function SheetGrid({rows,can=()=>false,need=[],set,onAdd,onRemove,setExtra,waiting='待评分',disabled=false}:Any){
 // 放大：只是铺满窗口，不重新加载，已填内容不受影响。
 const [full,F]=useState(false);useEffect(()=>{if(!full)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')F(false);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[full]);
 const extras=extraHeaders(rows),width=WORK_SHEET_COLUMNS.reduce((n,c)=>n+WIDTH[c.key],0)+extras.length*130,size=(w:number)=>({width:full?w/width*100+'%':w});
 const cell=(r:Any,i:number,key:string,label:string)=>{
  const L='任务'+(i+1)+plainLabel(label),v=r[key];
  if(key==='weighted'){const w=rowWeighted(r);return w===null?<span className="subtle">{can('managerTimeliness')?'自动计算':waiting}</span>:<b>{r2(w)}</b>;}
  if(!can(key))return v==null||v===''?<span className="subtle">{SELF.includes(key)?'待员工填写':MANAGER.includes(key)?waiting:'—'}</span>:<div className="sheet-text">{v}{key==='weight'?'%':''}</div>;
  if(key==='weight')return <input aria-label={L} type="number" min={0.01} max={100} step={0.01} value={Number.isFinite(v)&&v!==null?v:''} disabled={disabled} onChange={e=>set(i,key,num(e.target.value))}/>;
  if(SCORES.includes(key))return <input aria-label={L} type="number" min={0} max={10} step={0.1} required={need.includes(key)} value={v??''} disabled={disabled} onChange={e=>set(i,key,num(e.target.value))}/>;
  if(SHORT[key])return <textarea aria-label={L} rows={2} maxLength={SHORT[key]} placeholder={PLACE[key]} value={v||''} disabled={disabled} onChange={e=>set(i,key,e.target.value)}/>;
  const must=key==='selfNote'?noteRequired(r.selfTimeliness,r.selfQuality):key==='managerComment'?noteRequired(r.managerTimeliness,r.managerQuality):false;
  return <textarea aria-label={L} rows={3} maxLength={LONG[key]} required={must} className={must&&!v?.trim()?'is-needed':''} placeholder={must?'必填：评分大于9分或小于7.5分':''} value={v||''} disabled={disabled} onChange={e=>set(i,key,e.target.value)}/>;
 };
 return <div className={'sheet-grid-box'+(full?' is-full':'')}><div className="sheet-grid-bar"><small>共 {WORK_SHEET_COLUMNS.length} 列，与导入表格一致{extras.length>0&&'；另有附加列 '+extras.length+' 列'}{full?'':'，可左右滑动'}</small><div className="button-row">{full&&onAdd&&<button type="button" onClick={onAdd}><Plus size={14}/>新增一项任务</button>}<button type="button" onClick={()=>F(!full)}>{full?<Minimize2 size={14}/>:<Maximize2 size={14}/>}{full?'退出放大':'放大表格'}</button></div></div><div className="sheet-table-scroll sheet-grid-scroll" tabIndex={0} role="region" aria-label="工作任务考核表，可左右滑动"><table className="sheet-table sheet-grid" style={{'--grid-w':width+'px'} as Any}>
  <colgroup>{WORK_SHEET_COLUMNS.map(c=><col key={c.key} style={size(WIDTH[c.key])}/>)}{extras.map(k=><col key={k} style={size(130)}/>)}</colgroup>
  <thead><tr>{WORK_SHEET_COLUMNS.map(c=><th scope="col" key={c.key} className={can(c.key)?'is-edit':''}>{c.label}{need.includes(c.key)&&can(c.key)&&<i aria-label="必填">*</i>}</th>)}{extras.map(k=><th scope="col" key={k} className="is-extra">{k}</th>)}</tr></thead>
  <tbody>{rows.map((r:Any,i:number)=><tr key={r.id||'n'+i}>{WORK_SHEET_COLUMNS.map((c,n)=><td key={c.key} data-label={c.label} className={can(c.key)?'is-edit':''}>{n===0&&<div className="sheet-grid-no"><span>任务 {i+1}</span>{onRemove&&rows.length>1&&<button type="button" className="icon-button" aria-label={'删除任务'+(i+1)} title="删除此项" onClick={()=>onRemove(i)}><Trash2 size={14}/></button>}</div>}{cell(r,i,c.key,c.label)}</td>)}
   {extras.map(k=><td key={k} data-label={k} className={setExtra?'is-edit':''}>{setExtra?<textarea aria-label={'任务'+(i+1)+k} rows={3} maxLength={2000} value={extraValue(r,k)} disabled={disabled} onChange={e=>setExtra(i,k,e.target.value)}/>:<div className="sheet-text">{extraValue(r,k)||'—'}</div>}</td>)}</tr>)}</tbody></table></div></div>;
}
