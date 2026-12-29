'use client';
import React,{useMemo,useState} from 'react';
import {ChevronRight,ChevronDown,Search,UserCog} from 'lucide-react';
import {Hint} from './hint';
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
const NONE='';
// 可选多位：第一位为主责，其余共同负责，权限相同。
export function HrbpPicker({ids,onChange,candidates,placeholder,disabled}:any){
 const left=candidates.filter((p:any)=>!ids.includes(p.id)),name=(id:string)=>candidates.find((p:any)=>p.id===id)?.name||'已停用人员';
 return <div className="hrbp-picker">{ids.length>0&&<div className="quarter-chips">{ids.map((id:string,i:number)=><button type="button" key={id} disabled={disabled} aria-label={'移除HRBP '+name(id)} onClick={()=>onChange(ids.filter((x:string)=>x!==id))}>{name(id)}{i===0&&ids.length>1&&<small>主责</small>}<span aria-hidden="true">×</span></button>)}</div>}
  <select aria-label="添加HRBP" disabled={disabled||ids.length>=10} value="" onChange={e=>{if(e.target.value)onChange([...ids,e.target.value]);}}><option value="">{ids.length?'再添加一位HRBP':placeholder}</option>{left.map((p:any)=><option key={p.id} value={p.id}>{p.name}{p.dept?' · '+p.dept:''}</option>)}</select></div>;
}
// Department head / HRBP editor; head becomes the default direct manager, the HRBP becomes the department HRBP rule.
function DepartmentEditor({d,org,busy,onAction,onClose}:any){
 const [head,H]=useState(d.headId||NONE),[hrbpIds,R]=useState<string[]>(d.hrbpIds||[]),[note,N]=useState('');
 const label=(p:any)=>p.name+(p.dept?' · '+p.dept:'');
 const heads=[...org.candidates.heads].sort((a:any,b:any)=>compare(a.name,b.name)),hrbps=[...org.candidates.hrbps].sort((a:any,b:any)=>compare(a.name,b.name));
 const changed=head!==(d.headId||NONE)||JSON.stringify(hrbpIds)!==JSON.stringify(d.hrbpIds||[]);
 async function save(){if(await onAction('setDepartment',{departmentId:d.id,headId:head||null,hrbpIds,note},false))onClose();}
 return <div className="relation-editor">
  <label>部门负责人<select value={head} onChange={e=>H(e.target.value)}><option value={NONE}>不设置（跟随飞书直属上级）</option>{heads.map((p:any)=><option key={p.id} value={p.id}>{label(p)}</option>)}</select></label>
  <div className="relation-field">部门HRBP（可多位）<HrbpPicker ids={hrbpIds} onChange={R} candidates={hrbps} placeholder={d.parentId?'不单独设置（沿用上级部门）':'不设置'} disabled={busy}/></div>
  <label className="relation-reason">说明<input maxLength={500} placeholder="选填，例如：组织调整" value={note} onChange={e=>N(e.target.value)}/></label>
  <p>部门负责人将成为本部门及下级部门（未设负责人的）成员的默认直属上级；负责人本人的上级取上级部门负责人。部门HRBP对本部门及下级部门（未单独设置的）成员生效；多位HRBP共同负责，任何一位都可以设置、评分和确认发布，每位员工只需一份HRBP评分。手动指定过上级或HRBP的员工不受影响。本期未发布的考核单改由新负责人评分，原评分移入历史记录。</p>
  <div className="relation-actions"><button className="primary" disabled={busy||!changed} onClick={save}>保存设置</button><button disabled={busy} onClick={onClose}>取消</button></div>
 </div>;
}
export function OrgStructurePanel({data,onAction,busy}:any){
 const org=data.org;const [open,O]=useState<Record<string,boolean>>({}),[editing,E]=useState<string|null>(null),[query,Q]=useState(''),[onlyMine,M]=useState(false);
 const children=useMemo(()=>{const m=new Map<string|null,any[]>();for(const d of org?.departments||[]){const k=d.parentId||null;if(!m.has(k))m.set(k,[]);m.get(k)!.push(d);}for(const list of m.values())list.sort((a,b)=>compare(a.name,b.name));return m;},[org]);
 if(!org)return null;
 const all=org.departments,q=query.trim().toLocaleLowerCase();
 const byId=new Map(all.map((d:any)=>[d.id,d]));
 // Search / "only mine" show matching departments with their ancestors.
 const keep=new Set<string>();
 const filtering=!!q||onlyMine;
 if(filtering)for(const d of all){if((!q||d.name.toLocaleLowerCase().includes(q)||(d.headName||'').toLocaleLowerCase().includes(q))&&(!onlyMine||d.canManage)){for(let x:any=d;x;x=byId.get(x.parentId))keep.add(x.id);}}
 const levels=[1,2,3].map(l=>all.filter((d:any)=>d.level===l).length);
 const rows:any[]=[];
 const walk=(parent:string|null)=>{for(const d of children.get(parent)||[]){if(filtering&&!keep.has(d.id))continue;rows.push(d);const expanded=filtering||open[d.id]||(open[d.id]===undefined&&d.level<2);if(expanded)walk(d.id);}};
 walk(null);
 return <section className="panel org-panel"><div className="panel-heading"><h3>组织架构 <span>{levels[0]} 个一级部门 · {levels[1]} 个二级部门 · {levels[2]} 个三级部门</span></h3></div>
  <div className="setting-bottom"><Hint>部门层级和人员归属以飞书通讯录为准（在飞书调整后同步即可更新）。这里设置各部门的负责人和HRBP：{data.user.roles.includes('admin')?'管理员可设置所有部门。':'HRBP可设置自己负责的部门（部门没有设置HRBP时，须负责部门全部人员）；会改变本人上级或HRBP的，由管理员设置。'}</Hint></div>
  <div className="roster-tools"><label className="roster-search"><Search size={14}/><input aria-label="搜索部门或负责人" placeholder="搜索部门或负责人" value={query} onChange={e=>Q(e.target.value)}/></label>{!data.user.roles.includes('admin')&&<label className="org-only"><input type="checkbox" checked={onlyMine} onChange={e=>M(e.target.checked)}/>只看我可设置的部门</label>}</div>
  <div className="table-scroll"><table className="people-table org-table"><thead><tr>{['部门','层级','人数','部门负责人','部门HRBP','操作'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map(d=>{const has=(children.get(d.id)||[]).length>0,expanded=filtering||open[d.id]||(open[d.id]===undefined&&d.level<2);return <React.Fragment key={d.id}><tr>
   <td><div className="org-name" style={{paddingLeft:(d.level-1)*20}}>{has?<button className="org-toggle" aria-label={expanded?'收起':'展开'} onClick={()=>O({...open,[d.id]:!expanded})}>{expanded?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</button>:<span className="org-toggle"/>}<b>{d.name}</b></div></td>
   <td><span className={'org-level l'+Math.min(d.level,4)}>{d.levelName}</span></td><td>{d.memberCount}<small>本部门 {d.directCount}</small></td>
   <td>{d.headName||<span className="subtle">未设置</span>}</td>
   <td>{d.hrbpName?d.hrbpName:d.effectiveHrbpName?<span className="subtle">沿用：{d.effectiveHrbpName}</span>:<span className="subtle">未设置</span>}</td>
   <td>{d.canManage?editing!==d.id&&<button className="link-button" disabled={busy} onClick={()=>E(d.id)}><UserCog size={12}/>设置</button>:<small>无设置权限</small>}</td>
  </tr>{editing===d.id&&<tr className="relation-row"><td colSpan={6}><DepartmentEditor d={d} org={org} busy={busy} onAction={onAction} onClose={()=>E(null)}/></td></tr>}</React.Fragment>;})}</tbody></table>{!rows.length&&<div className="setting-bottom"><p>{all.length?'没有符合条件的部门。':'暂无部门数据，请先同步飞书通讯录。'}</p></div>}</div>
 </section>;
}
