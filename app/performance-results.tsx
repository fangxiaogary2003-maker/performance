'use client';
import {round2} from '../lib/rounding.mjs';
import React from 'react';
import {Download,FileText} from 'lucide-react';
import {canShowSheetExport} from './assessment-sheet-button';
import {ResponsiveContainer,LineChart,Line,XAxis,YAxis,CartesianGrid,Tooltip,Legend} from 'recharts';
// Published results of one person: the signed-in employee on 我的绩效, or the picked employee in 绩效报告.
const ITEMS:[string,string][]=[['total','总分'],['work','工作任务（OKR）'],['quality','综合素质'],['collaboration','跨部门评分']];
// 有季度考核结果时，多列出季度考核才有的维度；价值观与综合素质是同一列。
const QUARTER_EXTRA:[string,string][]=[['profit','公司季度利润'],['talent','人才建设']];
const itemsOf=(rows:any[])=>rows.some(r=>r.kind==='quarter')?[...ITEMS.map(([k,l]):[string,string]=>[k,k==='quality'?(rows.every(r=>r.kind==='quarter')?'价值观':'综合素质 / 价值观'):l]),...QUARTER_EXTRA]:ITEMS;
const COLORS=['#1f6f50','#2f6fb5','#c27c1a','#8a4fb3','#c0453a','#3a9aa6','#7a8b2e','#b3477a','#5a6270','#d0a21f'];
const kindSuffix=(r:any)=>r.kind==='quarter'?'（季度考核）':r.kind==='regular'?'（转正考核）':'';
const monthLabel=(m:string)=>m?`${m.slice(0,4)}年${Number(m.slice(5))}月`:'—';
const fmt=(v:any)=>v===null||v===undefined?'—':String(round2(Number(v)));
const STATUS:any={published:'已发布',archived:'已归档',imported:'历史导入'};
function Empty({text}:{text:string}){return <div className="empty"><b>{text}</b></div>;}
function ItemTrend({rows}:{rows:any[]}){
 const data=rows.map(r=>({month:monthLabel(r.month)+(r.kind?kindSuffix(r):''),...r.scores}));
 const shown=itemsOf(rows).filter(([k])=>rows.some(r=>r.scores[k]!=null));
 if(!shown.length)return <Empty text="这些结果没有可展示的分数。"/>;
 return <ResponsiveContainer width="100%" height={300}><LineChart data={data} margin={{top:10,right:20,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="month" tick={{fontSize:11}}/><YAxis domain={[0,100]} tick={{fontSize:11}} width={36}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>
  {shown.map(([k,label],i)=><Line key={k} type="monotone" dataKey={k} name={label} stroke={COLORS[i]} strokeWidth={k==='total'?3:2} dot={{r:3}} connectNulls animationDuration={700}/>)}
 </LineChart></ResponsiveContainer>;
}
// Newly published results for the signed-in employee, until they confirm having seen them.
function ResultNotice({data,onAck,onSheet}:any){
 const unread=(data.results||[]).filter((r:any)=>r.unread&&r.employeeId===data.user.id);
 if(!unread.length)return null;
 return <div className="result-notice">{unread.map((r:any)=><div key={r.id}><b>你的 {r.month} {r.kind==='quarter'?'季度考核':r.kind==='regular'?'转正考核':'绩效考核'}结果已发布</b><span>总分 {typeof r.scores?.total==='number'?Math.round(r.scores.total*10)/10:'—'}{r.grade?' · 等级 '+r.grade:''}，各项得分见下方结果表。</span>{onSheet&&r.sheet&&<button onClick={()=>onSheet(r.id)}>查看考核表</button>}{onAck&&<button onClick={()=>onAck(r.id)}>我已查看</button>}</div>)}</div>;
}
export function PerformanceResults(props:any){return <><ResultNotice data={props.data} onAck={props.onAck} onSheet={props.onSheet}/><ResultsBody {...props}/></>;}
// 考核表：本人已发布的结果，或管理员 / 负责的HRBP可导出的人员；归档下载：有权查看归档的人员。
const fileLinks=(data:any,onSheet:any,onExport:any)=>({
 sheetOf:(r:any)=>onSheet&&r.sheet&&(r.employeeId===data.user.id||canShowSheetExport(data,{employeeId:r.employeeId,hrbpId:r.hrbpId}))?()=>onSheet(r.id):null,
 archiveOf:(r:any)=>onExport&&r.status==='archived'?(data.archives||[]).find((a:any)=>a.employeeId===r.employeeId&&a.month===r.month&&!a.testOnly):null
});
// “我的绩效”只列本人的结果；下属和其他人员在“绩效报告”查看。
function ResultsBody({data,onExport,onSheet}:any){
 const own=(data.results||[]).filter((r:any)=>r.employeeId===data.user.id);
 if(!own.length)return <section className="panel results-panel"><div className="panel-heading"><h3>我的绩效结果</h3></div><Empty text="你还没有已发布的绩效结果，发布后会在这里显示。"/></section>;
 return <section className="panel results-panel"><div className="panel-heading"><h3>我的绩效结果 <span>{new Set(own.map((r:any)=>r.month)).size} 个月</span></h3></div>
  <p className="results-note">展示你在职期间全部已发布的绩效结果，各项均为百分制。</p>
  <ItemTrend rows={own}/><ResultTable {...fileLinks(data,onSheet,onExport)} rows={[...own].reverse()} onExport={onExport}/></section>;
}
// “绩效报告”的员工报告里：该员工全部已发布结果，含季度、转正考核，可查看考核表和下载归档。
export function PersonResults({data,employeeId,onExport,onSheet}:any){
 const imported=[...(data.reports?.cycles||[]).flatMap((c:any)=>c.records.filter((r:any)=>r.status==='imported').map((r:any)=>({...r,month:c.month}))),...(data.reports?.regulars||[])];
 const rows=[...(data.results||[]),...imported].filter((r:any)=>r.employeeId===employeeId).sort((a:any,b:any)=>b.month.localeCompare(a.month));if(!rows.length)return null;
 return <details className="report-block report-more person-results no-print"><summary>全部已发布结果与考核表（{rows.length} 份，含季度、转正考核和历史导入）</summary><ResultTable {...fileLinks(data,onSheet,onExport)} rows={rows} onExport={onExport}/></details>;
}
function ResultTable({rows,archiveOf,onExport,sheetOf=()=>null}:any){
 const sheets=rows.some((r:any)=>sheetOf(r));
 const items=itemsOf(rows).slice(1),downloads=!!onExport&&rows.some((r:any)=>archiveOf(r));
 if(!rows.length)return null;
 return <div className="table-scroll"><table className="people-table results-table"><thead><tr>{['月份','状态','总分','等级',...items.map(([,l])=>l),...(sheets?['考核表']:[]),...(downloads?['归档下载']:[])].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((r:any)=><tr key={r.id}>
  <td>{monthLabel(r.month)}{kindSuffix(r)}</td><td><span className="badge accepted"><i/>{STATUS[r.status]||r.status}</span></td>
  <td><b>{fmt(r.scores.total)}</b></td><td>{r.grade||'—'}</td>{items.map(([k])=><td key={k}>{fmt(r.scores[k])}</td>)}{sheets&&<td>{(()=>{const open=sheetOf(r);return open?<button className="link-button" onClick={open}><FileText size={12}/>查看</button>:'—';})()}</td>}{downloads&&<td>{(()=>{const ar=archiveOf(r);return ar?<span className="result-downloads"><button className="link-button" onClick={()=>onExport(ar.id,'xlsx')}><Download size={12}/>Excel</button><button className="link-button" onClick={()=>onExport(ar.id,'pdf')}><Download size={12}/>PDF</button></span>:'—';})()}</td>}
 </tr>)}</tbody></table></div>;
}
