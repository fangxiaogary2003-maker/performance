'use client';
import React,{useState} from 'react';
import {Search,X,ChevronRight,Users} from 'lucide-react';
import {moduleEnabled,tasksOnly,allModulesDisabled} from '../lib/module-policy.mjs';

type Props={assessments:any[];selectedId:string;onSelect:(id:string)=>void;busy:boolean};
const department=(a:any)=>(a.departmentPath||a.hrbpAssignmentSnapshot?.departmentPath||a.department||'未设置部门').trim();
const status=(a:any)=>a.status==='archived'?'已归档':a.status==='published'?'已发布':allModulesDisabled(a)?'本月免考':tasksOnly(a)?(a.setupGate?'待确认考评表':a.preview?.ready?'已评分':'待上级评分'):!moduleEnabled(a,'quality')?'保留项目评分中':a.setupGate?'待确认考评表':a.monthlySubmission?.status==='returned'?'退回补充':a.monthlySubmission?.status==='submitted'?'已提交':'待员工填写';
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});

// Filter only the already-authorized monthly collection. Filtering never switches a form.
export function TeamAssessmentPicker({assessments,selectedId,onSelect,busy}:Props){
 const [chosenDepartment,setDepartment]=useState(''),[query,setQuery]=useState('');
 const groups=new Map<string,any[]>();
 for(const a of assessments){const key=department(a);if(!groups.has(key))groups.set(key,[]);groups.get(key)!.push(a);}
 const departments=[...groups.keys()].sort(compare),effectiveDepartment=groups.has(chosenDepartment)?chosenDepartment:'',search=query.trim().normalize('NFKC').toLocaleLowerCase();
 const matching=departments.filter(key=>!effectiveDepartment||key===effectiveDepartment).map(key=>({key,rows:groups.get(key)!.filter(a=>!search||(a.employeeName||'').normalize('NFKC').toLocaleLowerCase().includes(search)).sort((a,b)=>compare(a.employeeName||'',b.employeeName||''))})).filter(group=>group.rows.length);
 const count=matching.reduce((sum,group)=>sum+group.rows.length,0),selected=assessments.find(a=>a.id===selectedId),selectedHidden=!!selected&&!matching.some(group=>group.rows.some(a=>a.id===selectedId)),filtered=!!effectiveDepartment||!!query;
 const clear=()=>{setDepartment('');setQuery('');};
 return <aside className="panel team-picker" aria-label="按部门选择考核员工">
  <div className="team-picker-tools">
   <div className="team-picker-title"><h3>按部门选人</h3><span>{assessments.length} 人</span></div>
   <div className="team-picker-fields">
    <label className="team-picker-field">部门<select value={effectiveDepartment} onChange={e=>setDepartment(e.target.value)} aria-label="筛选考核部门"><option value="">全部部门（{departments.length}）</option>{departments.map(key=><option value={key} key={key}>{key}（{groups.get(key)!.length}人）</option>)}</select></label>
    <label className="team-picker-field">员工姓名<div className="team-picker-search"><Search size={16} aria-hidden="true"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索姓名" aria-label="搜索考核员工姓名"/>{query&&<button type="button" aria-label="清空姓名搜索" onClick={()=>setQuery('')}><X size={15}/></button>}</div></label>
   </div>
   <div className="team-picker-count"><span role="status" aria-live="polite">显示 {count} / {assessments.length} 人</span>{filtered&&<button type="button" onClick={clear}>清除筛选</button>}</div>
   {selectedHidden&&<p className="team-picker-current">仍在查看 <b>{selected.employeeName}</b> · {selected.department}。{count?'请从下方名单选择要切换的员工。':'可清除筛选以重新查找。'}</p>}
  </div>
  <div className="team-picker-list">
   {matching.map(group=><section className="team-picker-group" key={group.key} aria-label={group.key+'考核员工'}><h4 title={group.key}><span>{group.key}</span><span>{group.rows.length} 人</span></h4><div className="team-picker-members">{group.rows.map(a=><button type="button" key={a.id} className={'team-picker-person'+(selectedId===a.id?' is-selected':'')} aria-current={selectedId===a.id?'true':undefined} disabled={busy} onClick={()=>{if(a.id!==selectedId)onSelect(a.id);}}><span className="avatar" aria-hidden="true">{a.employeeName.slice(-2)}</span><span className="team-picker-person-text"><b>{a.employeeName}</b><small>{status(a)}</small></span><ChevronRight size={16} aria-hidden="true"/></button>)}</div></section>)}
   {!count&&<div className="team-picker-empty"><Users size={25} aria-hidden="true"/><b>{assessments.length?'没找到匹配员工':'本月没有可查看的考核单'}</b><p>{assessments.length?'可换一个部门、缩短姓名，或清除筛选后重新查找。':'这里只展示你有权限查看的人员。'}</p>{filtered&&<button type="button" onClick={clear}>重新查看全部名单</button>}</div>}
  </div>
 </aside>;
}
