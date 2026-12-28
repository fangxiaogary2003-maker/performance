'use client';
import React from 'react';
import {CalendarRange,ArrowRight} from 'lucide-react';
import {workbench} from '../lib/workbench.mjs';
import {cycleLabel} from '../lib/assessment-period.mjs';
// 转正考核是单独的批次：别的批次里有待办时，在当前页面提示并可一键切换。
export function RegularHints({data,cycleId,onCycle}:any){
 const rows=data.cycles.filter((c:any)=>c.regular&&c.id!==cycleId).map((c:any)=>{const w=workbench(data,data.user,c.id),own=w.own?.status==='active'&&w.own.monthlySubmission?.status!=='submitted',ids=new Set([...w.managerPending,...w.hrbpPending,...w.assignPending].map((r:any)=>r.a.id).concat(w.crossReviews.map((a:any)=>a.id)));return {c,own,due:w.own?.regularDue,count:ids.size};}).filter((x:any)=>x.own||x.count);
 if(!rows.length)return null;
 return <div className="regular-hints">{rows.map(({c,own,due,count}:any)=><div className="notice-inline" key={c.id}><CalendarRange size={18}/><span><b>{cycleLabel(c)}</b>{own?'：请填写你的转正考核自评'+(due?'，'+due+' 前完成':''):''}{count?'：有 '+count+' 人待你处理':''}</span><button className="primary" onClick={()=>onCycle(c.id)}>去处理<ArrowRight size={14}/></button></div>)}</div>;
}
