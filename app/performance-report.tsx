'use client';
import React,{useState} from 'react';
import {ResponsiveContainer,LineChart,Line,BarChart,Bar,XAxis,YAxis,CartesianGrid,Tooltip,Legend} from 'recharts';
import {Printer,ChevronRight,ChevronDown} from 'lucide-react';
// Performance report template (per cycle):
// 一 总体概况 · 二 评分大项 · 三 分数段与等级分布 · 四 部门对比 · 五 历史趋势 · 六 重点关注 · 七 统计说明
const ITEMS:[string,string][]=[['total','总分'],['work','工作任务（OKR）'],['quality','综合素质'],['collaboration','跨部门评分']];
const COLORS:any={total:'#1f6f50',work:'#2f6fb5',quality:'#c27c1a',collaboration:'#8a4fb3',prev:'#b9c7bf'};
const monthLabel=(m:string)=>m?`${m.slice(0,4)}年${Number(m.slice(5))}月`:'—';
const fmt=(v:any)=>v===null||v===undefined?'—':Number(v).toFixed(Number.isInteger(v)?0:1);
const pct=(a:number,b:number)=>b?Math.round(a*1000/b)/10+'%':'—';
const delta=(a:any,b:any)=>a===null||b===null||a===undefined||b===undefined?null:Math.round((a-b)*10)/10;
function Delta({v}:{v:number|null}){if(v===null)return <small className="subtle">—</small>;return <small className={v>0?'delta up':v<0?'delta down':'delta'}>{v>0?'+':''}{v}</small>;}
function Section({no,title,children}:any){return <section className="report-section"><h4><span>{no}</span>{title}</h4>{children}</section>;}
const gradeText=(g:any)=>Object.keys(g||{}).length?Object.entries(g).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k} ${v}`).join(' · '):'—';
export function PerformanceReport({data}:any){
 const rep=data.reports,cycles:any[]=rep?.cycles||[];
 const fallback=[...cycles].reverse().find(c=>c.published>0)||cycles.at(-1);
 const [cycleId,C]=useState<string>(fallback?.cycleId||'');
 if(!rep)return null;
 const idx=Math.max(0,cycles.findIndex(c=>c.cycleId===cycleId)),c=cycles[idx]||fallback,prev=idx>0?cycles[idx-1]:null;
 if(!c)return <section className="panel"><div className="empty"><b>还没有考核周期。</b></div></section>;
 const scope=rep.scope==='company'?'全公司':'我负责的人员';
 const trend=cycles.slice(0,idx+1).slice(-12).map(x=>({month:monthLabel(x.month),...x.items,published:x.published}));
 const shownItems=ITEMS.filter(([k])=>c.items[k]!==null||prev?.items?.[k]!=null);
 const deptRows=c.departments.filter((d:any)=>d.forms>0);
 return <section className="panel report-panel">
  <div className="panel-heading report-heading"><div><h3>绩效报告 · {monthLabel(c.month)}</h3><p className="subtle">范围：{scope} · 考核截止 {c.due||'—'} · 生成于 {new Date().toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</p></div>
   <div className="report-actions no-print"><select aria-label="选择考核周期" value={c.cycleId} onChange={e=>C(e.target.value)}>{[...cycles].reverse().map(x=><option key={x.cycleId} value={x.cycleId}>{monthLabel(x.month)}{x.published?'':'（未发布）'}</option>)}</select><button onClick={()=>window.print()}><Printer size={14}/>打印 / 导出PDF</button></div></div>
  <Section no="一" title="总体概况">
   <div className="report-kpis">
    <div><small>参与考核</small><b>{c.forms}</b><span>人</span></div>
    <div><small>已发布结果</small><b>{c.published}</b><span>发布率 {pct(c.published,c.forms)}</span></div>
    <div><small>进行中</small><b>{c.inProgress}</b><span>本期不考核 {c.excluded} 人</span></div>
    <div><small>平均总分</small><b>{fmt(c.total.avg)}</b><span>较上期 <Delta v={delta(c.total.avg,prev?.total?.avg)}/></span></div>
    <div><small>中位数</small><b>{fmt(c.total.median)}</b><span>最高 {fmt(c.total.max)} · 最低 {fmt(c.total.min)}</span></div>
   </div>
   {!c.published&&<p className="report-note">本期尚无已发布的结果，以下评分类统计将在结果发布后显示。</p>}
  </Section>
  <Section no="二" title="评分大项（百分制均值，与上期对比）">
   <div className="report-grid"><div className="report-chart"><ResponsiveContainer width="100%" height={240}><BarChart data={shownItems.map(([k,l])=>({name:l,本期:c.items[k],上期:prev?.items?.[k]??null}))} margin={{top:10,right:10,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="name" tick={{fontSize:11}}/><YAxis domain={[0,100]} tick={{fontSize:11}} width={32}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>{prev&&<Bar dataKey="上期" fill={COLORS.prev} radius={[3,3,0,0]}/>}<Bar dataKey="本期" fill={COLORS.total} radius={[3,3,0,0]}/></BarChart></ResponsiveContainer></div>
    <table className="people-table report-table"><thead><tr><th>大项</th><th>本期均值</th><th>上期均值</th><th>变化</th></tr></thead><tbody>{ITEMS.map(([k,l])=><tr key={k}><td>{l}</td><td><b>{fmt(c.items[k])}</b></td><td>{fmt(prev?.items?.[k])}</td><td><Delta v={delta(c.items[k],prev?.items?.[k])}/></td></tr>)}</tbody></table></div>
  </Section>
  <Section no="三" title="分数段与等级分布">
   <div className="report-grid"><div className="report-chart"><ResponsiveContainer width="100%" height={220}><BarChart data={c.bands} margin={{top:10,right:10,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="label" tick={{fontSize:11}}/><YAxis allowDecimals={false} tick={{fontSize:11}} width={28}/><Tooltip/><Bar dataKey="count" name="人数" fill={COLORS.work} radius={[3,3,0,0]}/></BarChart></ResponsiveContainer></div>
    <table className="people-table report-table"><thead><tr><th>等级</th><th>人数</th><th>占比</th></tr></thead><tbody>{Object.keys(c.grades).length?Object.entries(c.grades).sort(([a],[b])=>a.localeCompare(b)).map(([g,n]:any)=><tr key={g}><td><b>{g}</b></td><td>{n}</td><td>{pct(n,c.published)}</td></tr>):<tr><td colSpan={3} className="subtle">暂无等级数据（仅分项展示的月份不评定总体等级）</td></tr>}</tbody></table></div>
  </Section>
  <Section no="四" title="部门对比（一级部门）">
   {deptRows.length>1&&<div className="report-chart"><ResponsiveContainer width="100%" height={240}><BarChart data={deptRows.map((d:any)=>({name:d.name,...d.items}))} margin={{top:10,right:10,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="name" tick={{fontSize:11}} interval={0}/><YAxis domain={[0,100]} tick={{fontSize:11}} width={32}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>{ITEMS.filter(([k])=>deptRows.some((d:any)=>d.items[k]!==null)).map(([k,l])=><Bar key={k} dataKey={k} name={l} fill={COLORS[k]} radius={[3,3,0,0]}/>)}</BarChart></ResponsiveContainer></div>}
   <DepartmentTable rows={deptRows} key={c.cycleId}/><p className="report-note no-print">点击部门可查看该部门人员的考核结果。</p>
  </Section>
  <Section no="五" title="历史趋势（最近12个周期）">
   {trend.length>1?<div className="report-chart"><ResponsiveContainer width="100%" height={260}><LineChart data={trend} margin={{top:10,right:20,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" stroke="#e6ece8"/><XAxis dataKey="month" tick={{fontSize:11}}/><YAxis domain={[0,100]} tick={{fontSize:11}} width={32}/><Tooltip formatter={(v:any)=>fmt(v)}/><Legend wrapperStyle={{fontSize:12}}/>{ITEMS.map(([k,l])=><Line key={k} type="monotone" dataKey={k} name={l} stroke={COLORS[k]} strokeWidth={k==='total'?3:2} dot={{r:3}} connectNulls/>)}</LineChart></ResponsiveContainer></div>:<p className="report-note">至少需要两个周期才能显示趋势。</p>}
  </Section>
  <Section no="六" title="重点关注">
   <div className="report-grid"><div><h5>高绩效（总分前5）</h5><People list={c.top} empty="暂无"/></div><div><h5>需关注（总分低于70分）</h5><People list={c.attention} empty="本期没有总分低于70分的人员"/></div></div>
  </Section>
  <Section no="七" title="统计说明">
   <ul className="report-notes"><li>统计范围：{scope}{rep.scope==='company'?'':'（你作为HRBP负责、或有权查看的人员）'}；“参与考核”为本期生成的考核单，“本期不考核”人员不计入。</li><li>分数取自发布时冻结的计算结果，不重新计算；进行中的考核单只计入进度。</li><li>各大项均换算为百分制：工作任务（OKR）为HRBP录入分或OKR×10，跨部门评分为10分制×10；本月关闭的项目或仅分项展示的月份不计入总分统计。</li><li>部门按员工所在的一级部门归类，以考核单生成时的部门为准。</li></ul>
  </Section>
 </section>;
}
function People({list,empty}:any){return list.length?<table className="people-table report-table"><thead><tr><th>姓名</th><th>部门</th><th>总分</th><th>等级</th></tr></thead><tbody>{list.map((p:any,i:number)=><tr key={i}><td><b>{p.name}</b></td><td>{p.department}</td><td>{fmt(p.total)}</td><td>{p.grade||'—'}</td></tr>)}</tbody></table>:<p className="report-note">{empty}</p>;}
const STATUS:any={active:'进行中',published:'已发布',archived:'已归档'};
// Department comparison: department rows first, click to show the people of that department.
function DepartmentTable({rows}:any){
 const [open,O]=useState<Record<string,boolean>>({});
 return <div className="table-scroll"><table className="people-table report-table dept-groups"><thead><tr>{['部门 / 人员','参与','已发布','总分','工作任务','综合素质','跨部门','等级'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((d:any)=>{const expanded=!!open[d.name];return <React.Fragment key={d.name}>
  <tr className={'dept-row'+(expanded?' is-open':'')} onClick={()=>O({...open,[d.name]:!expanded})}><td><div className="dept-row-inner">{expanded?<ChevronDown size={15}/>:<ChevronRight size={15}/>}<b>{d.name}</b></div></td><td>{d.forms}</td><td>{d.published}</td>{ITEMS.map(([k])=><td key={k}><b>{fmt(d.items[k])}</b></td>)}<td>{gradeText(d.grades)}</td></tr>
  {expanded&&d.people.map((p:any)=><tr key={p.id} className="dept-person"><td><span className="dept-person-name">{p.name}</span><small>{p.department}</small></td><td colSpan={2}><span className={'badge '+(p.status==='active'?'planned':'accepted')}><i/>{STATUS[p.status]||p.status}</span></td>{ITEMS.map(([k])=><td key={k}>{p.scores?fmt(p.scores[k]):'—'}</td>)}<td>{p.grade||'—'}</td></tr>)}
 </React.Fragment>;})}</tbody></table></div>;
}
