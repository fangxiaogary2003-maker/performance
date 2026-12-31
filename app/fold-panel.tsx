import React,{useId,useState} from 'react';
import {ChevronDown} from 'lucide-react';
// 工作台的下拉区：平时只留标题和人数，点标题展开明细。
// 展开过的在本次打开期间保持展开，评完一个人回到工作台不用再点。
const opened=new Map<string,boolean>();
export function FoldPanel({id,owner,title,todo='',meta='',more='展开明细',actions=null,className='',children}:any){
 const key=owner+':'+id,body=useId(),[,redraw]=useState(0),open=opened.get(key)??false;
 return <section className={'panel fold-panel '+className+(open?' is-open':'')} id={id}><div className="panel-heading"><h3><button type="button" className="fold-toggle" aria-expanded={open} aria-controls={body} onClick={()=>{opened.set(key,!open);redraw(n=>n+1);}}><b>{title}</b>{todo&&<em className="fold-todo">{todo}</em>}{meta&&<small>{meta}</small>}<i>{open?'收起':more}<ChevronDown size={16}/></i></button></h3>{actions&&<div className="button-row">{actions}</div>}</div>
  <div id={body} className="fold-body" hidden={!open}>{open&&children}</div></section>;
}
