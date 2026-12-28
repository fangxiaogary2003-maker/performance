'use client';
import React from 'react';
import {CalendarRange,ArrowRight} from 'lucide-react';
import {workbench} from '../lib/workbench.mjs';
import {cycleLabel,canEnterTasks} from '../lib/assessment-period.mjs';
import {sheetWaiting} from '../lib/work-sheet.mjs';
// 转正考核是单独的批次：别的批次里有待办时，在当前页面提示并可一键切换。
export function RegularHints({data,cycleId,onCycle}:any){
 const rows=data.cycles.filter((c:any)=>c.regular&&c.id!==cycleId).map((c:any)=>{const w=workbench(data,data.user,c.id),own=w.own?.status==='active'&&w.own.monthlySubmission?.status!=='submitted',ids=new Set([...w.managerPending,...w.hrbpPending,...w.assignPending].map((r:any)=>r.a.id).concat(w.crossReviews.map((a:any)=>a.id)));return {c,own,due:w.own?.regularDue,count:ids.size};}).filter((x:any)=>x.own||x.count);
 // HRBP已为后续月份设好工作任务：提醒本人填写。
 const sheets=data.cycles.filter((c:any)=>!c.regular&&c.id!==cycleId&&data.assessments.some((a:any)=>a.cycleId===c.id&&a.employeeId===data.user.id&&sheetWaiting(a)));
 // 任务还没有录入的后续月份：员工本人和直属上级都可以先录入。
 const plans=data.cycles.filter((c:any)=>!c.regular&&c.id!==cycleId).map((c:any)=>{const list=data.assessments.filter((a:any)=>a.cycleId===c.id&&a.status==='active'&&!a.workSheet&&canEnterTasks(a));return {c,own:list.some((a:any)=>a.employeeId===data.user.id),team:list.filter((a:any)=>a.workSheetAccess.managerProblem===null).length};}).filter((x:any)=>x.own||x.team);
 if(!rows.length&&!sheets.length&&!plans.length)return null;
 return <div className="regular-hints">{sheets.map((c:any)=><div className="notice-inline" key={c.id}><CalendarRange size={18}/><span><b>{Number(c.month.slice(5))}月工作任务已设置</b>：请填写每项任务的完成情况、实际完成时间和自评分</span><button className="primary" onClick={()=>onCycle(c.id)}>去填写<ArrowRight size={14}/></button></div>)}{plans.map(({c,own,team}:any)=><div className="notice-inline" key={'plan-'+c.id}><CalendarRange size={18}/><span><b>{Number(c.month.slice(5))}月工作任务可以录入了</b>：{[own&&'你可以录入本人的任务',team&&'有 '+team+' 位下属还没有任务，可以由你录入'].filter(Boolean).join('；')}</span><button onClick={()=>onCycle(c.id)}>去录入<ArrowRight size={14}/></button></div>)}{rows.map(({c,own,due,count}:any)=><div className="notice-inline" key={c.id}><CalendarRange size={18}/><span><b>{cycleLabel(c)}</b>{own?'：请填写你的转正考核自评'+(due?'，'+due+' 前完成':''):''}{count?'：有 '+count+' 人待你处理':''}</span><button className="primary" onClick={()=>onCycle(c.id)}>去处理<ArrowRight size={14}/></button></div>)}</div>;
}
