'use client';
import {currentAssessment} from '../lib/assessment-eligibility.mjs';
import React,{useEffect,useState} from 'react';
import {ClipboardCheck,Users,GitBranch,FileText,ArrowRight,PenLine,Eye,CheckCircle2,Send,ChevronDown,ChevronRight,X} from 'lucide-react';
import {departmentLabel} from './department-groups';
import {publishSummary} from './result-publishing';
import {OkrImportButton} from './okr-import';
import {WorkSheetImportButton} from './work-sheet';
import {TaskTableImportButton} from './task-table-import';
import {workbench} from '../lib/workbench.mjs';
// Badge colours reuse the existing status palette.
const tone:any={done:'accepted',pending:'submitted',unassigned:'returned',waiting:'planned',closed:'planned',na:'planned'};
const Badge=({v}:any)=><span className={'badge '+(tone[v.state]||'planned')}><i/>{v.label}</span>;
const who=(a:any)=><><b>{a.employeeName}</b>{a.status!=='active'&&<small>{a.status==='published'?'已发布':'已归档'}</small>}</>;
const zh=(x:string,y:string)=>x.localeCompare(y,'zh-CN',{numeric:true});
// Group workbench rows by department (full department path from the person record, else the form).
function byDept(items:any[],people:any[],formOf=(x:any)=>x.a){
 const map=new Map<string,any[]>();for(const x of items){const a=formOf(x),p=people.find((p:any)=>p.id===a.employeeId),d=departmentLabel(p?.departmentPath?p:a);if(!map.has(d))map.set(d,[]);map.get(d)!.push(x);}
 return [...map.keys()].sort(zh).map(name=>({name,list:map.get(name)!}));
}
// Rows grouped by department. Click a department to fold it; departments with open work start expanded, the rest fold once the list is long.
function WorkTable({rows,isPending,head,cells,empty,people}:any){
 const [open,O]=useState<Record<string,boolean>>({});
 if(!rows.length)return <div className="setting-bottom"><p>{empty}</p></div>;
 const groups=byDept(rows,people),long=rows.length>8;
 return <div className="table-scroll"><table className="people-table workbench-table dept-groups"><thead><tr>{head.map((h:string)=><th key={h}>{h}</th>)}</tr></thead><tbody>{groups.map(({name,list})=>{
  const pending=list.filter(isPending),expanded=open[name]??(!long||pending.length>0||groups.length===1),ordered=[...pending,...list.filter((r:any)=>!isPending(r))];
  return <React.Fragment key={name}><tr className={'dept-row'+(expanded?' is-open':'')} onClick={()=>O({...open,[name]:!expanded})}><td colSpan={head.length}><div className="dept-row-inner">{expanded?<ChevronDown size={15}/>:<ChevronRight size={15}/>}<b>{name}</b><span className="dept-count">{list.length} 人</span><span className="dept-summary">{pending.length?'待处理 '+pending.length+' 人':'已完成或暂不需处理'}</span></div></td></tr>
   {expanded&&ordered.map((r:any)=><tr key={r.a.id}>{cells(r).map((c:any,i:number)=><td key={i}>{c}</td>)}</tr>)}</React.Fragment>;})}</tbody></table></div>;
}
export function PerformanceWorkbench({data,cycleId,access,onTeam,onGo,onMonthlyReview,onAction,busy}:any){
 const u=data.user,w=workbench(data,u,cycleId),can=(p:string)=>access.pages.includes(p);
 const action=(a:any,pending:boolean,label:string)=>can('team')?<button className={pending?'primary':''} onClick={()=>onTeam(a.id)}>{pending?<PenLine size={13}/>:<Eye size={13}/>}{pending?label:'查看'}</button>:null;
 const [pop,Pop]=useState<any>(null),context=[data.pilot?.id||'company',u.id,[...u.roles].sort().join(','),cycleId].join(':');
 useEffect(()=>{Pop(null);},[context]);
 // Clicking a tile opens its page: several pending tasks pop up as a list (with a link to the full page), one task opens directly,
 // nothing pending opens the matching page; without access to that page an empty popup says so.
 const toSection=(id:string)=>document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'});
 const people=data.people||[];
 const PAGE_NAMES:any={team:'团队评分',review:'待我跨部门评分',assign:'跨部门评分人指定',mine:'我的绩效'};
 const popup=(title:string,section:string,items:any[],openOne:(a:any)=>void,label:string,page='')=>()=>{const go=page&&can(page)?page:'';if(!items.length&&go)return onGo(go);if(items.length===1)return openOne(items[0]);Pop({title,section,context,label,page:go});};
 const openTeam=(a:any)=>can('team')?onTeam(a.id):toSection('wb-team');
 const tiles:[string,any,string,any,()=>void][]=[];
 if(w.isManager)tiles.push(['待我评分的下属',w.managerQualityPending.length,'人 · 一次评完',Users,popup('待我评分的下属','wb-subordinates',w.managerQualityPending.map((r:any)=>r.a),openTeam,'去评分','team')]);
 if(w.isHrbp){tiles.push(['待录入工作任务得分',w.taskEntryPending.length,'人',PenLine,popup('待录入工作任务得分','wb-task-entry',w.taskEntryPending.map((r:any)=>r.a),openTeam,'录入得分','team')]);tiles.push(['待指定跨部门评分人',w.assignPending.length,'人',GitBranch,()=>can('assign')?onGo('assign'):Pop({title:'待指定跨部门评分人',section:'wb-assign',context,label:'',page:''})]);tiles.push(['待HRBP综合素质评分',w.hrbpQualityPending.length,'人',Users,popup('待HRBP综合素质评分','wb-hrbp-quality',w.hrbpQualityPending.map((r:any)=>r.a),openTeam,'去评分','team')]);}
 tiles.push(['待我跨部门评分',w.crossReviews.length,'人',ClipboardCheck,popup('待我跨部门评分','wb-cross',w.crossReviews,(a:any)=>onMonthlyReview(a.id),'开始评分','review')]);
 const popupItems:any={'wb-subordinates':w.managerQualityPending.map((r:any)=>r.a),'wb-task-entry':w.taskEntryPending.map((r:any)=>r.a),'wb-hrbp-quality':w.hrbpQualityPending.map((r:any)=>r.a),'wb-cross':w.crossReviews};
 const currentPop=pop?.context===context?{...pop,items:(popupItems[pop.section]||[]).filter((a:any)=>currentAssessment(data,a)),page:pop.page&&can(pop.page)?pop.page:'',openOne:pop.section==='wb-cross'?(a:any)=>onMonthlyReview(a.id):openTeam}:null;
 const hasSub=w.isManager&&w.subordinates.length>0,hasTask=w.isHrbp&&w.taskEntryRows.length>0,hasAssign=w.isHrbp&&w.assignPending.length>0,hasQuality=w.isHrbp&&w.hrbpPeople.length>0,hasCross=w.crossReviews.length>0;
 const own=w.own,ownDone=['submitted','result','none','paused','exempt'].includes(w.ownTodo.stage);
 return <div className="workbench">
  <div className="stats workbench-stats">{tiles.map(([label,count,unit,Icon,onOpen])=><div key={label} className="workbench-tile" role="button" tabIndex={0} title={count?'点击处理':'打开对应页面'} onClick={onOpen} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onOpen();}}}><span className="stat-label">{label}<Icon size={17}/></span><b>{count}<small>{unit}</small></b><p>{count?'需要处理':'当前没有待办'}</p></div>)}<div className="workbench-tile" role="button" tabIndex={0} onClick={()=>onGo('mine')} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onGo('mine');}}}><span className="stat-label">我的绩效自评<FileText size={17}/></span><b className="workbench-self">{!own?'本期无考核单':ownDone?'已完成':'待处理'}</b><p>{w.ownTodo.title}</p></div>{can('bonus')&&<div className="workbench-tile" role="button" tabIndex={0} onClick={()=>onGo('bonus')} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onGo('bonus');}}}><span className="stat-label">特殊加分审批<CheckCircle2 size={17}/></span><b className="workbench-self">去审批</b><p>核对等待你审批的加分申请</p></div>}</div>
  {!hasSub&&!hasTask&&!hasAssign&&!hasQuality&&!hasCross&&!can('publish')&&<p className="workbench-empty">本期暂时没有需要你处理的评分或分派，有新任务时会通过飞书提醒你。</p>}
  {can('publish')&&(()=>{const cs=data.publishing?.cycles||[],c=cs.find((x:any)=>x.cycleId===cycleId)||cs[0];if(!c)return null;const p=publishSummary(c);
   return <section className="panel publish-card"><div className="panel-heading"><h3>发布考核结果 <span>{c.month} · {p.total} 人</span></h3>
    <button className={p.ready?'primary':''} onClick={()=>onGo('publish')}><Send size={14}/>{p.ready?'发布考核结果（'+p.ready+' 人可发布）':p.mailPending?'查看发布与邮件（'+p.mailPending+' 人邮件未发）':'查看发布明细'}</button></div>
    <div className="publish-card-body"><span><b className="ok">{p.ready}</b>评分已齐，可发布</span><span><b className="warn">{p.blocked}</b>评分未齐</span><span><b>{p.published}</b>已发布</span><span><b>{p.mailed}</b>结果邮件已发送</span></div>
    </section>;})()}
  {hasSub&&<section className="panel" id="wb-subordinates"><div className="panel-heading"><h3>下属岗位评分 <span>{w.subordinates.length} 人 · 工作任务考核表和综合素质在一张表里评完</span></h3></div>
   <WorkTable people={data.people||[]} rows={w.subordinates} isPending={(r:any)=>r.a.status==='active'&&r.quality.state==='pending'} empty="本期没有需要你评分的直属下属。" head={['员工','工作任务评分','综合素质评分（上级）','跨部门评分','操作']} cells={(r:any)=>[who(r.a),<Badge v={r.task}/>,<Badge v={r.quality}/>,<Badge v={r.collaboration}/>,action(r.a,r.a.status==='active'&&r.quality.state==='pending','去评分')]}/></section>}
  {w.isHrbp&&<>
   {hasTask&&<section className="panel" id="wb-task-entry"><div className="panel-heading"><h3>归属人员工作任务评分 <span>{w.taskEntryRows.length} 人 · 0—100分</span></h3>{onAction&&<div className="button-row"><WorkSheetImportButton data={data} cycleId={cycleId} onAction={onAction} busy={busy}/><TaskTableImportButton data={data} cycleId={cycleId} onAction={onAction} busy={busy}/><OkrImportButton data={data} cycleId={cycleId} onAction={onAction} busy={busy}/></div>}</div><details className="hint"><summary>工作任务得分来源</summary><div>每人每月只用一种来源：① 直接录入0—100分，可用Excel批量导入；② 导入工作任务考核表（2026年12月起，HRBP或员工本人导入，上级逐项评分）；③ 从飞书多维表格导入：粘贴表格链接，核对后导入得分或考核表；④ 已固定关联多维表格的部门自动同步，由管理员确认。</div></details>
    <WorkTable people={data.people||[]} rows={w.taskEntryRows} isPending={(r:any)=>r.a.status==='active'&&r.task.state==='pending'} empty="本期没有需要你录入工作任务得分的人员。" head={['员工','工作任务得分','操作']} cells={(r:any)=>[who(r.a),<Badge v={r.task}/>,action(r.a,r.a.status==='active'&&r.task.state==='pending','录入得分')]}/></section>}
   {hasAssign&&<section className="panel" id="wb-assign"><div className="panel-heading"><h3>跨部门评分人指定 <span>{w.assignRows.length-w.assignPending.length} / {w.assignRows.length} 人已指定</span></h3>{can('assign')&&<button className={w.assignPending.length?'primary':''} onClick={()=>onGo('assign')}><GitBranch size={14}/>{w.assignPending.length?'去指定评分人':'查看分派'}</button>}</div>
    <div className="setting-bottom">{w.assignPending.length?<><p>以下 {w.assignPending.length} 人还未指定两位异部门评分人：</p>{byDept(w.assignPending,data.people||[]).map(({name,list})=><div className="workbench-dept" key={name}><h4>{name} <small>{list.length} 人</small></h4><div className="workbench-chips">{list.map((r:any)=><span key={r.a.id}>{r.a.employeeName}</span>)}</div></div>)}</>:<p>{w.assignRows.length?'本期归属人员的跨部门评分人均已指定。':'本期没有需要指定跨部门评分人的人员。'}</p>}</div></section>}
   {hasQuality&&<section className="panel" id="wb-hrbp-quality"><div className="panel-heading"><h3>归属人员综合素质评分 <span>{w.hrbpPeople.length} 人</span></h3></div>
    <WorkTable people={data.people||[]} rows={w.hrbpPeople} isPending={(r:any)=>r.a.status==='active'&&r.quality.state==='pending'} empty="本期没有归属你的考核人员。" head={['员工','员工自评','综合素质评分（HRBP）','跨部门评分','操作']} cells={(r:any)=>[who(r.a),<span className={'badge '+(r.a.monthlySubmission?.status==='submitted'?'accepted':'planned')}><i/>{r.a.monthlySubmission?.status==='submitted'?'已提交':r.a.monthlySubmission?.status==='returned'?'已退回补充':'未提交'}</span>,<Badge v={r.quality}/>,<Badge v={r.collaboration}/>,action(r.a,r.a.status==='active'&&r.quality.state==='pending','去评分')]}/></section>}
  </>}
  {hasCross&&<section className="panel" id="wb-cross"><div className="panel-heading"><h3>待我跨部门评分 <span>{w.crossReviews.length} 人</span></h3>{can('review')&&<button onClick={()=>onGo('review')}>全部<ArrowRight size={14}/></button>}</div>{w.crossReviews.length?byDept(w.crossReviews,data.people||[],(a:any)=>a).map(({name,list})=><div className="workbench-dept" key={name}><h4>{name} <small>{list.length} 人</small></h4>{list.map((a:any)=><div className="employee-task" key={a.id}><div><b>{a.employeeName}</b><p>对整月协作表现填写五项评价</p></div><button className="primary" onClick={()=>onMonthlyReview(a.id)}>开始评分<ArrowRight size={14}/></button></div>)}</div>):<div className="setting-bottom"><p>当前没有指定给你的跨部门评分。</p></div>}</section>}
  {currentPop&&<div className="overlay modal-overlay" onClick={e=>{if(e.target===e.currentTarget)Pop(null);}} onKeyDown={e=>{if(e.key==='Escape')Pop(null);}}><section className="modal workbench-pop" role="dialog" aria-modal="true" aria-label={currentPop.title}><div className="drawer-top"><h3>{currentPop.title} <span>{currentPop.items.length} 人</span></h3><button className="icon-button" aria-label="关闭" autoFocus onClick={()=>Pop(null)}><X/></button></div>
   <div className="modal-content">{!currentPop.items.length&&<div className="setting-bottom"><p>当前没有{currentPop.title}的待办。有新任务时会在这里列出，并通过飞书提醒你。</p></div>}{byDept(currentPop.items,people,(a:any)=>a).map(({name,list})=><div className="workbench-dept" key={name}><h4>{name} <small>{list.length} 人</small></h4>{list.map((a:any)=><div className="employee-task" key={a.id}><div><b>{a.employeeName}</b></div><button className="primary" onClick={()=>{Pop(null);currentPop.openOne(a);}}>{currentPop.label}<ArrowRight size={14}/></button></div>)}</div>)}</div>{currentPop.page&&<div className="modal-footer"><button onClick={()=>{const p=currentPop.page;Pop(null);onGo(p);}}>打开{PAGE_NAMES[currentPop.page]||''}页面<ArrowRight size={14}/></button></div>}</section></div>}
 </div>;
}
