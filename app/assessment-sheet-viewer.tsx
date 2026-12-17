'use client';
import React,{useEffect,useState} from 'react';
import {FileText} from 'lucide-react';
import {appPath,workspaceHeaders} from '../lib/app-path.mjs';
import {AssessmentSheetButton} from './assessment-sheet-button';
// 在页面中查看单个员工的绩效考核表（与导出的 Excel 内容一致），可下载 Excel。
// 员工本人在结果发布后可看自己的；管理员和该员工的HRBP可看负责人员的。服务器校验权限。
const isKv=(rows:any[])=>rows[0]?.length===2&&rows[0][0]==='项目';
const show=(v:any)=>v===null||v===undefined||v===''?'—':String(v);
function Section({name,rows,note}:any){
 if(isKv(rows))return <section className="sheet-view-section"><h4>{name}</h4>{note&&<p className="sheet-view-note">{note}</p>}
  <dl className="sheet-view-kv">{rows.slice(1).filter((r:any)=>r[0]).map((r:any,i:number)=><div key={i}><dt>{r[0]}</dt><dd>{show(r[1])}</dd></div>)}</dl></section>;
 const head=rows[0]||[];
 return <section className="sheet-view-section"><h4>{name}</h4>{note&&<p className="sheet-view-note">{note}</p>}
  <div className="table-scroll"><table className="sheet-view-table"><thead><tr>{head.map((h:any,i:number)=><th key={i}>{h}</th>)}</tr></thead>
  <tbody>{rows.length<2?<tr><td colSpan={head.length}>无记录</td></tr>:rows.slice(1).map((r:any,i:number)=><tr key={i}>{head.map((_:any,j:number)=><td key={j} className={typeof r[j]==='number'?'num':''}>{r[j]===null||r[j]===undefined?'':String(r[j])}</td>)}</tr>)}</tbody></table></div></section>;
}
export function AssessmentSheetViewer({data,id,onClose}:any){
 const [sheet,S]=useState<any>(null),[error,E]=useState('');
 useEffect(()=>{let live=true;S(null);E('');
  fetch(appPath('/api/assessment-sheet-view/'+encodeURIComponent(id)),{headers:workspaceHeaders(data.user.id),cache:'no-store'})
   .then(async r=>{const x=await r.json().catch(()=>({}));if(!r.ok)throw Error(x.error||'考核表打开失败');if(live)S(x);}).catch(e=>{if(live)E(e.message);});
  return ()=>{live=false;};},[id]);
 return <div className="overlay modal-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}><section className="modal sheet-view-modal" role="dialog" aria-label="绩效考核表">
  <div className="drawer-top"><h3><FileText size={17}/>{sheet?.title||'绩效考核表'}</h3><span className="sheet-view-actions">{sheet&&<AssessmentSheetButton data={data} id={id} className="secondary" label="下载 Excel"/>}<button onClick={onClose}>关闭</button></span></div>
  <div className="sheet-view-body">{error?<div className="empty"><b>{error}</b></div>:!sheet?<p className="subtle">正在打开考核表…</p>:<>
   {sheet.note&&<p className="sheet-view-subtitle">{sheet.note}</p>}
   {sheet.sections.map(([name,rows,note]:any,i:number)=><Section key={i} name={name} rows={rows} note={note}/>)}</>}</div>
 </section></div>;
}
