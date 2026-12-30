'use client';
import React,{useState} from 'react';
import {ChevronDown,ChevronRight,UserCheck} from 'lucide-react';
// 飞书在职、但在本系统被停用的账号：按部门勾选后一次启用。
export function EnablePeople({found,busy,saving,onEnable}:any){
 const [open,O]=useState(false),[off,F]=useState<string[]>([]),[skip,K]=useState<string[]>([]);
 const people=found.people as any[],on=people.filter(p=>!off.includes(p.id));
 if(!people.length)return found.gone.length?<p className="subtle">另有 {found.gone.length} 个停用账号不在飞书在职名单里：{found.gone.join('、')}。</p>:null;
 const groups=new Map<string,any[]>();for(const p of people)groups.set(p.department||'未分部门',[...(groups.get(p.department||'未分部门')||[]),p]);
 const flip=(ids:string[],yes:boolean)=>F(yes?off.filter(id=>!ids.includes(id)):[...new Set([...off,...ids])]);
 const label=(c:any)=>`${c.month.replace('-','年')}月${c.regular?'转正考核':'考核'}`;
 return <div className="enable-people">
  <div className="enable-head"><b>{people.length} 个账号在飞书在职，但在本系统是停用状态</b>
   <button type="button" aria-expanded={open} onClick={()=>O(!open)}>{open?<ChevronDown size={15}/>:<ChevronRight size={15}/>}{open?'收起名单':'查看名单'}</button>
   <button type="button" className="primary" disabled={busy||!on.length} onClick={()=>onEnable({ids:on.map(p=>p.id),skipCycleIds:skip})}><UserCheck size={15}/>{saving?'正在启用…':on.length===people.length?`全部启用（${on.length} 人）`:`启用已选 ${on.length} 人`}</button></div>
  {found.cycles.map((c:any)=><label key={c.id} className="enable-cycle"><input type="checkbox" checked={!skip.includes(c.id)} onChange={e=>K(e.target.checked?skip.filter(x=>x!==c.id):[...skip,c.id])}/>参加{label(c)}（{c.count} 人已有考核单，不勾选则移出本期名单）</label>)}
  {open&&<div className="enable-list">{[...groups].map(([dept,list])=>{const n=list.filter(p=>!off.includes(p.id)).length;return <fieldset key={dept}><legend><label><input type="checkbox" checked={n===list.length} ref={x=>{if(x)x.indeterminate=n>0&&n<list.length;}} onChange={e=>flip(list.map(p=>p.id),e.target.checked)}/>{dept}（{n}/{list.length}）</label></legend>
   {list.map(p=><label key={p.id}><input type="checkbox" checked={!off.includes(p.id)} onChange={e=>flip([p.id],e.target.checked)}/>{p.name}<small>{p.position||'岗位未填写'}</small></label>)}</fieldset>;})}</div>}
  {!!found.gone.length&&<p className="subtle">另有 {found.gone.length} 个停用账号不在飞书在职名单里，不会启用：{found.gone.join('、')}。</p>}
 </div>;
}
