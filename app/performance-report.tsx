'use client';
import {round2} from '../lib/rounding.mjs';
import React,{useMemo,useState} from 'react';
import {ResponsiveContainer,LineChart,Line,XAxis,YAxis,CartesianGrid,Tooltip,Legend} from 'recharts';
import {Printer,ChevronRight,ChevronDown,RotateCcw,Building2,UserRound,Activity,ListOrdered} from 'lucide-react';
import {PersonResults} from './performance-results';
import {EmployeeArea,AverageArea,ItemArea,Bars,RecordTags} from './report-areas';
import {buildReport,departmentOptions,deptKey,REPORT_ITEMS,DEPT_LEVELS,REPORT_POPULATIONS,reportFor} from '../lib/performance-report.mjs';
// Performance report with a chosen scope: department level, employees, month range and assessment items.
// Layout: shared filters · key figures · four areas (tabs): 部门报告 · 员工报告 · 均值分析 · 单项得分 · notes.
const AREAS:any[]=[['dept','部门报告','部门对比、分数段与名单',Building2],['person','员工报告','个人得分、排名与趋势',UserRound],['avg','均值分析','月度均值、部门×月份',Activity],['item','单项得分','分布、部门均值与排名',ListOrdered]];
const COLORS:any={total:'#1f6f50',work:'#2f6fb5',quality:'#c27c1a',collaboration:'#8a4fb3',prev:'#b9c7bf'};
const monthLabel=(m:string)=>m?`${m.slice(0,4)}年${Number(m.slice(5))}月`:'—';
const rangeLabel=(ms:string[])=>!ms.length?'—':ms.length===1?monthLabel(ms[0]):monthLabel(ms[0])+' — '+monthLabel(ms.at(-1)!);
const fmt=(v:any)=>v===null||v===undefined?'—':String(round2(Number(v)));
const pct=(a:number,b:number)=>b?Math.round(a*1000/b)/10+'%':'—';
const delta=(a:any,b:any)=>a===null||b===null||a===undefined||b===undefined?null:Math.round((a-b)*10)/10;
function Delta({v}:{v:number|null}){if(v===null)return <small className="subtle">—</small>;return <small className={v>0?'delta up':v<0?'delta down':'delta'}>{v>0?'+':''}{v}</small>;}
const gradeText=(g:any)=>Object.keys(g||{}).length?Object.entries(g).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k} ${v}`).join(' · '):'—';
const STATUS:any={active:'进行中',published:'已发布',archived:'已归档',imported:'历史导入'};
export function PerformanceReport({data,onExport,onSheet}:any){
 // 职员与产线员工分开出报告：产线员工有单独的定级标准，不进入职员的统计和“高绩效”名单。
 const full=data.reports,[pop,Pop]=useState(()=>{const has=(k:string)=>(full?.cycles||[]).some((c:any)=>c.records.some((r:any)=>(r.category||'staff')===k));return !has('staff')&&has('production')?'production':'staff';}),rep=useMemo(()=>reportFor(full,pop),[full,pop]),cycles:any[]=rep?.cycles||[];
 const popCount=(k:string)=>new Set((full?.cycles||[]).flatMap((c:any)=>c.records.filter((r:any)=>(r.category||'staff')===k).map((r:any)=>r.employeeId))).size;
 const latest=[...cycles].reverse().find(c=>c.records.some((r:any)=>r.status!=='active'))||cycles.at(-1);
 const [from,Fr]=useState<string>(latest?.month||''),[to,To]=useState<string>(latest?.month||''),[level,Lv]=useState(0),[dept,D]=useState(''),[employees,E]=useState<string[]>([]),[items,I]=useState<string[]>(REPORT_ITEMS.map(([k])=>k)),[who,W]=useState(''),[area,A]=useState('dept'),[person,Pp]=useState('');
 const months=[...new Set<string>([...cycles.map(c=>c.month),...(rep?.regulars||[]).map((x:any)=>x.month)])].sort(),lo=from&&to&&from>to?to:from,hi=from&&to&&from>to?from:to;
 const inRange=useMemo(()=>cycles.filter(c=>(!lo||c.month>=lo)&&(!hi||c.month<=hi)).flatMap(c=>c.records),[cycles,lo,hi]);
 const deptOptions=useMemo(()=>departmentOptions(inRange,level),[inRange,level]),activeDept=level>0&&deptOptions.includes(dept)?dept:'';
 const people=useMemo(()=>{const m=new Map<string,any>();for(const r of inRange)if(level<=0||!activeDept||deptKey(r.path,level)===activeDept)m.set(r.employeeId,{id:r.employeeId,name:r.name,dept:r.path.join(' > ')});return [...m.values()].sort((a,b)=>a.dept.localeCompare(b.dept,'zh-CN')||a.name.localeCompare(b.name,'zh-CN'));},[inRange,level,activeDept]);
 const chosen=employees.filter(id=>people.some(p=>p.id===id));
 const production=pop==='production',r=useMemo(()=>buildReport(rep,{from:lo,to:hi,level,dept:activeDept,employees:chosen,attentionBelow:production?90:null}),[rep,lo,hi,level,activeDept,chosen.join(','),production]);
 // Employee area compares with the whole visible population, not only the filtered people.
 const allRecords=useMemo(()=>buildReport(rep,{from:lo,to:hi}).records,[rep,lo,hi]);
 const pick=(id:string)=>{Pp(id);A('person');document.querySelector('.ra-tabs')?.scrollIntoView({behavior:'smooth',block:'start'});};
 if(!rep)return null;
 if(!(full?.cycles||[]).length)return <section className="panel"><div className="empty"><b>还没有考核周期。</b></div></section>;
 const shown=REPORT_ITEMS.filter(([k])=>items.includes(k)),showTotal=items.includes('total'),single=r.months.length===1;
 const scopeText=[rep.scope==='company'?'全公司':rep.scope==='team'?'我管辖的人员':'我负责的人员',production?'产线员工':'职员',level>0?(activeDept||'全部'+DEPT_LEVELS[level][1]):rep.scope==='team'?'全部部门':'公司级',chosen.length?'指定员工 '+chosen.length+' 人':'全部员工'].join(' · ');
 const reset=()=>{Fr(latest?.month||'');To(latest?.month||'');Lv(0);D('');E([]);I(REPORT_ITEMS.map(([k])=>k));W('');};
 const deptRows=r.departments.filter((d:any)=>d.forms>0),subName=(DEPT_LEVELS[r.subLevel]||[0,'下级部门'])[1];
 const q=who.trim().toLowerCase(),visiblePeople=people.filter(p=>!q||(p.name+' '+p.dept).toLowerCase().includes(q));
 const bandText=r.bands.filter((b:any)=>b.count).map((b:any)=>b.label+' '+b.count+' 人次').join(' · ')||'—';
 const multi=r.months.length>1;
 const regulars=(rep.regulars||[]).filter((x:any)=>(!lo||x.month>=lo)&&(!hi||x.month<=hi)&&(level<=0||!activeDept||deptKey(x.path,level)===activeDept)&&(!chosen.length||chosen.includes(x.employeeId)));
 return <section className="panel report-panel report-lite">
  <div className="report-top"><div><h3>{production?'产线员工绩效报告':'绩效报告'} · {rangeLabel(r.months)}</h3><p className="subtle">{scopeText}</p></div>
   <div className="report-population no-print" role="tablist" aria-label="报告人员范围">{REPORT_POPULATIONS.map(([k,l])=><button key={k} type="button" role="tab" aria-selected={pop===k} className={pop===k?'is-on':''} onClick={()=>{Pop(k);D('');E([]);Pp('');}}>{l}<small>{popCount(k)} 人</small></button>)}</div>
   <button className="no-print" onClick={()=>window.print()}><Printer size={14}/>打印 / 导出PDF</button></div>
  <div className="report-filters no-print">
   <select aria-label="部门层级" value={level} onChange={e=>{Lv(Number(e.target.value));D('');E([]);}}>{DEPT_LEVELS.map(([v,l])=><option key={v} value={v}>{v===0&&rep.scope==='team'?'全部部门':l}</option>)}</select>
   {level>0&&<select aria-label="选择部门" value={activeDept} onChange={e=>{D(e.target.value);E([]);}}><option value="">全部{DEPT_LEVELS[level][1]}</option>{deptOptions.map(d=><option key={d} value={d}>{d}</option>)}</select>}
   <span className="report-range"><select aria-label="开始月份" value={from} onChange={e=>Fr(e.target.value)}>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select>至<select aria-label="结束月份" value={to} onChange={e=>To(e.target.value)}>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select></span>
   <details className="report-people-picker"><summary>{chosen.length?'已选 '+chosen.length+' 名员工':'全部员工'}</summary><div><input placeholder="搜索姓名或部门" value={who} onChange={e=>W(e.target.value)}/><div className="report-people-actions"><button type="button" onClick={()=>E([])}>全部员工</button><button type="button" onClick={()=>E([...new Set([...chosen,...visiblePeople.map(p=>p.id)])])}>选中当前列表</button></div><div className="report-people-list">{visiblePeople.map(p=><label key={p.id}><input type="checkbox" checked={chosen.includes(p.id)} onChange={e=>E(e.target.checked?[...chosen,p.id]:chosen.filter(id=>id!==p.id))}/>{p.name}<small>{p.dept}</small></label>)}{!visiblePeople.length&&<p className="subtle">没有匹配的员工</p>}</div></div></details>
   <span className="report-items">{REPORT_ITEMS.map(([k,l])=><label key={k}><input type="checkbox" checked={items.includes(k)} onChange={e=>I(e.target.checked?REPORT_ITEMS.map(([x])=>x).filter(x=>x===k||items.includes(x)):items.filter(x=>x!==k))}/>{l.replace('得分','')}</label>)}</span>
   <button type="button" className="report-reset" title="恢复默认筛选" onClick={reset}><RotateCcw size={13}/></button>
  </div>
  <div className="report-kpis">
   <div><small>参与 / 已发布</small><b>{r.people}</b><span>已发布 {r.published}{multi?' 人次':' 人'} · {pct(r.published,r.forms)}</span></div>
   {shown.map(([k,l])=>{const v=k==='total'?r.total.avg:r.items[k],p=k==='total'?r.prev?.total?.avg:r.prev?.items?.[k];return <div key={k}><small>{l}均值</small><b>{fmt(v)}</b><span>较前一期 <Delta v={delta(v,p)}/></span></div>;})}
  </div>
  <div className="ra-tabs no-print" role="tablist" aria-label="报告区域">{AREAS.map(([k,l,d,Icon])=><button type="button" role="tab" key={k} aria-selected={area===k} className={area===k?'is-on':''} onClick={()=>A(k)}><Icon size={18}/><span><b>{l}</b><small>{d}</small></span></button>)}</div>
  <h4 className="ra-print-title">{(AREAS.find(x=>x[0]===area)||AREAS[0])[1]}</h4>
  {area==='person'&&<EmployeeArea records={r.records} allRecords={allRecords} picked={person} onPick={Pp} extra={(id:string)=><PersonResults key={id} data={data} employeeId={id} onExport={onExport} onSheet={onSheet}/>}/>}
  {area==='avg'&&<AverageArea records={r.records} report={r} level={r.subLevel-1} subName={r.subLevel<=3?subName:'下级部门'}/>}
  {area==='item'&&<ItemArea records={r.records} level={r.subLevel-1} subName={r.subLevel<=3?subName:'下级部门'} onPick={pick}/>}
  {area==='dept'&&<>
  {!r.published&&<p className="report-note">{production&&!popCount('production')?'还没有标记为产线员工的人员：由管理员或HRBP设置员工类型后在这里显示。':'所选范围内尚无已发布的结果。'}</p>}
  {showTotal&&r.published>0&&<p className="report-line"><b>分数段</b>{bandText}<b>等级</b>{gradeText(r.grades)}{r.total.scored>0&&<><b>中位数</b>{fmt(r.total.median)}（最高 {fmt(r.total.max)} · 最低 {fmt(r.total.min)}）</>}</p>}
  {showTotal&&(r.top.length>0||r.attention.length>0)&&<p className="report-line">{!production&&<><b>高绩效</b>{r.top.length?r.top.map((p:any)=>p.name+' '+fmt(p.scores.total)+(multi?'（'+Number(p.month.slice(5))+'月）':'')).join('、'):'—'}</>}<b>{production?'需关注（总分<90 不合格）':'需关注（任一项<75）'}</b>{r.attention.length?<>{r.attention.slice(0,12).map((p:any)=>p.name+(multi?'（'+Number(p.month.slice(5))+'月）':'')+' '+p.low.map((x:any)=>x.label+' '+fmt(x.score)).join('，')).join('；')}{r.attention.length>12?` 等 ${r.attention.length} 人次`:''}</>:'无'}</p>}
  {shown.length>0&&deptRows.length>0&&<div className="report-block"><h4>部门对比 <small>{r.subLevel<=3?subName:'下级部门'} · 点击部门查看人员</small></h4><DepartmentTable rows={deptRows} items={shown} multi={multi} onPick={pick} key={r.months.join()+activeDept+level}/></div>}
  {showTotal&&deptRows.length>1&&<div className="report-block"><h4>{r.subLevel<=3?subName:'下级部门'}平均总分 <small>从高到低</small></h4><Bars rows={deptRows.map((d:any)=>({name:d.name,value:d.items.total,note:d.published+' 人次'})).sort((a:any,b:any)=>(b.value??-1)-(a.value??-1))}/></div>}
  {shown.length>0&&<details className="report-block report-more"><summary>人员明细（{r.records.length} 条）</summary><div className="table-scroll report-detail"><table className="people-table report-table"><thead><tr><th>姓名</th><th>部门</th>{multi&&<th>月份</th>}<th>状态</th>{shown.map(([k,l])=><th key={k}>{l}</th>)}<th>等级</th></tr></thead><tbody>{r.records.map((x:any)=><tr key={x.id}><td><b>{x.name}</b><RecordTags r={x}/></td><td><small>{x.department}</small></td>{multi&&<td>{monthLabel(x.month)}</td>}<td>{STATUS[x.status]||x.status}</td>{shown.map(([k])=><td key={k}>{x.scores?fmt(x.scores[k]):'—'}</td>)}<td>{x.grade||'—'}</td></tr>)}{!r.records.length&&<tr><td colSpan={5+shown.length} className="subtle">所选范围内没有考核记录</td></tr>}</tbody></table></div></details>}
  {regulars.length>0&&<details className="report-block report-more"><summary>转正考核 · 历史导入（{regulars.length} 条，不计入月度均值）</summary><div className="table-scroll report-detail"><table className="people-table report-table"><thead><tr><th>姓名</th><th>部门</th><th>月份</th>{REPORT_ITEMS.map(([k,l])=><th key={k}>{l}</th>)}<th>等级</th></tr></thead><tbody>{regulars.map((x:any)=><tr key={x.id}><td><b>{x.name}</b><RecordTags r={x}/></td><td><small>{x.path.join(' > ')}</small></td><td>{monthLabel(x.month)}</td>{REPORT_ITEMS.map(([k])=><td key={k}>{fmt(x.scores[k])}</td>)}<td>{x.grade||'—'}</td></tr>)}</tbody></table></div></details>}
  {!shown.length&&<p className="report-note">请至少选择一个考核项目。</p>}
  </>}
  <details className="report-block report-more"><summary>统计说明</summary><ul className="report-notes"><li>职员与产线员工分开统计：产线员工按产线标准定级（≥98 优秀，95 良好，90 合格，&lt;90 不合格），只在“产线员工”报告中列出，不进入职员报告和“高绩效”名单。已发布结果按发布时的员工类别归类。</li><li>{rep.scope==='company'?'范围为全公司。':rep.scope==='team'?'仅含你的直接下属、下属的下属，以及你担任负责人的部门（含下级部门）的人员，不含你本人。':'仅含你作为HRBP负责、管辖或有权查看的人员。'}“历史导入”为HRBP或管理员在“历史绩效导入”中导入的系统上线前得分，按已发布结果计入统计，员工类型、考核周期以导入时填写的为准；导入的转正考核单独列出，不计入月度均值；同一员工同一月份的系统考核已发布时以系统结果为准；系统未完成的过往月份以导入结果为准。分数取自发布时冻结的结果，进行中的考核单只计入进度；多个月份时人数按人去重，均值按每张已发布考核单平均。</li><li>各项均为百分制：工作任务为HRBP录入分或OKR×10，跨部门为10分制×10；关闭的项目或仅分项展示的月份不计入总分。</li><li>四个区域共用上方的时间段和部门筛选；“员工报告”的部门均值、全员均值和排名按你可查看的全部人员计算，均值与排名只统计已出结果（已发布、已归档、历史导入）的考核。</li><li>部门按考核单生成时的部门归类；“前一期”为紧接所选时间段之前、相同月数的时间段{r.prevMonths.length?'（'+rangeLabel(r.prevMonths)+'）':''}{r.excluded?'；本期不考核 '+r.excluded+' 人不计入':''}。</li></ul></details>
 </section>;
}
// Department comparison: department rows first, click to show the people of that department.
function DepartmentTable({rows,items,multi,onPick}:any){
 const [open,O]=useState<Record<string,boolean>>({});
 return <div className="table-scroll"><table className="people-table report-table dept-groups"><thead><tr>{['部门 / 人员','参与人数','已发布',...items.map(([,l]:any)=>l),'等级'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((d:any)=>{const expanded=!!open[d.name];return <React.Fragment key={d.name}>
  <tr className={'dept-row'+(expanded?' is-open':'')} onClick={()=>O({...open,[d.name]:!expanded})}><td><div className="dept-row-inner">{expanded?<ChevronDown size={15}/>:<ChevronRight size={15}/>}<b>{d.name}</b></div></td><td>{d.people.length?new Set(d.people.map((p:any)=>p.employeeId)).size:0}</td><td>{d.published}</td>{items.map(([k]:any)=><td key={k}><b>{fmt(d.items[k])}</b></td>)}<td>{gradeText(d.grades)}</td></tr>
  {expanded&&d.people.map((p:any)=><tr key={p.id} className="dept-person"><td><button type="button" className="text-button dept-person-name" title="查看员工报告" onClick={()=>onPick(p.employeeId)}>{p.name}</button><RecordTags r={p}/><small>{p.department}{multi?' · '+monthLabel(p.month):''}</small></td><td colSpan={2}><span className={'badge '+(p.status==='active'?'planned':'accepted')}><i/>{STATUS[p.status]||p.status}</span></td>{items.map(([k]:any)=><td key={k}>{p.scores?fmt(p.scores[k]):'—'}</td>)}<td>{p.grade||'—'}</td></tr>)}
 </React.Fragment>;})}{!rows.length&&<tr><td colSpan={4+items.length} className="subtle">所选范围内没有考核记录</td></tr>}</tbody></table></div>;
}
