'use client';
import React from 'react';
import {Layers,LogOut,RefreshCw,Plus,ArrowRight,CheckCircle2,FileText,Calendar,Download} from 'lucide-react';
import {PilotBanner} from './pilot-banner';
import {MonthlyAssessmentForm} from './monthly-assessment-form';
import {AssessmentSections} from './form-sections';
import {taskSelfComplete,workItemsEditable} from '../lib/task-self.mjs';
import {cycleLabel,visibleCycles,plannedCycleIds} from '../lib/assessment-period.mjs';
import {appPath} from '../lib/app-path.mjs';
import {employeeTodo,employeeReviewTodos} from '../lib/employee-todos.mjs';
import {PerformanceResults} from './performance-results';
import {RegularHints} from './cycle-hints';
import {GradeGuide} from './grade-guide';
import {DimensionGuide} from './dimension-guide';
import {ownPeriodText} from '../lib/dimension-guide.mjs';

export function EmployeeHome({data,cycleId,onCycle,onRefresh,onCreate,onConfirm,onOpen,onAction,onExport,onActor,onSheet,busy}:any){
 const u=data.user,c=data.cycles.find((c:any)=>c.id===cycleId),a=data.assessments.find((a:any)=>a.cycleId===cycleId&&a.employeeId===u.id),tasks=data.tasks.filter((t:any)=>t.assessmentId===a?.id),todo=employeeTodo(a,tasks,u),reviews=employeeReviewTodos(data,u,cycleId);
 const active=a?.status==='active'&&!u.assessmentPaused,canCreate=active&&workItemsEditable(a),done=['submitted','result','none','paused'].includes(todo.stage),archive=data.archives.find((ar:any)=>ar.month===c?.month&&ar.employeeId===u.id);
 const pendingTasks=active&&a.monthlySubmission?.status!=='submitted'?((a.collaborationMode==='monthly'||a.employeeConfirmedAt)?tasks.filter((t:any)=>a.collaborationMode==='monthly'?!taskSelfComplete(t):['planned','returned'].includes(t.status)):tasks):[],savedTasks=tasks.filter((t:any)=>!pendingTasks.includes(t));
 const labels:any={planned:'待填写',returned:'需要补充',submitted:'月度绩效已提交',accepted:'上级已评分'};
 return <div className="employee-page">
  <header className="employee-topbar"><div className="employee-brand"><Layers size={22}/><b>我的绩效</b></div><div className="employee-account">{data.demo?<label className="employee-demo"><span>体验身份</span><select aria-label="切换体验身份" value={u.id} onChange={e=>onActor(e.target.value)}>{data.people.map((p:any)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>:<span>{u.name}</span>}<button className="icon-button" aria-label="刷新我的绩效" onClick={onRefresh}><RefreshCw size={17}/></button>{!data.demo&&<a href={appPath('/auth/logout')} aria-label="退出登录"><LogOut size={17}/></a>}</div></header>
  <main className="employee-content"><PilotBanner pilot={data.pilot}/>
   <div className="employee-heading"><div><p>{u.name}，你好</p><h1>我的绩效待办</h1></div><label className="employee-month"><Calendar size={16}/><select aria-label="考核工作月份" value={cycleId} onChange={e=>onCycle(e.target.value)}>{visibleCycles(data.cycles,data.assessmentWorkMonth,cycleId,plannedCycleIds(data)).map((c:any)=><option key={c.id} value={c.id}>{cycleLabel(c)}</option>)}</select></label></div>
   <RegularHints data={data} cycleId={cycleId} onCycle={onCycle} mine/>
   {c&&<p className="period-context">{ownPeriodText(c,a,data.assessmentWorkMonth||'')}</p>}
   {a?.collaborationMode!=='monthly'&&<section className={'employee-next '+(done?'is-done':'')} aria-label="当前需要完成的事项"><div className="employee-next-icon">{done?<CheckCircle2 size={25}/>:<FileText size={25}/>}</div><div><small>{c?.month} 月度绩效{c?.due&&active?' · 截止 '+c.due:''}</small><h2>{todo.title}</h2><p>{todo.body}</p></div>{todo.stage==='goals'&&<button className="primary" disabled={busy} onClick={onCreate}>填写工作事项<ArrowRight size={15}/></button>}{todo.stage==='wait_goals'&&<button className="primary" disabled={busy||Math.abs(tasks.reduce((n:number,t:any)=>n+t.weight,0)-100)>0.001||a.goalReviewRequest?.goalVersion===a.goalVersion} onClick={()=>onAction('requestGoalConfirmation',{id:a.id},false)}>{a.goalReviewRequest?.goalVersion===a.goalVersion?'已通知上级':'请上级确认工作事项'}</button>}{todo.stage==='confirm'&&<button className="primary" disabled={busy} onClick={onConfirm}>确认本月目标<ArrowRight size={15}/></button>}{['tasks','weights','cases','submit'].includes(todo.stage)&&<a className="primary employee-jump" href={['tasks','weights'].includes(todo.stage)?'#my-work':'#my-monthly-form'}>{todo.stage==='weights'?'调整权重':todo.stage==='tasks'?'去填写':'继续填报'}<ArrowRight size={15}/></a>}</section>}
   {a?.collaborationMode!=='monthly'&&a?.monthlySubmission?.status==='returned'&&todo.stage!=='submit'&&<p className="employee-returned">退回意见：{a.monthlySubmission.returnReason}</p>}
   {reviews.length>0&&<section className="panel employee-reviews"><div className="panel-heading"><h3>待我验收与评价 <span>{reviews.length} 项</span></h3></div>{reviews.map((t:any)=><div className="employee-task" key={t.id}><div><b>{t.title}</b><p>{data.assessments.find((a:any)=>a.id===t.assessmentId)?.employeeName} · {t.status==='submitted'?'成果等待验收':'验收已通过，请补充协作评价'}</p></div><button className="primary" onClick={()=>onOpen(t)}>{t.status==='submitted'?'处理验收':'填写评价'}<ArrowRight size={14}/></button></div>)}</section>}
   <DimensionGuide key={a?.id} data={data} a={a}/>
   <GradeGuide data={data} a={a}/>
   {a?.collaborationMode==='monthly'&&!u.assessmentPaused&&<section className="panel employee-unified"><MonthlyAssessmentForm data={data} a={a} mode="employee" onAction={onAction} busy={busy}/></section>}
   {a&&a.collaborationMode!=='monthly'&&!u.assessmentPaused&&<section className="panel employee-tasks" id="my-work"><div className="panel-heading"><h3>{a.collaborationMode==='monthly'?'工作事项':a.employeeConfirmedAt?'待填写的工作事项':'我的工作目标'} <span>{pendingTasks.length} 项</span></h3>{canCreate&&<button disabled={busy} onClick={onCreate}><Plus size={15}/>添加工作事项</button>}</div>{pendingTasks.length?<div>{pendingTasks.map((t:any)=><div className="employee-task" key={t.id}><div><b>{t.title}</b><p>权重 {t.weight}% · 交付日期 {t.due}</p>{t.status==='returned'&&<small>请打开任务查看退回意见并补充</small>}</div><span className={'badge '+t.status}>{labels[t.status]}</span><button disabled={busy} onClick={()=>onOpen(t)}>{active&&(a.collaborationMode==='monthly'||a.employeeConfirmedAt)&&['planned','returned'].includes(t.status)?'填写总结与自评':'查看目标'}<ArrowRight size={14}/></button></div>)}</div>:<div className="employee-empty">{tasks.length?(a.status!=='active'?'本月考核已完成，可查看填写内容。':a.monthlySubmission?.status==='submitted'?'本月绩效表已提交，等待评分。':'各项员工总结与自评已保存，请继续完成典型事例和整月提交。'):'添加你本月承担的工作目标，目标权重合计为 100%。'}</div>}{savedTasks.length>0&&<details className="employee-saved"><summary>{a.monthlySubmission?.status==='submitted'||a.status!=='active'?'已提交的工作事项':'已保存的工作事项'} · {savedTasks.length} 项</summary>{savedTasks.map((t:any)=><div className="employee-task" key={t.id}><div><b>{t.title}</b><p>{a.collaborationMode==='monthly'&&active&&a.monthlySubmission?.status!=='submitted'?'已保存，待整月提交':labels[t.status]}</p></div><button onClick={()=>onOpen(t)}>{active&&a.monthlySubmission?.status!=='submitted'?'修改填写':'查看内容'}</button></div>)}</details>}</section>}
   {active&&a.collaborationMode!=='monthly'&&a.employeeConfirmedAt&&tasks.length>0&&<section className="panel employee-monthly" id="my-monthly-form"><AssessmentSections key={a.id+'-'+data.revision} data={data} a={a} compact onAction={onAction} busy={busy}/></section>}
   {archive&&<section className="panel employee-archive"><h3>本月归档结果</h3><div><button onClick={()=>onExport(archive.id,'xlsx')}><Download size={15}/>下载 Excel</button><button onClick={()=>onExport(archive.id,'pdf')}><Download size={15}/>下载 PDF</button></div></section>}
   <PerformanceResults data={data} onExport={onExport} onSheet={onSheet} onAck={(id:string)=>onAction('ackResult',{id},false)}/>
   <footer className="employee-footer">只需完成这里属于你的事项。<span>填写内容会保存在绩效系统中。</span></footer>
  </main>
 </div>;
}
