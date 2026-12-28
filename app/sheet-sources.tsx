'use client';
import React,{useMemo} from 'react';
import {Copy} from 'lucide-react';
import {sheetSources,copyPlan} from '../lib/sheet-sources.mjs';
import {rowsType,SHEET_TYPES,WORK_SHEET_FROM} from '../lib/work-sheet.mjs';
type Any=any;
const period=(c:Any)=>Number(c.month.slice(0,4))+'年'+Number(c.month.slice(5))+'月'+(c.regular?'转正考核':'');
// 引用考核表：选一张已有的考核表，任务内容带入下方，核对后随“保存设置”保存。
export function SheetSources({data,a,busy,onPick}:Any){
 const x=useMemo(()=>sheetSources(data,a),[data,a]),noPost='该员工还没有岗位信息，请先在“人员管理”中填写岗位。',first=data.cycles.find((c:Any)=>c.id===a.cycleId)?.month<=WORK_SHEET_FROM,none=first?'考核表从2026年12月开始使用，上周期还没有可以引用的考核表。':'';
 const groups:Any[]=[['上周期考核表',a.employeeName+'本人最近一期',x.own,none||'该员工以前没有考核表。'],['同岗位人员考核表','本期 · '+(x.position||'岗位未填写'),x.peers,x.position?'本期还没有同岗位员工设置考核表。':noPost],['上周期同岗位考核表','最近一期 · '+(x.position||'岗位未填写'),x.past,x.position?none||'没有找到同岗位员工以前的考核表。':noPost]];
 return <div className="sheet-sources"><p>选择一张考核表，任务、权重、交付标准和时效要求会带入下方；完成情况、自评和上级评分不带入。带入后请按本期修改时效要求，再点“保存设置”。</p>
  {groups.map(([title,sub,list,empty])=><section key={title}><h5>{title} <small>{sub}</small></h5>{list.length?<ul>{list.map((r:Any)=>{const type=rowsType(r.sheet.rows);return <li key={r.id}><div><b>{r.name}</b><small>{[r.department,period(r.cycle),(SHEET_TYPES as Any)[type]+' '+r.sheet.rows.length+' 项'].filter(Boolean).join(' · ')}</small><details><summary>查看内容</summary><ol>{r.sheet.rows.map((t:Any)=><li key={t.id}>{t.title}（{t.weight}%）</li>)}</ol></details></div><button type="button" disabled={busy} aria-label={'引用'+r.name+period(r.cycle)+'的考核表'} onClick={()=>onPick(copyPlan(r.sheet),'已引用'+r.name+period(r.cycle)+'的考核表，共 '+r.sheet.rows.length+' 项，请核对后点下方的“保存设置”。')}><Copy size={14}/>引用</button></li>;})}</ul>:<p className="subtle">{empty}</p>}</section>)}</div>;
}
