'use client';
import React,{useEffect,useState} from 'react';
import {Settings2} from 'lucide-react';
import {MODULE_LABELS,availableModules,moduleEnabled,supportedModuleControl} from '../lib/module-policy.mjs';

export function ModuleParticipationControls({data,a,onAction,busy}:any){
 const keys=availableModules(a),version=a.moduleParticipationVersion||0;
 const initial=()=>Object.fromEntries(keys.map((key:string)=>[key,moduleEnabled(a,key)]));
 const [modules,setModules]=useState<any>(initial),[reason,setReason]=useState(''),[base,setBase]=useState(version);
 const dirty=keys.some((key:string)=>modules[key]!==moduleEnabled(a,key));
 useEffect(()=>{if(!dirty){setModules(initial());setBase(version);}},[a.id,version,dirty]);
 if(!data.user.roles.includes('admin')||!supportedModuleControl(a))return null;
 const active=a.status==='active',month=data.cycles.find((c:any)=>c.id===a.cycleId)?.month;
 async function save(event:React.FormEvent){
  event.preventDefault();if(busy||!dirty||!reason.trim()||base!==version)return;
  if((window as any).__performanceFormDirty||(window as any).__performanceOkrDirty||(window as any).__performanceSheetDirty||(window as any).__performanceAdjustDirty){window.alert('当前评分表有未保存内容，请先保存草稿，再调整本月参评项目。');return;}
  const closed=keys.filter((key:string)=>!modules[key]).map((key:string)=>(MODULE_LABELS as any)[key]);
  if(!window.confirm(`确认调整${a.employeeName}的${month}参评项目？${closed.length?'本月关闭：'+closed.join('、')+'。保留项目分别展示分数，不合成总分。':'全部项目重新开启，恢复本月方案计算。'}原填写和评分记录保留；账号及给他人评分的职责不变。`))return;
  const ok=await onAction('setAssessmentModules',{id:a.id,modules,expectedVersion:base,reason:reason.trim()},false);
  if(ok)setReason('');
 }
 return <details className="module-participation-controls"><summary><Settings2 size={16} aria-hidden="true"/>本月参评项目管理<span>仅管理员</span></summary><div className="module-controls-body"><p><b>{a.employeeName} · {month}工作月份</b>。此处关闭单项考评，不停用员工账号，不影响他给其他员工评分；已有填写及分数保留。</p><form onSubmit={save}><fieldset disabled={!active||busy}><legend>选择本月保留的考评项目</legend><div className="module-toggle-list">{keys.map((key:string)=><label key={key}><input type="checkbox" checked={modules[key]!==false} onChange={e=>setModules((old:any)=>({...old,[key]:e.target.checked}))}/><span><b>{(MODULE_LABELS as any)[key]}</b><small>{modules[key]!==false?'本月参加':'本月关闭'}</small></span></label>)}</div>{active?<><label className="sheet-field">调整原因（必填）<textarea required maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)} placeholder="说明本员工本月份关闭或重新开启项目的原因"/></label>{base!==version&&<p className="sheet-warning" role="alert">本月项目设置已被更新，请保留调整原因并刷新后核对。</p>}<div className="module-controls-actions"><small>关闭任一项目后，保留项单独展示，不合成总分。</small><button className="primary" type="submit" disabled={busy||!dirty||!reason.trim()||base!==version}>保存本月参评项目</button></div></>:<p className="subtle">本月结果已发布或归档，参评项目已固定，不能修改。</p>}</fieldset></form></div></details>;
}
