'use client';
import {round2} from '../lib/rounding.mjs';
import React,{useMemo,useState} from 'react';
import {ResponsiveContainer,LineChart,Line,BarChart,Bar,XAxis,YAxis,CartesianGrid,Tooltip,Legend} from 'recharts';
import {Search} from 'lucide-react';
import {personSummaries,personReport,monthStats,itemStats,deptMonthMatrix,REPORT_ITEMS} from '../lib/performance-report.mjs';
// 绩效报告的三个区域：员工报告、均值分析、单项得分（部门报告在 performance-report.tsx）。
// All areas use finished results only (已发布 / 已归档 / 历史导入); in-progress forms are listed but not averaged.
const COLORS:any={total:'#1f6f50',work:'#2f6fb5',quality:'#c27c1a',collaboration:'#8a4fb3',dept:'#8fb7a3',all:'#b9c7bf'};
const monthLabel=(m:string)=>m?`${m.slice(0,4)}年${Number(m.slice(5))}月`:'—';
const shortMonth=(m:string)=>m?`${m.slice(2,4)}.${m.slice(5)}`:'';
const fmt=(v:any)=>v===null||v===undefined?'—':String(round2(Number(v)));
const diff=(a:any,b:any)=>a===null||b===null||a===undefined||b===undefined?null:Math.round((a-b)*10)/10;
const STATUS:any={active:'进行中',published:'已发布',archived:'已归档',imported:'历史导入'};
const ITEM_NAME:any=Object.fromEntries(REPORT_ITEMS);
function Delta({v}:{v:number|null}){if(v===null)return <small className="subtle">—</small>;return <small className={v>0?'delta up':v<0?'delta down':'delta'}>{v>0?'+':''}{v}</small>;}
// 季度考核、试用期员工的标记；季度考核附带它特有的两项得分。
export function RecordTags({r}:any){return <>{r.kind==='quarter'&&<em className="etype-tag">季度</em>}{r.etype==='probation'&&r.category!=='production'&&<em className="etype-tag">试用期</em>}{r.kind==='quarter'&&r.scores&&(r.scores.profit!=null||r.scores.talent!=null)&&<small>公司季度利润 {fmt(r.scores.profit)} · 人才建设 {fmt(r.scores.talent)}</small>}</>;}
// Score colour band used by heat cells and badges.
export const heat=(v:any)=>v===null||v===undefined?'':v>=90?'h4':v>=80?'h3':v>=70?'h2':'h1';
function Stat({label,value,note}:any){return <div><small>{label}</small><b>{value}</b>{note&&<span>{note}</span>}</div>;}

// Horizontal bars (department averages etc.); click a row when onClick is given.
export function Bars({rows,max=100,onClick,unit=''}:any){
 const top=Math.max(max,...rows.map((r:any)=>r.value||0));
 return <div className="ra-bars">{rows.map((r:any)=><div key={r.name} className={'ra-bar'+(onClick?' is-link':'')} onClick={onClick?()=>onClick(r):undefined}>
  <span className="ra-bar-name" title={r.name}>{r.name}</span><span className="ra-bar-track"><i className={heat(r.value)} style={{width:(r.value===null?0:Math.max(2,r.value*100/top))+'%'}}/></span><b>{fmt(r.value)}{unit}</b>{r.note&&<small>{r.note}</small>}</div>)}
  {!rows.length&&<p className="subtle">暂无数据</p>}</div>;
}

