'use client';
import React,{useMemo,useState} from 'react';
import {Download,FileText} from 'lucide-react';
import {canShowSheetExport} from './assessment-sheet-button';
import {ResponsiveContainer,LineChart,Line,BarChart,Bar,XAxis,YAxis,CartesianGrid,Tooltip,Legend} from 'recharts';
// Performance results query: own results for employees; every subordinate and every cycle for managers,
// HRBPs, result viewers and admins. Charts: by person (all items over time), by month (everyone in that month),
// by item (one item over time, one line per person).
const ITEMS:[string,string][]=[['total','总分'],['work','工作任务（OKR）'],['quality','综合素质'],['collaboration','跨部门评分']];
const ITEM_LABEL:any=Object.fromEntries(ITEMS);
const COLORS=['#1f6f50','#2f6fb5','#c27c1a','#8a4fb3','#c0453a','#3a9aa6','#7a8b2e','#b3477a','#5a6270','#d0a21f'];
const MAX_LINES=10;
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
const kindSuffix=(r:any)=>r.kind==='quarter'?'（季度考核）':r.kind==='regular'?'（转正考核）':'';
const monthLabel=(m:string)=>m?`${m.slice(0,4)}年${Number(m.slice(5))}月`:'—';
const fmt=(v:any)=>v===null||v===undefined?'—':Number(v).toFixed(Number.isInteger(v)?0:1);
const STATUS:any={published:'已发布',archived:'已归档'};
function Empty({text}:{text:string}){return <div className="empty"><b>{text}</b></div>;}
function ItemTrend({rows}:{rows:any[]}){
 const data=rows.map(r=>({month:monthLabel(r.month)+(r.kind?kindSuffix(r):''),...r.scores}));
 const shown=ITEMS.filter(([k])=>rows.some(r=>r.scores[k]!==null));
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
function ResultsBody({data,compact,onExport,onSheet}:any){
 // 考核表：本人已发布的结果，或管理员 / 负责的HRBP可导出的人员。
 const sheetOf=(r:any)=>onSheet&&r.sheet&&(r.employeeId===data.user.id||canShowSheetExport(data,{employeeId:r.employeeId,hrbpId:r.hrbpId}))?()=>onSheet(r.id):null;
 const archiveOf=(r:any)=>onExport&&r.status==='archived'?(data.archives||[]).find((a:any)=>a.employeeId===r.employeeId&&a.month===r.month&&!a.testOnly):null;
 const rows:any[]=data.results||[],u=data.user;
 const people=useMemo(()=>{const map=new Map<string,any>();for(const r of rows)map.set(r.employeeId,{id:r.employeeId,name:r.name,department:r.department});return [...map.values()].sort((a,b)=>compare(a.department,b.department)||compare(a.name,b.name));},[rows]);
 const months=useMemo(()=>[...new Set(rows.map(r=>r.month))].sort(),[rows]);
 const departments=useMemo(()=>[...new Set(people.map(p=>p.department||'未设置部门'))].sort(compare),[people]);
 const others=people.some(p=>p.id!==u.id);
 const [mode,SM]=useState('person'),[dept,SD]=useState(''),[personId,SP]=useState(''),[month,SMo]=useState(''),[item,SI]=useState('total'),[from,SF]=useState(''),[to,ST]=useState('');
 const inDept=(r:any)=>!dept||(r.department||'未设置部门')===dept,inRange=(r:any)=>(!from||r.month>=from)&&(!to||r.month<=to);
 const deptPeople=people.filter(inDept);
 const person=personId&&deptPeople.some(p=>p.id===personId)?personId:(deptPeople.find(p=>p.id===u.id)||deptPeople[0])?.id||'';
 const selectedMonth=month&&months.includes(month)?month:months.at(-1)||'';
 const filtered=rows.filter(r=>inDept(r)&&inRange(r));
 if(!rows.length)return <section className="panel results-panel"><div className="panel-heading"><h3>绩效结果查询</h3></div><Empty text={others?'暂无已发布的绩效结果。':'你还没有已发布的绩效结果，发布后会在这里显示。'}/></section>;
 // Personal view: employees, or anyone whose visible results are only their own.
 if(!others||compact){const own=rows.filter(r=>r.employeeId===u.id);return <section className="panel results-panel"><div className="panel-heading"><h3>绩效结果查询 <span>{own.length} 个月</span></h3></div>
  <p className="results-note">展示你在职期间全部已发布的月度绩效结果，各项均为百分制。</p>
  {own.length?<><ItemTrend rows={own}/><ResultTable sheetOf={sheetOf} rows={[...own].reverse()} showPerson={false} archiveOf={archiveOf} onExport={onExport}/></>:<Empty text="你还没有已发布的绩效结果。"/>}</section>;}
 const personRows=filtered.filter(r=>r.employeeId===person);
 const monthRows=rows.filter(r=>inDept(r)&&r.month===selectedMonth).sort((a,b)=>compare(a.department,b.department)||compare(a.name,b.name));
 const itemPeople=deptPeople.filter(p=>filtered.some(r=>r.employeeId===p.id&&r.scores[item]!==null));
 const linePeople=itemPeople.slice(0,MAX_LINES);
 const itemData=[...new Set(filtered.map(r=>r.month))].sort().map(m=>({month:monthLabel(m),...Object.fromEntries(linePeople.map(p=>[p.id,filtered.find(r=>r.month===m&&r.employeeId===p.id)?.scores[item]??null]))}));
 const tableRows=(mode==='person'?personRows:mode==='month'?monthRows:filtered).slice().sort((a,b)=>compare(b.month,a.month)||compare(a.department,b.department)||compare(a.name,b.name));
 return <section className="panel results-panel"><div className="panel-heading"><h3>绩效结果查询 <span>{people.length} 人 · {months.length} 个月</span></h3></div>
  <p className="results-note">可查看{u.roles.includes('admin')||u.roles.includes('viewer')?'全部人员':'你有权查看的下属人员'}所有考核周期已发布的结果，各项均为百分制。</p>
  <div className="results-modes" role="tablist">{[['person','按人'],['month','按月'],['item','按评分大项']].map(([k,l])=><button key={k} role="tab" aria-selected={mode===k} className={mode===k?'selected':''} onClick={()=>SM(k)}>{l}</button>)}</div>
  <div className="results-tools">
   <select aria-label="筛选部门" value={dept} onChange={e=>SD(e.target.value)}><option value="">全部部门</option>{departments.map(d=><option key={d} value={d}>{d}</option>)}</select>
   {mode==='person'&&<select aria-label="选择人员" value={person} onChange={e=>SP(e.target.value)}>{deptPeople.map(p=><option key={p.id} value={p.id}>{p.name}{p.id===u.id?'（本人）':''} · {p.department||'未设置部门'}</option>)}</select>}
   {mode==='month'&&<select aria-label="选择月份" value={selectedMonth} onChange={e=>SMo(e.target.value)}>{[...months].reverse().map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select>}
   {mode==='item'&&<select aria-label="选择评分大项" value={item} onChange={e=>SI(e.target.value)}>{ITEMS.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>}
   {mode!=='month'&&<><select aria-label="开始月份" value={from} onChange={e=>SF(e.target.value)}><option value="">起始：最早</option>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select><select aria-label="结束月份" value={to} onChange={e=>ST(e.target.value)}><option value="">截止：最近</option>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select></>}
  </div>
  <div className="results-chart">
   {mode==='person'&&(personRows.length?<ItemTrend rows={personRows}/>:<Empty text="所选范围内没有该人员的结果。"/>)}
   {mode==='month'&&(monthRows.length?<div className="results-scroll"><div style={{minWidth:Math.max(560,monthRows.length*70)}}><ResponsiveContainer width="100%" height={320}><BarChart data={monthRows.map(r=>({name:r.name,...r.scores}))} margin={{top:10,right:20,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="name" tick={{fontSize:11}} interval={0}/><YAxis domain={[0,100]} tick={{fontSize:11}} width={36}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>{ITEMS.filter(([k])=>monthRows.some(r=>r.scores[k]!==null)).map(([k,l],i)=><Bar key={k} dataKey={k} name={l} fill={COLORS[ITEMS.findIndex(x=>x[0]===k)]} radius={[3,3,0,0]} animationDuration={700}/>)}</BarChart></ResponsiveContainer></div></div>:<Empty text="该月没有已发布的结果。"/>)}
   {mode==='item'&&(linePeople.length?<><ResponsiveContainer width="100%" height={320}><LineChart data={itemData} margin={{top:10,right:20,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="month" tick={{fontSize:11}}/><YAxis domain={[0,100]} tick={{fontSize:11}} width={36}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>{linePeople.map((p,i)=><Line key={p.id} type="monotone" dataKey={p.id} name={p.name} stroke={COLORS[i%COLORS.length]} strokeWidth={2} dot={{r:3}} connectNulls animationDuration={700}/>)}</LineChart></ResponsiveContainer>{itemPeople.length>MAX_LINES&&<p className="results-note">共 {itemPeople.length} 人，图中显示前 {MAX_LINES} 人；请按部门筛选缩小范围，下方表格列出全部人员。</p>}</>:<Empty text={`所选范围内没有“${ITEM_LABEL[item]}”的分数。`}/>)}
  </div>
  <ResultTable sheetOf={sheetOf} rows={tableRows} showPerson={mode!=='person'} archiveOf={archiveOf} onExport={onExport}/>
 </section>;
}
function ResultTable({rows,showPerson,archiveOf,onExport,sheetOf=()=>null}:any){
 const sheets=rows.some((r:any)=>sheetOf(r));
 const downloads=!!onExport&&rows.some((r:any)=>archiveOf(r));
 if(!rows.length)return null;
 return <div className="table-scroll"><table className="people-table results-table"><thead><tr>{[...(showPerson?['姓名','部门']:[]),'月份','状态','总分','等级',...ITEMS.slice(1).map(([,l])=>l),...(sheets?['考核表']:[]),...(downloads?['归档下载']:[])].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}>
  {showPerson&&<><td><b>{r.name}</b></td><td>{r.department||'—'}</td></>}<td>{monthLabel(r.month)}</td><td><span className="badge accepted"><i/>{STATUS[r.status]||r.status}</span></td>
  <td><b>{fmt(r.scores.total)}</b></td><td>{r.grade||'—'}</td>{ITEMS.slice(1).map(([k])=><td key={k}>{fmt(r.scores[k])}</td>)}{sheets&&<td>{(()=>{const open=sheetOf(r);return open?<button className="link-button" onClick={open}><FileText size={12}/>查看</button>:'—';})()}</td>}{downloads&&<td>{(()=>{const ar=archiveOf(r);return ar?<span className="result-downloads"><button className="link-button" onClick={()=>onExport(ar.id,'xlsx')}><Download size={12}/>Excel</button><button className="link-button" onClick={()=>onExport(ar.id,'pdf')}><Download size={12}/>PDF</button></span>:'—';})()}</td>}
 </tr>)}</tbody></table></div>;
}
