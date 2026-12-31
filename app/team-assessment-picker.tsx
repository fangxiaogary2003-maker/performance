'use client';
import React,{useState} from 'react';
import {Search,X,ChevronRight,Users,CheckCircle2} from 'lucide-react';
import {moduleEnabled,tasksOnly,allModulesDisabled} from '../lib/module-policy.mjs';

// todo：当前要你评分的考核单；done：你已经评完的。
type Props={assessments:any[];selectedId:string;onSelect:(id:string)=>void;busy:boolean;todo?:Set<string>;done?:Set<string>;confirm?:Set<string>};
const NONE=new Set<string>(),LONG=8,initials=(name:string)=>(name||'').replace(/[（(].*$/,'').slice(-2);
const department=(a:any)=>(a.departmentPath||a.hrbpAssignmentSnapshot?.departmentPath||a.department||'未设置部门').trim();
const status=(a:any)=>a.status==='archived'?'已归档':a.status==='published'?'已发布':allModulesDisabled(a)?'本月免考':tasksOnly(a)?(a.setupGate?'待确认考评表':a.preview?.ready?'已评分':'待上级评分'):!moduleEnabled(a,'quality')?'保留项目评分中':a.setupGate?'待确认考评表':a.monthlySubmission?.status==='returned'?'退回补充':a.monthlySubmission?.status==='submitted'?'已提交':'待员工填写';
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});

// Filter only the already-authorized monthly collection. Filtering never switches a form.
export function TeamAssessmentPicker({assessments,selectedId,onSelect,busy,todo=NONE,done=NONE,confirm=NONE}:Props){
 const [chosenDepartment,setDepartment]=useState(''),[query,setQuery]=useState('');
 const groups=new Map<string,any[]>();
 for(const a of assessments){const key=department(a);if(!groups.has(key))groups.set(key,[]);groups.get(key)!.push(a);}
 const departments=[...groups.keys()].sort(compare),effectiveDepartment=groups.has(chosenDepartment)?chosenDepartment:'',search=query.trim().normalize('NFKC').toLocaleLowerCase();
 const matching=departments.filter(key=>!effectiveDepartment||key===effectiveDepartment).map(key=>({key,rows:groups.get(key)!.filter(a=>!search||(a.employeeName||'').normalize('NFKC').toLocaleLowerCase().includes(search)).sort((a,b)=>compare(a.employeeName||'',b.employeeName||''))})).filter(group=>group.rows.length);
 const waiting=matching.flatMap(g=>g.rows).filter(a=>todo.has(a.id)),rest=matching.map(g=>({key:g.key,rows:g.rows.filter(a=>!todo.has(a.id))})).filter(g=>g.rows.length),mine=todo.size+done.size,rated=done.size;
 const person=(a:any)=>{const due=todo.has(a.id);return <button type="button" key={a.id} className={'team-picker-person'+(selectedId===a.id?' is-selected':'')+(due?' is-todo':'')} aria-current={selectedId===a.id?'true':undefined} disabled={busy} onClick={()=>{if(a.id!==selectedId)onSelect(a.id);}}><span className="avatar" aria-hidden="true">{initials(a.employeeName)}</span><span className="team-picker-person-text"><b>{a.employeeName}</b><small>{due?(confirm.has(a.id)?'已打分，待确认':a.department||'待评分'):done.has(a.id)&&a.status==='active'?'你已评完':status(a)}</small></span>{due?<em className="todo-tag">待评</em>:done.has(a.id)?<CheckCircle2 size={16} aria-hidden="true"/>:<ChevronRight size={16} aria-hidden="true"/>}</button>;};
 const count=matching.reduce((sum,group)=>sum+group.rows.length,0),selected=assessments.find(a=>a.id===selectedId),selectedHidden=!!selected&&!matching.some(group=>group.rows.some(a=>a.id===selectedId)),filtered=!!effectiveDepartment||!!query;
 const clear=()=>{setDepartment('');setQuery('');};
 return <aside className="panel team-picker" aria-label="按部门选择考核员工">
  <div className="team-picker-tools">
   <div className="team-picker-title"><h3>考评名单</h3><span>{mine?'已评 '+rated+' / '+mine+' 人':assessments.length+' 人'}</span></div>
   {mine>0&&<div className="team-picker-bar" role="progressbar" aria-label="我的评分进度" aria-valuemin={0} aria-valuemax={mine} aria-valuenow={rated}><i style={{width:rated/mine*100+'%'}}/></div>}
   {(assessments.length>LONG||filtered)&&<><div className="team-picker-fields">
    <label className="team-picker-field">部门<select value={effectiveDepartment} onChange={e=>setDepartment(e.target.value)} aria-label="筛选考核部门"><option value="">全部部门（{departments.length}）</option>{departments.map(key=><option value={key} key={key}>{key}（{groups.get(key)!.length}人）</option>)}</select></label>
    <label className="team-picker-field">员工姓名<div className="team-picker-search"><Search size={16} aria-hidden="true"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索姓名" aria-label="搜索考核员工姓名"/>{query&&<button type="button" aria-label="清空姓名搜索" onClick={()=>setQuery('')}><X size={15}/></button>}</div></label>
   </div>
   <div className="team-picker-count"><span role="status" aria-live="polite">显示 {count} / {assessments.length} 人</span>{filtered&&<button type="button" onClick={clear}>清除筛选</button>}</div></>}
   {selectedHidden&&<p className="team-picker-current">仍在查看 <b>{selected.employeeName}</b> · {selected.department}。{count?'请从下方名单选择要切换的员工。':'可清除筛选以重新查找。'}</p>}
  </div>
  <div className="team-picker-list">
   {waiting.length>0&&<section className="team-picker-group is-todo" aria-label="待你评分"><h4><span>待你评分</span><span>{waiting.length} 人</span></h4><div className="team-picker-members">{waiting.map(person)}</div></section>}
   {rest.map(group=><section className="team-picker-group" key={group.key} aria-label={group.key+'考核员工'}><h4 title={group.key}><span>{group.key}</span><span>{group.rows.length} 人</span></h4><div className="team-picker-members">{group.rows.map(person)}</div></section>)}
   {!count&&<div className="team-picker-empty"><Users size={25} aria-hidden="true"/><b>{assessments.length?'没找到匹配员工':'本月没有可查看的考核单'}</b><p>{assessments.length?'可换一个部门、缩短姓名，或清除筛选后重新查找。':'这里只展示你有权限查看的人员。'}</p>{filtered&&<button type="button" onClick={clear}>重新查看全部名单</button>}</div>}
  </div>
 </aside>;
}