// ---- 员工报告 ----
export function EmployeeArea({records,allRecords,picked,onPick,extra}:any){
 const [q,Q]=useState('');
 const list=useMemo(()=>{const sum=new Map(personSummaries(records).map((p:any)=>[p.employeeId,p])),seen=new Map<string,any>();
  for(const r of records)seen.set(r.employeeId,{employeeId:r.employeeId,name:r.name,department:r.department});
  return [...seen.values()].map(p=>({...p,department:sum.get(p.employeeId)?.department||p.department,total:sum.get(p.employeeId)?.avg?.total??null}))
   .sort((a,b)=>a.department.localeCompare(b.department,'zh-CN')||a.name.localeCompare(b.name,'zh-CN'));},[records]);
 const current=list.some(p=>p.employeeId===picked)?picked:list[0]?.employeeId;
 const rep:any=useMemo(()=>current?personReport(allRecords,current):null,[allRecords,current]);
 const ql=q.trim().toLowerCase(),shown=list.filter(p=>!ql||(p.name+' '+p.department).toLowerCase().includes(ql));
 const groups=new Map<string,any[]>();for(const p of shown){if(!groups.has(p.department))groups.set(p.department,[]);groups.get(p.department)!.push(p);}
 const s=rep?.summary,trend=rep?.months.filter((m:any)=>m.status!=='active').map((m:any)=>({month:monthLabel(m.month),self:m.scores?.total??null,dept:m.deptAvg,all:m.allAvg}))||[];
 return <div className="ra-person">
  <aside className="ra-person-list">
   <label className="roster-search"><Search size={14}/><input placeholder={'搜索姓名或部门（'+list.length+' 人）'} value={q} onChange={e=>Q(e.target.value)}/></label>
   <div className="ra-person-scroll">{[...groups].map(([d,ps])=><div key={d}><h5 title={d}>{d.split(' > ').at(-1)}</h5>{ps.map(p=><button type="button" key={p.employeeId} className={'ra-person-item'+(p.employeeId===current?' is-on':'')} onClick={()=>onPick(p.employeeId)}><span>{p.name}</span><b className={heat(p.total)}>{fmt(p.total)}</b></button>)}</div>)}
    {!shown.length&&<p className="subtle">没有匹配的员工</p>}</div>
  </aside>
  <div className="ra-person-main">{!rep?<p className="report-note">所选范围内没有员工记录。</p>:<>
   <div className="ra-person-head"><div><h4>{rep.name}</h4><small>{rep.department}</small></div>{s&&<span className={'ra-score '+heat(s.avg.total)}>{fmt(s.avg.total)}<small>平均总分</small></span>}</div>
   {s?<>
    <div className="report-kpis ra-stats">
     <Stat label="已出结果" value={s.months} note="个月份"/>
     <Stat label="部门排名" value={rep.rank?.dept?rep.rank.dept+' / '+rep.rank.deptOf:'—'} note="按平均总分"/>
     <Stat label="全员排名" value={rep.rank?.overall?rep.rank.overall+' / '+rep.rank.overallOf:'—'} note="你可查看的人员"/>
     <Stat label="最高 / 最低" value={fmt(s.best)+' / '+fmt(s.worst)} note="单月总分"/>
    </div>
    <div className="report-block"><h4>各项得分对比 <small>本人 · 部门均值 · 全员均值</small></h4>
     <div className="ra-compare">{REPORT_ITEMS.map(([k,l]:any)=>{const v=[s.avg[k],rep.deptAvg[k],rep.allAvg[k]],top=Math.max(100,...v.map(x=>x||0));return <div key={k} className="ra-compare-row">
      <span className="ra-compare-name">{l}</span>
      <span className="ra-compare-bars">{[['本人',v[0],COLORS[k]],['部门',v[1],COLORS.dept],['全员',v[2],COLORS.all]].map(([n,x,c]:any)=><span key={n}><small>{n}</small><span className="ra-bar-track"><i style={{width:(x===null?0:x*100/top)+'%',background:c}}/></span><b>{fmt(x)}</b></span>)}</span>
      <span className="ra-compare-diff">比部门 <Delta v={diff(v[0],v[1])}/></span></div>;})}</div></div>
    {trend.length>1&&<div className="report-block"><h4>总分趋势</h4><div className="report-chart"><ResponsiveContainer width="100%" height={220}><LineChart data={trend} margin={{top:10,right:20,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="month" tick={{fontSize:11}}/><YAxis domain={['auto','auto']} tick={{fontSize:11}} width={32}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>
     <Line dataKey="self" name="本人" stroke={COLORS.total} strokeWidth={3} dot={{r:3}} connectNulls/><Line dataKey="dept" name="部门均值" stroke={COLORS.dept} strokeDasharray="5 4" dot={false} connectNulls/><Line dataKey="all" name="全员均值" stroke={COLORS.all} strokeDasharray="2 4" dot={false} connectNulls/></LineChart></ResponsiveContainer></div></div>}
   </>:<p className="report-note">所选时间段内该员工还没有已出结果的考核（只有进行中的考核单）。</p>}
   <div className="report-block"><h4>逐月明细</h4><div className="table-scroll"><table className="people-table report-table"><thead><tr><th>月份</th><th>状态</th>{REPORT_ITEMS.map(([k,l]:any)=><th key={k}>{l}</th>)}<th>等级</th><th>部门均值</th><th>比部门</th></tr></thead>
    <tbody>{rep.months.map((m:any)=><tr key={m.id}><td>{monthLabel(m.month)}<RecordTags r={m}/></td><td>{STATUS[m.status]||m.status}</td>{REPORT_ITEMS.map(([k]:any)=><td key={k}>{m.scores?<b>{fmt(m.scores[k])}</b>:'—'}</td>)}<td>{m.grade||'—'}</td><td>{fmt(m.deptAvg)}</td><td><Delta v={diff(m.scores?.total,m.deptAvg)}/></td></tr>)}</tbody></table></div></div>
   {extra?.(current)}
  </>}</div>
 </div>;
}

// ---- 均值分析 ----
export function AverageArea({records,report,level,subName}:any){
 const months=useMemo(()=>monthStats(records),[records]),matrix=useMemo(()=>deptMonthMatrix(records,level),[records,level]);
 const multi=months.length>1;
 return <>
  <div className="report-block"><h4>月度均值 <small>只统计已出结果的考核</small></h4><div className="table-scroll"><table className="people-table report-table ra-avg-table"><thead><tr><th>月份</th><th>参与人数</th><th>已出结果</th><th>平均总分</th><th>中位数</th><th>最高</th><th>最低</th>{REPORT_ITEMS.slice(1).map(([k,l]:any)=><th key={k}>{l}</th>)}</tr></thead>
   <tbody>{months.map((m:any)=><tr key={m.month}><td><b>{monthLabel(m.month)}</b></td><td>{m.people}</td><td>{m.finished}</td><td><span className={'ra-chip '+heat(m.avg)}>{fmt(m.avg)}</span></td><td>{fmt(m.median)}</td><td>{fmt(m.max)}</td><td>{fmt(m.min)}</td>{REPORT_ITEMS.slice(1).map(([k]:any)=><td key={k}>{fmt(m.items[k])}</td>)}</tr>)}</tbody>
   {multi&&<tfoot><tr><td><b>区间合计</b></td><td>{report.people}</td><td>{report.published}</td><td><span className={'ra-chip '+heat(report.total.avg)}>{fmt(report.total.avg)}</span></td><td>{fmt(report.total.median)}</td><td>{fmt(report.total.max)}</td><td>{fmt(report.total.min)}</td>{REPORT_ITEMS.slice(1).map(([k]:any)=><td key={k}>{fmt(report.items[k])}</td>)}</tr></tfoot>}</table></div></div>
  {multi&&<div className="report-block"><h4>均值趋势</h4><div className="report-chart"><ResponsiveContainer width="100%" height={240}><LineChart data={months.map((m:any)=>({month:monthLabel(m.month),total:m.avg,...Object.fromEntries(REPORT_ITEMS.slice(1).map(([k]:any)=>[k,m.items[k]]))}))} margin={{top:10,right:20,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="month" tick={{fontSize:11}}/><YAxis domain={['auto','auto']} tick={{fontSize:11}} width={32}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>
   {REPORT_ITEMS.map(([k,l]:any)=><Line key={k} type="monotone" dataKey={k} name={l} stroke={COLORS[k]} strokeWidth={k==='total'?3:2} dot={{r:3}} connectNulls/>)}</LineChart></ResponsiveContainer></div></div>}
  <div className="report-block"><h4>{subName} × 月份 平均总分 <small><span className="ra-legend"><i className="h4"/>90+<i className="h3"/>80—89<i className="h2"/>70—79<i className="h1"/>&lt;70</span></small></h4>
   <div className="table-scroll"><table className="people-table report-table ra-heat"><thead><tr><th>{subName}</th>{matrix.months.map((m:string)=><th key={m}>{multi?shortMonth(m):monthLabel(m)}</th>)}{multi&&<th>区间均值</th>}<th>人次</th></tr></thead>
    <tbody>{matrix.rows.map((r:any)=><tr key={r.name}><td><b>{r.name}</b></td>{matrix.months.map((m:string)=><td key={m} className={heat(r.cells[m])}>{fmt(r.cells[m])}</td>)}{multi&&<td className={heat(r.avg)}><b>{fmt(r.avg)}</b></td>}<td>{r.count}</td></tr>)}
     {!matrix.rows.length&&<tr><td colSpan={3+matrix.months.length} className="subtle">所选范围内尚无已出结果的考核</td></tr>}</tbody></table></div></div>
 </>;
}

// ---- 单项得分 ----
export function ItemArea({records,level,subName,onPick}:any){
 const [item,It]=useState('total'),[desc,Ds]=useState(true),[q,Q]=useState('');
 const st:any=useMemo(()=>itemStats(records,item,level+1),[records,item,level]);
 const ql=q.trim().toLowerCase(),ranking=(desc?st.ranking:[...st.ranking].reverse()).filter((p:any)=>!ql||(p.name+' '+p.department).toLowerCase().includes(ql));
 return <>
  <div className="ra-seg no-print" role="radiogroup" aria-label="选择考核项目">{REPORT_ITEMS.map(([k,l]:any)=><button type="button" role="radio" aria-checked={item===k} key={k} className={item===k?'is-on':''} onClick={()=>It(k)}><i style={{background:COLORS[k]}}/>{l}</button>)}</div>
  <div className="report-kpis ra-stats"><Stat label={ITEM_NAME[item]+'均值'} value={fmt(st.avg)} note={st.count+' 人次'}/><Stat label="中位数" value={fmt(st.median)}/><Stat label="最高" value={fmt(st.max)}/><Stat label="最低" value={fmt(st.min)}/></div>
  {!st.count?<p className="report-note">所选范围内没有{ITEM_NAME[item]}的已出结果。</p>:<>
   <div className="ra-two">
    <div className="report-block"><h4>分数分布 <small>人次</small></h4><div className="report-chart"><ResponsiveContainer width="100%" height={220}><BarChart data={st.bins} margin={{top:10,right:10,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8" vertical={false}/><XAxis dataKey="label" tick={{fontSize:11}}/><YAxis allowDecimals={false} tick={{fontSize:11}} width={28}/><Tooltip formatter={(v:any)=>[v+' 人次','人次']}/><Bar dataKey="count" fill={COLORS[item]} radius={[4,4,0,0]} maxBarSize={42}/></BarChart></ResponsiveContainer></div></div>
    <div className="report-block"><h4>{subName}均值 <small>从高到低</small></h4><Bars rows={st.departments.map((d:any)=>({name:d.name,value:d.avg,note:d.count+' 人次'}))}/></div>
   </div>
   <div className="report-block"><h4>员工排名 <small>按所选时间段的平均{ITEM_NAME[item]} · 点击姓名查看员工报告</small></h4>
    <div className="roster-tools no-print"><label className="roster-search"><Search size={14}/><input placeholder="搜索姓名或部门" value={q} onChange={e=>Q(e.target.value)}/></label><button type="button" onClick={()=>Ds(!desc)}>{desc?'从高到低':'从低到高'}</button></div>
    <div className="table-scroll ra-rank"><table className="people-table report-table"><thead><tr><th>排名</th><th>员工</th><th>部门</th><th>{ITEM_NAME[item]}</th><th>月份数</th></tr></thead>
     <tbody>{ranking.map((p:any)=><tr key={p.employeeId}><td><span className={'ra-rank-no'+(p.rank<=3?' top':'')}>{p.rank}</span></td><td><button type="button" className="text-button" onClick={()=>onPick(p.employeeId)}><b>{p.name}</b></button></td><td><small>{p.department}</small></td><td><span className={'ra-chip '+heat(p.value)}>{fmt(p.value)}</span></td><td>{p.months}</td></tr>)}
      {!ranking.length&&<tr><td colSpan={5} className="subtle">没有匹配的员工</td></tr>}</tbody></table></div></div>
  </>}
 </>;
}
