'use client';
import React,{useState} from 'react';
import {Search,ChevronDown,ChevronRight} from 'lucide-react';
import {completedResults,COMPLETED_COLUMNS} from '../lib/completed-results.mjs';
import {AssessmentSheetButton} from './assessment-sheet-button';
import {Hint} from './hint';
const show=(v:any)=>v===null||v===undefined?'—':v;
const gradeClass=(g:string)=>/优秀/.test(g)?'is-top':/不合格/.test(g)?'is-low':/待改进|需改进/.test(g)?'is-warn':g?'is-ok':'';
// 已完成考核：评分齐全或已发布员工的各项得分，便于在进度页直接核对结果。
export function CompletedResults({rows,hrbp,sheetData,onOpen}:any){
 const [open,O]=useState(true),[view,V]=useState('all'),[query,Q]=useState(''),[sort,S]=useState('score_desc');
 const {stats,rows:list}=completedResults(rows,{view,query,sort});
 return <section className="panel completed-results"><div className="panel-heading"><h3><button type="button" className="completed-toggle" aria-expanded={open} onClick={()=>O(!open)}>{open?<ChevronDown size={16}/>:<ChevronRight size={16}/>}已完成考核{hrbp?'（我负责的员工）':''}</button> <span>评分齐全或已发布 {stats.count} 人</span></h3></div>
  {open&&<div className="setting-bottom">
   <div className="completed-summary">{[['已完成',stats.count,'人'],['已发布',stats.published,'人'],['评分齐全待发布',stats.pending,'人'],['平均总分',show(stats.average),'']].map(([l,v,u])=><div key={l as string}><span>{l}</span><b>{v}{u&&<small>{u}</small>}</b></div>)}
    <div className="completed-grades"><span>等级分布</span><p>{Object.keys(stats.grades).length?Object.entries(stats.grades).map(([g,n])=><em key={g} className={gradeClass(g)}>{g} {n as number}</em>):<i>暂无</i>}</p></div></div>
   <Hint>只列出评分已经齐全（待发布）或已发布结果的员工；待发布的分数为当前测算值，以发布结果为准。点姓名可打开考核表。</Hint>
   <div className="report-filters"><div className="segmented" role="tablist" aria-label="已完成考核范围">{[['all','全部'],['published','已发布'],['pending','待发布']].map(([k,l])=><button key={k} type="button" role="tab" aria-selected={view===k} className={view===k?'active':''} onClick={()=>V(k)}>{l}</button>)}</div>
    <label className="search-box"><Search size={16}/><input aria-label="搜索已完成考核" placeholder="搜索员工、部门或等级" value={query} onChange={e=>Q(e.target.value)}/></label>
    <select aria-label="排序已完成考核" value={sort} onChange={e=>S(e.target.value)}><option value="score_desc">总分从高到低</option><option value="score_asc">总分从低到高</option><option value="dept">按部门</option></select></div>
   <div className="table-scroll"><table className="people-table completed-table"><thead><tr><th>员工 / 部门</th>{COMPLETED_COLUMNS.map(([k,l])=><th key={k} className="num">{l}</th>)}<th className="num">总分</th><th>等级</th><th>状态</th>{sheetData&&<th>考核表</th>}</tr></thead>
    <tbody>{list.map((r:any)=><tr key={r.id}><td>{(()=>{const inner=<><b>{r.name}</b><small>{[r.departmentPath,r.position].filter(Boolean).join(' · ')}</small></>;return onOpen?<button type="button" className="progress-person" title="打开考核表" onClick={()=>onOpen(r.id)}>{inner}</button>:inner;})()}</td>
     {COMPLETED_COLUMNS.map(([k])=><td key={k} className="num">{show(r[k])}</td>)}<td className="num"><b>{show(r.score)}</b></td><td>{r.grade?<span className={'completed-grade '+gradeClass(r.grade)} title={r.gradeReason}>{r.grade}</span>:'—'}</td>
     <td><span className={'badge '+(r.published?'accepted':'planned')}>{r.published?r.status:'待发布'}</span>{r.publishedAt&&<small className="completed-date">{new Date(r.publishedAt).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})}</small>}</td>
     {sheetData&&<td><AssessmentSheetButton data={sheetData} id={r.id} className="row-nudge"/></td>}</tr>)}
     {!list.length&&<tr><td colSpan={9+(sheetData?1:0)} className="subtle">{stats.count?'当前筛选下没有员工':'本月还没有评分齐全或已发布的员工'}</td></tr>}</tbody></table></div>
  </div>}</section>;
}
