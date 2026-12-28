'use client';
import React,{useState} from 'react';
import {ChevronRight,ChevronDown} from 'lucide-react';
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
export const departmentLabel=(x:any)=>(x?.departmentPath||x?.department||x?.dept||'').trim()||'未设置部门';
// Table body grouped by department: department rows first, click a department to show its people.
// action(list,name) puts a control at the right end of the department row.
// expandAll opens every group (used while searching or filtering).
export function DepartmentGroups({rows,dept=departmentLabel,head,colSpan,renderRow,summary,action,expandAll=false,empty,unit='人',className=''}:any){
 const [open,O]=useState<Record<string,boolean>>({});
 const groups=new Map<string,any[]>();for(const r of rows){const d=dept(r);if(!groups.has(d))groups.set(d,[]);groups.get(d)!.push(r);}
 const names=[...groups.keys()].sort(compare),allOpen=names.length>0&&names.every(n=>open[n]);
 return <div className="table-scroll"><table className={'people-table dept-groups '+className}><thead><tr>{head.map((x:string,i:number)=><th key={x+i}>{i===0&&names.length>1&&!expandAll?<button className="dept-toggle-all" onClick={()=>O(allOpen?{}:Object.fromEntries(names.map(n=>[n,true])))}>{allOpen?'全部收起':'全部展开'}</button>:null}{x}</th>)}</tr></thead>
  <tbody>{names.map(name=>{const list=groups.get(name)!,expanded=expandAll||!!open[name];return <React.Fragment key={name}>
   <tr className={'dept-row'+(expanded?' is-open':'')} onClick={()=>O({...open,[name]:!open[name]})}><td colSpan={colSpan}><div className="dept-row-inner">{expanded?<ChevronDown size={15}/>:<ChevronRight size={15}/>}<b>{name}</b><span className="dept-count">{list.length} {unit}</span>{summary&&<span className="dept-summary">{summary(list)}</span>}{action&&<span className="dept-action" onClick={e=>e.stopPropagation()}>{action(list,name)}</span>}</div></td></tr>
   {expanded&&list.map((r:any,i:number)=><React.Fragment key={r.id||r.personId||i}>{renderRow(r)}</React.Fragment>)}
  </React.Fragment>;})}</tbody></table>{!rows.length&&empty&&<div className="setting-bottom"><p>{empty}</p></div>}</div>;
}
