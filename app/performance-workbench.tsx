'use client';
import React from 'react';
import {ClipboardCheck,Users,GitBranch,FileText,ArrowRight,PenLine,Eye,CheckCircle2,Send} from 'lucide-react';
import {publishSummary} from './result-publishing';
import {workbench} from '../lib/workbench.mjs';
import {ALL_RESULTS_ROLE} from '../lib/data-access.mjs';
// Badge colours reuse the existing status palette.
const tone:any={done:'accepted',pending:'submitted',unassigned:'returned',waiting:'planned',closed:'planned',na:'planned'};
const Badge=({v}:any)=><span className={'badge '+(tone[v.state]||'planned')}><i/>{v.label}</span>;
const who=(a:any)=><><b>{a.employeeName}</b><small>{a.department||'部门待维护'}{a.status!=='active'?' · '+(a.status==='published'?'已发布':'已归档'):''}</small></>;
// Pending rows first; long lists fold finished rows so the open work stays visible.
function WorkTable({rows,isPending,head,cells,empty}:any){
 if(!rows.length)return <div className="setting-bottom"><p>{empty}</p></div>;
 const open=rows.filter(isPending),rest=rows.filter((r:any)=>!isPending(r)),fold=rows.length>8&&open.length>0;
 const table=(list:any[])=><div className="table-scroll"><table className="people-table workbench-table"><thead><tr>{head.map((h:string)=><th key={h}>{h}</th>)}</tr></thead><tbody>{list.map((r:any)=><tr key={r.a.id}>{cells(r).map((c:any,i:number)=><td key={i}>{c}</td>)}</tr>)}</tbody></table></div>;
 return fold?<>{table(open)}<details className="workbench-more"><summary>其余 {rest.length} 人（已完成或暂不需处理）</summary>{table(rest)}</details></>:table([...open,...rest]);
}
export function PerformanceWorkbench({data,cycleId,access,onTeam,onGo,onMonthlyReview}:any){
 const u=data.user,w=workbench(data,u,cycleId),can=(p:string)=>access.pages.includes(p),allResults=u.roles.includes(ALL_RESULTS_ROLE)||u.roles.includes('admin');
 const action=(a:any,pending:boolean,label:string)=>can('team')?<button className={pending?'primary':''} onClick={()=>onTeam(a.id)}>{pending?<PenLine size={13}/>:<Eye size={13}/>}{pending?label:'查看'}</button>:null;
 const tiles:[string,any,string,any][]=[];
 if(w.isManager)tiles.push(['待我评分的下属',w.managerQualityPending.length,'人 · 综合素质',Users]);
 if(w.isHrbp){tiles.push(['待录入工作任务得分',w.taskEntryPending.length,'人',PenLine]);tiles.push(['待指定跨部门评分人',w.assignPending.length,'人',GitBranch]);tiles.push(['待HRBP综合素质评分',w.hrbpQualityPending.length,'人',Users]);}
 tiles.push(['待我跨部门评分',w.crossReviews.length,'人',ClipboardCheck]);
 const own=w.own,ownDone=['submitted','result','none','paused','exempt'].includes(w.ownTodo.stage);
 return <div className="workbench">
  <div className="stats workbench-stats">{tiles.map(([label,count,unit,Icon])=><div key={label}><span className="stat-label">{label}<Icon size={17}/></span><b>{count}<small>{unit}</small></b><p>{count?'需要处理':'当前没有待办'}</p></div>)}<div><span className="stat-label">我的绩效自评<FileText size={17}/></span><b className="workbench-self">{!own?'本期无考核单':ownDone?'已完成':'待处理'}</b><p>{w.ownTodo.title}</p></div></div>
  {can('publish')&&(()=>{const cs=data.publishing?.cycles||[],c=cs.find((x:any)=>x.cycleId===cycleId)||cs[0];if(!c)return null;const p=publishSummary(c);
   return <section className="panel publish-card"><div className="panel-heading"><h3>发布考核结果 <span>{c.month} · {p.total} 人</span></h3>
    <button className={p.ready?'primary':''} onClick={()=>onGo('publish')}><Send size={14}/>{p.ready?'发布考核结果（'+p.ready+' 人可发布）':p.mailPending?'查看发布与邮件（'+p.mailPending+' 人邮件未发）':'查看发布明细'}</button></div>
    <div className="publish-card-body"><span><b className="ok">{p.ready}</b>评分已齐，可发布</span><span><b className="warn">{p.blocked}</b>评分未齐</span><span><b>{p.published}</b>已发布</span><span><b>{p.mailed}</b>结果邮件已发送</span></div>
    <p className="workbench-note">仅可发布你的直属下属。发布后员工在“我的绩效”收到结果和飞书通知，并可同时把结果（总分、等级、各项得分及评语）以你的飞书邮箱发送到员工邮箱。</p></section>;})()}
  {w.isManager&&<section className="panel"><div className="panel-heading"><h3>下属岗位评分 <span>{w.subordinates.length} 人</span></h3></div><p className="workbench-note">岗位评分包括工作任务评分（当前由HRBP直接录入分数）、综合素质评分和跨部门评分。你负责综合素质中的上级评分。</p>
   <WorkTable rows={w.subordinates} isPending={(r:any)=>r.a.status==='active'&&r.quality.state==='pending'} empty="本期没有需要你评分的直属下属。" head={['员工','工作任务评分（HRBP录入）','综合素质评分（上级）','跨部门评分','操作']} cells={(r:any)=>[who(r.a),<Badge v={r.task}/>,<Badge v={r.quality}/>,<Badge v={r.collaboration}/>,action(r.a,r.a.status==='active'&&r.quality.state==='pending','去评分')]}/></section>}
  {w.isHrbp&&<>
   <section className="panel"><div className="panel-heading"><h3>归属人员工作任务得分录入 <span>{w.taskEntryRows.length} 人</span></h3></div><p className="workbench-note">工作任务得分由HRBP直接录入0—100分，每人每月一份记录。</p>
    <WorkTable rows={w.taskEntryRows} isPending={(r:any)=>r.a.status==='active'&&r.task.state==='pending'} empty="本期没有需要你录入工作任务得分的人员。" head={['员工','工作任务得分','操作']} cells={(r:any)=>[who(r.a),<Badge v={r.task}/>,action(r.a,r.a.status==='active'&&r.task.state==='pending','录入得分')]}/></section>
   <section className="panel"><div className="panel-heading"><h3>跨部门评分人指定 <span>{w.assignRows.length-w.assignPending.length} / {w.assignRows.length} 人已指定</span></h3>{can('assign')&&<button className={w.assignPending.length?'primary':''} onClick={()=>onGo('assign')}><GitBranch size={14}/>{w.assignPending.length?'去指定评分人':'查看分派'}</button>}</div>
    <div className="setting-bottom">{w.assignPending.length?<><p>以下 {w.assignPending.length} 人还未指定两位异部门评分人：</p><div className="workbench-chips">{w.assignPending.map((r:any)=><span key={r.a.id}>{r.a.employeeName}<small>{r.a.department}</small></span>)}</div></>:<p>{w.assignRows.length?'本期归属人员的跨部门评分人均已指定。':'本期没有需要指定跨部门评分人的人员。'}</p>}</div></section>
   <section className="panel"><div className="panel-heading"><h3>归属人员综合素质评分 <span>{w.hrbpPeople.length} 人</span></h3></div>
    <WorkTable rows={w.hrbpPeople} isPending={(r:any)=>r.a.status==='active'&&r.quality.state==='pending'} empty="本期没有归属你的考核人员。" head={['员工','员工自评','综合素质评分（HRBP）','跨部门评分','操作']} cells={(r:any)=>[who(r.a),<span className={'badge '+(r.a.monthlySubmission?.status==='submitted'?'accepted':'planned')}><i/>{r.a.monthlySubmission?.status==='submitted'?'已提交':r.a.monthlySubmission?.status==='returned'?'已退回补充':'未提交'}</span>,<Badge v={r.quality}/>,<Badge v={r.collaboration}/>,action(r.a,r.a.status==='active'&&r.quality.state==='pending','去评分')]}/></section>
  </>}
  <section className="panel"><div className="panel-heading"><h3>待我跨部门评分 <span>{w.crossReviews.length} 人</span></h3>{can('review')&&<button onClick={()=>onGo('review')}>全部<ArrowRight size={14}/></button>}</div>{w.crossReviews.length?w.crossReviews.map((a:any)=><div className="employee-task" key={a.id}><div><b>{a.employeeName}</b><p>{a.department} · 对整月协作表现填写五项评价</p></div><button className="primary" onClick={()=>onMonthlyReview(a.id)}>开始评分<ArrowRight size={14}/></button></div>):<div className="setting-bottom"><p>当前没有指定给你的跨部门评分。</p></div>}</section>
  <section className="panel"><div className="panel-heading"><h3>我的绩效自评</h3></div><div className="employee-task"><div><b>{w.ownTodo.title}</b><p>{w.ownTodo.body}</p></div>{own&&<button className={ownDone?'':'primary'} onClick={()=>onGo('mine')}>{ownDone?'查看我的绩效':'去填写'}<ArrowRight size={14}/></button>}</div></section>
  {can('bonus')&&<section className="panel"><div className="panel-heading"><h3>特殊加分审批</h3><button className="primary" onClick={()=>onGo('bonus')}><CheckCircle2 size={14}/>去审批</button></div><div className="setting-bottom"><p>有等待你审批的特殊加分申请。</p></div></section>}
  {allResults&&can('report')&&<section className="panel"><div className="panel-heading"><h3>全员绩效结果</h3><button onClick={()=>onGo('report')}>查看绩效报告</button></div><div className="setting-bottom"><p>你可以查看全公司人员的绩效考核结果；查看不涉及评分、分派或发布权限。</p></div></section>}
 </div>;
}
