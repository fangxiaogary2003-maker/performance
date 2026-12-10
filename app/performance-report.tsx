'use client';
import React,{useMemo,useState} from 'react';
import {ResponsiveContainer,LineChart,Line,BarChart,Bar,XAxis,YAxis,CartesianGrid,Tooltip,Legend} from 'recharts';
import {Printer,ChevronRight,ChevronDown,RotateCcw} from 'lucide-react';
import {buildReport,departmentOptions,deptKey,REPORT_ITEMS,DEPT_LEVELS} from '../lib/performance-report.mjs';
// Performance report with a chosen scope: department level, employees, month range and assessment items.
// 一 总体概况 · 二 考核项目 · 三 分数段与等级分布 · 四 部门对比 · 五 趋势 · 六 重点关注 · 七 人员明细 · 八 统计说明
const COLORS:any={total:'#1f6f50',work:'#2f6fb5',quality:'#c27c1a',collaboration:'#8a4fb3',prev:'#b9c7bf'};
const monthLabel=(m:string)=>m?`${m.slice(0,4)}年${Number(m.slice(5))}月`:'—';
const rangeLabel=(ms:string[])=>!ms.length?'—':ms.length===1?monthLabel(ms[0]):monthLabel(ms[0])+' — '+monthLabel(ms.at(-1)!);
const fmt=(v:any)=>v===null||v===undefined?'—':Number(v).toFixed(Number.isInteger(v)?0:1);
const pct=(a:number,b:number)=>b?Math.round(a*1000/b)/10+'%':'—';
const delta=(a:any,b:any)=>a===null||b===null||a===undefined||b===undefined?null:Math.round((a-b)*10)/10;
function Delta({v}:{v:number|null}){if(v===null)return <small className="subtle">—</small>;return <small className={v>0?'delta up':v<0?'delta down':'delta'}>{v>0?'+':''}{v}</small>;}
function Section({no,title,children}:any){return <section className="report-section"><h4><span>{no}</span>{title}</h4>{children}</section>;}
const gradeText=(g:any)=>Object.keys(g||{}).length?Object.entries(g).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k} ${v}`).join(' · '):'—';
const STATUS:any={active:'进行中',published:'已发布',archived:'已归档'};
const NO=['一','二','三','四','五','六','七','八'];
export function PerformanceReport({data}:any){
 const rep=data.reports,cycles:any[]=rep?.cycles||[];
 const latest=[...cycles].reverse().find(c=>c.records.some((r:any)=>r.status!=='active'))||cycles.at(-1);
 const [from,Fr]=useState<string>(latest?.month||''),[to,To]=useState<string>(latest?.month||''),[level,Lv]=useState(0),[dept,D]=useState(''),[employees,E]=useState<string[]>([]),[items,I]=useState<string[]>(REPORT_ITEMS.map(([k])=>k)),[who,W]=useState('');
 const months=cycles.map(c=>c.month),lo=from&&to&&from>to?to:from,hi=from&&to&&from>to?from:to;
 const inRange=useMemo(()=>cycles.filter(c=>(!lo||c.month>=lo)&&(!hi||c.month<=hi)).flatMap(c=>c.records),[cycles,lo,hi]);
 const deptOptions=useMemo(()=>departmentOptions(inRange,level),[inRange,level]),activeDept=level>0&&deptOptions.includes(dept)?dept:'';
 const people=useMemo(()=>{const m=new Map<string,any>();for(const r of inRange)if(level<=0||!activeDept||deptKey(r.path,level)===activeDept)m.set(r.employeeId,{id:r.employeeId,name:r.name,dept:r.path.join(' > ')});return [...m.values()].sort((a,b)=>a.dept.localeCompare(b.dept,'zh-CN')||a.name.localeCompare(b.name,'zh-CN'));},[inRange,level,activeDept]);
 const chosen=employees.filter(id=>people.some(p=>p.id===id));
 const r=useMemo(()=>buildReport(rep,{from:lo,to:hi,level,dept:activeDept,employees:chosen}),[rep,lo,hi,level,activeDept,chosen.join(',')]);
 if(!rep)return null;
 if(!cycles.length)return <section className="panel"><div className="empty"><b>还没有考核周期。</b></div></section>;
 const shown=REPORT_ITEMS.filter(([k])=>items.includes(k)),showTotal=items.includes('total'),single=r.months.length===1;
 const scopeText=[rep.scope==='company'?'全公司':'我负责的人员',level>0?(activeDept||'全部'+DEPT_LEVELS[level][1]):'公司级',chosen.length?'指定员工 '+chosen.length+' 人':'全部员工'].join(' · ');
 const reset=()=>{Fr(latest?.month||'');To(latest?.month||'');Lv(0);D('');E([]);I(REPORT_ITEMS.map(([k])=>k));W('');};
 const deptRows=r.departments.filter((d:any)=>d.forms>0),subName=(DEPT_LEVELS[r.subLevel]||[0,'下级部门'])[1];
 const q=who.trim().toLowerCase(),visiblePeople=people.filter(p=>!q||(p.name+' '+p.dept).toLowerCase().includes(q));
 let n=0;const no=()=>NO[n++];
 return <section className="panel report-panel">
  <div className="panel-heading report-heading"><div><h3>绩效报告 · {rangeLabel(r.months)}</h3><p className="subtle">范围：{scopeText} · 考核项目：{shown.map(([,l])=>l).join('、')||'未选择'}{r.due?' · 考核截止 '+r.due:''} · 生成于 {new Date().toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</p></div>
   <div className="report-actions no-print"><button onClick={()=>window.print()}><Printer size={14}/>打印 / 导出PDF</button></div></div>
  <div className="report-filters no-print">
   <label>部门层级<select aria-label="部门层级" value={level} onChange={e=>{Lv(Number(e.target.value));D('');E([]);}}>{DEPT_LEVELS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
   {level>0&&<label className="wide">部门<select aria-label="选择部门" value={activeDept} onChange={e=>{D(e.target.value);E([]);}}><option value="">全部{DEPT_LEVELS[level][1]}（{deptOptions.length}）</option>{deptOptions.map(d=><option key={d} value={d}>{d}</option>)}</select></label>}
   <label>开始月份<select aria-label="开始月份" value={from} onChange={e=>Fr(e.target.value)}>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
   <label>结束月份<select aria-label="结束月份" value={to} onChange={e=>To(e.target.value)}>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
   <details className="report-people-picker"><summary>员工：{chosen.length?'已选 '+chosen.length+' 人':'全部员工（'+people.length+'）'}</summary><div><input placeholder="搜索姓名或部门" value={who} onChange={e=>W(e.target.value)}/><div className="report-people-actions"><button type="button" onClick={()=>E([])}>全部员工</button><button type="button" onClick={()=>E([...new Set([...chosen,...visiblePeople.map(p=>p.id)])])}>选中当前列表</button></div><div className="report-people-list">{visiblePeople.map(p=><label key={p.id}><input type="checkbox" checked={chosen.includes(p.id)} onChange={e=>E(e.target.checked?[...chosen,p.id]:chosen.filter(id=>id!==p.id))}/>{p.name}<small>{p.dept}</small></label>)}{!visiblePeople.length&&<p className="subtle">没有匹配的员工</p>}</div></div></details>
   <fieldset className="report-items"><legend>考核项目</legend>{REPORT_ITEMS.map(([k,l])=><label key={k}><input type="checkbox" checked={items.includes(k)} onChange={e=>I(e.target.checked?REPORT_ITEMS.map(([x])=>x).filter(x=>x===k||items.includes(x)):items.filter(x=>x!==k))}/>{l}</label>)}</fieldset>
   <button type="button" className="report-reset" onClick={reset}><RotateCcw size={13}/>重置</button>
  </div>
  {!shown.length&&<p className="report-note">请至少选择一个考核项目。</p>}
  <Section no={no()} title="总体概况">
   <div className="report-kpis">
    <div><small>参与考核</small><b>{r.people}</b><span>人{r.months.length>1?' · 考核单 '+r.forms+' 张':''}</span></div>
    <div><small>已发布结果</small><b>{r.published}</b><span>发布率 {pct(r.published,r.forms)}</span></div>
    <div><small>进行中</small><b>{r.inProgress}</b><span>{r.excluded!==null?'本期不考核 '+r.excluded+' 人':'按所选范围统计'}</span></div>
    {showTotal&&<div><small>平均总分</small><b>{fmt(r.total.avg)}</b><span>较前一期 <Delta v={delta(r.total.avg,r.prev?.total?.avg)}/></span></div>}
    {showTotal&&<div><small>中位数</small><b>{fmt(r.total.median)}</b><span>最高 {fmt(r.total.max)} · 最低 {fmt(r.total.min)}</span></div>}
    {shown.filter(([k])=>k!=='total').map(([k,l])=><div key={k}><small>{l}均值</small><b>{fmt(r.items[k])}</b><span>较前一期 <Delta v={delta(r.items[k],r.prev?.items?.[k])}/></span></div>)}
   </div>
   {!r.published&&<p className="report-note">所选范围内尚无已发布的结果，评分类统计将在结果发布后显示。</p>}
  </Section>
  {shown.length>0&&<Section no={no()} title={'考核项目（百分制均值，与前一期'+(r.prevMonths.length?'：'+rangeLabel(r.prevMonths):'')+'对比）'}>
   <div className="report-grid"><div className="report-chart"><ResponsiveContainer width="100%" height={240}><BarChart data={shown.map(([k,l])=>({name:l,本期:r.items[k],前一期:r.prev?.items?.[k]??null}))} margin={{top:10,right:10,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="name" tick={{fontSize:11}}/><YAxis domain={[0,100]} tick={{fontSize:11}} width={32}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>{r.prev&&<Bar dataKey="前一期" fill={COLORS.prev} radius={[3,3,0,0]}/>}<Bar dataKey="本期" fill={COLORS.total} radius={[3,3,0,0]}/></BarChart></ResponsiveContainer></div>
    <table className="people-table report-table"><thead><tr><th>考核项目</th><th>本期均值</th><th>前一期均值</th><th>变化</th></tr></thead><tbody>{shown.map(([k,l])=><tr key={k}><td>{l}</td><td><b>{fmt(r.items[k])}</b></td><td>{fmt(r.prev?.items?.[k])}</td><td><Delta v={delta(r.items[k],r.prev?.items?.[k])}/></td></tr>)}</tbody></table></div>
  </Section>}
  {showTotal&&<Section no={no()} title="分数段与等级分布（总分）">
   <div className="report-grid"><div className="report-chart"><ResponsiveContainer width="100%" height={220}><BarChart data={r.bands} margin={{top:10,right:10,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="label" tick={{fontSize:11}}/><YAxis allowDecimals={false} tick={{fontSize:11}} width={28}/><Tooltip/><Bar dataKey="count" name="人次" fill={COLORS.work} radius={[3,3,0,0]}/></BarChart></ResponsiveContainer></div>
    <table className="people-table report-table"><thead><tr><th>等级</th><th>人次</th><th>占比</th></tr></thead><tbody>{Object.keys(r.grades).length?Object.entries(r.grades).sort(([a],[b])=>a.localeCompare(b)).map(([g,c]:any)=><tr key={g}><td><b>{g}</b></td><td>{c}</td><td>{pct(c,r.published)}</td></tr>):<tr><td colSpan={3} className="subtle">暂无等级数据（仅分项展示的月份不评定总体等级）</td></tr>}</tbody></table></div>
  </Section>}
  {shown.length>0&&<Section no={no()} title={'部门对比（'+(r.subLevel<=3?subName:'下级部门')+'）'}>
   {deptRows.length>1&&<div className="report-chart"><ResponsiveContainer width="100%" height={240}><BarChart data={deptRows.map((d:any)=>({name:d.name,...d.items}))} margin={{top:10,right:10,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="name" tick={{fontSize:11}} interval={0}/><YAxis domain={[0,100]} tick={{fontSize:11}} width={32}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>{shown.filter(([k])=>deptRows.some((d:any)=>d.items[k]!==null)).map(([k,l])=><Bar key={k} dataKey={k} name={l} fill={COLORS[k]} radius={[3,3,0,0]}/>)}</BarChart></ResponsiveContainer></div>}
   <DepartmentTable rows={deptRows} items={shown} multi={r.months.length>1} key={r.months.join()+activeDept+level}/><p className="report-note no-print">点击部门可查看该部门人员的考核结果。</p>
  </Section>}
  {shown.length>0&&<Section no={no()} title="趋势（所选时间段，最多显示最近24个月）">
   {r.trend.length>1?<div className="report-chart"><ResponsiveContainer width="100%" height={260}><LineChart data={r.trend.slice(-24).map((x:any)=>({...x,month:monthLabel(x.month)}))} margin={{top:10,right:20,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="month" tick={{fontSize:11}}/><YAxis domain={[0,100]} tick={{fontSize:11}} width={32}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>{shown.map(([k,l])=><Line key={k} type="monotone" dataKey={k} name={l} stroke={COLORS[k]} strokeWidth={k==='total'?3:2} dot={{r:3}} connectNulls/>)}</LineChart></ResponsiveContainer></div>:<p className="report-note">选择两个及以上月份可显示趋势。</p>}
  </Section>}
  {showTotal&&<Section no={no()} title="重点关注（按总分）">
   <div className="report-grid"><div><h5>高绩效（总分前5）</h5><People list={r.top} multi={!single} empty="暂无"/></div><div><h5>需关注（总分低于70分）</h5><People list={r.attention} multi={!single} empty="所选范围内没有总分低于70分的人员"/></div></div>
  </Section>}
  {shown.length>0&&<Section no={no()} title={'人员明细（'+r.records.length+' 条）'}>
   <div className="table-scroll report-detail"><table className="people-table report-table"><thead><tr><th>姓名</th><th>部门</th>{!single&&<th>月份</th>}<th>状态</th>{shown.map(([k,l])=><th key={k}>{l}</th>)}<th>等级</th></tr></thead><tbody>{r.records.map((x:any)=><tr key={x.id}><td><b>{x.name}</b></td><td><small>{x.department}</small></td>{!single&&<td>{monthLabel(x.month)}</td>}<td><span className={'badge '+(x.status==='active'?'planned':'accepted')}><i/>{STATUS[x.status]||x.status}</span></td>{shown.map(([k])=><td key={k}>{x.scores?fmt(x.scores[k]):'—'}</td>)}<td>{x.grade||'—'}</td></tr>)}{!r.records.length&&<tr><td colSpan={5+shown.length} className="subtle">所选范围内没有考核记录</td></tr>}</tbody></table></div>
  </Section>}
  <Section no={no()} title="统计说明">
   <ul className="report-notes"><li>统计范围：{scopeText}；时间：{rangeLabel(r.months)}。{rep.scope==='company'?'':'仅含你作为HRBP负责、或有权查看的人员。'}“参与考核”为所选范围内生成考核单的员工，多个月份时同一员工按一人计、考核单按张计。</li><li>分数取自发布时冻结的计算结果，不重新计算；进行中的考核单只计入进度。多个月份的均值按每张已发布考核单平均。</li><li>各项均换算为百分制：工作任务得分为HRBP录入分或OKR×10，跨部门得分为10分制×10；本月关闭的项目或仅分项展示的月份不计入总分统计。</li><li>部门按考核单生成时员工所在部门归类；“前一期”为紧接所选时间段之前、相同月数的时间段。</li></ul>
  </Section>
 </section>;
}
function People({list,empty,multi}:any){return list.length?<table className="people-table report-table"><thead><tr><th>姓名</th><th>部门</th>{multi&&<th>月份</th>}<th>总分</th><th>等级</th></tr></thead><tbody>{list.map((p:any)=><tr key={p.id}><td><b>{p.name}</b></td><td>{p.department}</td>{multi&&<td>{monthLabel(p.month)}</td>}<td>{fmt(p.scores.total)}</td><td>{p.grade||'—'}</td></tr>)}</tbody></table>:<p className="report-note">{empty}</p>;}
// Department comparison: department rows first, click to show the people of that department.
function DepartmentTable({rows,items,multi}:any){
 const [open,O]=useState<Record<string,boolean>>({});
 return <div className="table-scroll"><table className="people-table report-table dept-groups"><thead><tr>{['部门 / 人员','参与人数','已发布',...items.map(([,l]:any)=>l),'等级'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((d:any)=>{const expanded=!!open[d.name];return <React.Fragment key={d.name}>
  <tr className={'dept-row'+(expanded?' is-open':'')} onClick={()=>O({...open,[d.name]:!expanded})}><td><div className="dept-row-inner">{expanded?<ChevronDown size={15}/>:<ChevronRight size={15}/>}<b>{d.name}</b></div></td><td>{d.people.length?new Set(d.people.map((p:any)=>p.employeeId)).size:0}</td><td>{d.published}</td>{items.map(([k]:any)=><td key={k}><b>{fmt(d.items[k])}</b></td>)}<td>{gradeText(d.grades)}</td></tr>
  {expanded&&d.people.map((p:any)=><tr key={p.id} className="dept-person"><td><span className="dept-person-name">{p.name}</span><small>{p.department}{multi?' · '+monthLabel(p.month):''}</small></td><td colSpan={2}><span className={'badge '+(p.status==='active'?'planned':'accepted')}><i/>{STATUS[p.status]||p.status}</span></td>{items.map(([k]:any)=><td key={k}>{p.scores?fmt(p.scores[k]):'—'}</td>)}<td>{p.grade||'—'}</td></tr>)}
 </React.Fragment>;})}{!rows.length&&<tr><td colSpan={4+items.length} className="subtle">所选范围内没有考核记录</td></tr>}</tbody></table></div>;
}
