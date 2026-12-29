'use client';
import React,{useEffect,useState} from 'react';
import {ChevronRight,ChevronDown} from 'lucide-react';
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
export const departmentLabel=(x:any)=>(x?.departmentPath||x?.department||x?.dept||'').trim()||'未设置部门';
// Table body grouped by department: department rows first, click a department to show its people.
// action(list,name) puts a control at the right end of the department row.
// expandAll opens every group at first (used while searching or filtering); each one can still be folded.
export function DepartmentGroups({rows,dept=departmentLabel,head,colSpan,renderRow,summary,action,expandAll=false,empty,unit='人',className=''}:any){
 const [open,O]=useState<Record<string,boolean>>({}),[shut,S]=useState<Record<string,boolean>>({});
 useEffect(()=>{if(!expandAll)S({});},[expandAll]);
 const groups=new Map<string,any[]>();for(const r of rows){const d=dept(r);if(!groups.has(d))groups.set(d,[]);groups.get(d)!.push(r);}
 const names=[...groups.keys()].sort(compare),allOpen=names.length>0&&names.every(n=>open[n]);
 return <div className="table-scroll"><table className={'people-table dept-groups '+className}><thead><tr>{head.map((x:string,i:number)=><th key={x+i}>{i===0&&names.length>1&&!expandAll?<button className="dept-toggle-all" onClick={()=>O(allOpen?{}:Object.fromEntries(names.map(n=>[n,true])))}>{allOpen?'全部收起':'全部展开'}</button>:null}{x}</th>)}</tr></thead>
  <tbody>{names.map(name=>{const list=groups.get(name)!,expanded=expandAll?!shut[name]:!!open[name],toggle=()=>expandAll?S({...shut,[name]:expanded}):O({...open,[name]:!expanded});return <React.Fragment key={name}>
   <tr className={'dept-row'+(expanded?' is-open':'')} onClick={toggle}><td colSpan={colSpan}><div className="dept-row-inner"><button type="button" className="dept-fold" aria-expanded={expanded} aria-label={(expanded?'收起':'展开')+name} title={expanded?'收起':'展开'} onClick={e=>{e.stopPropagation();toggle();}}>{expanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button><b>{name}</b><span className="dept-count">{list.length} {unit}</span>{summary&&<span className="dept-summary">{summary(list)}</span>}{action&&<span className="dept-action" onClick={e=>e.stopPropagation()}>{action(list,name)}</span>}</div></td></tr>
   {expanded&&list.map((r:any,i:number)=><React.Fragment key={r.id||r.personId||i}>{renderRow(r)}</React.Fragment>)}
  </React.Fragment>;})}</tbody></table>{!rows.length&&empty&&<div className="setting-bottom"><p>{empty}</p></div>}</div>;
}
