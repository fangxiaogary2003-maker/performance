'use client';
import React,{useState} from 'react';
import {Send,Users,FileText,ClipboardCheck,ArrowRight,ChevronDown,ChevronRight} from 'lucide-react';
import {departmentLabel} from './department-groups';
import {RegularStart} from './regular-start';
import {CycleStatus} from './cycle-status';
import {Hint} from './hint';
import {cycleLabel} from '../lib/assessment-period.mjs';
import {KIND_LABELS} from '../lib/assess-kind.mjs';
type Any=any;
// 绩效考核工作台的二级目录：按考核顺序排列。overview 是评分待办。
export const WORKBENCH_STEPS:Any=[['launch','考核周期启动',Send],['roster','考核人员维护',Users],['forms','考评表维护',FileText],['overview','考评任务',ClipboardCheck],['publish','发布考核结果',Send]];
export const workbenchStep=(page:string)=>({assign:'roster',team:'overview',review:'overview',reports:'overview'} as Any)[page]||page;
// 手机上左侧菜单收起，用页面顶部的步骤条切换。
export function WorkbenchSteps({page,onGo}:Any){const now=workbenchStep(page);return <nav className="wb-steps" aria-label="绩效考核工作台目录">{WORKBENCH_STEPS.map(([k,l]:Any,i:number)=><button key={k} className={now===k?'is-active':''} aria-current={now===k?'page':undefined} onClick={()=>onGo(k)}><i>{i+1}</i>{l}</button>)}</nav>;}
export function PageTabs({tabs,page,onGo}:Any){return tabs.length<2?null:<div className="publish-scope page-tabs">{tabs.map(([k,l]:Any)=><button type="button" key={k} className={page===k?'is-active':''} onClick={()=>onGo(k)}>{l}</button>)}</div>;}
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
const ready=(p:Any,i:number)=>!p.issue&&['monthly','quarter'].includes(p.states[i]);
// 默认选中：本期、下一期里还没发起的月份；都发起过则看有没有要补发的人，最后回到本期。
const defaultMonth=(people:Any)=>{const has=(i:number)=>people.some((p:Any)=>ready(p,i)),started=(i:number)=>people.some((p:Any)=>p.states[i]==='in');return [0,1].find(i=>has(i)&&!started(i))??[0,1].find(has)??0;};
// 1 考核周期启动
// 1 考核周期启动：月度 / 季度按部门发起，转正考核按单个员工发起。
export function LaunchPage({data,onAction,busy,onNext,onGo}:Any){
 const [tab,T]=useState('cycle');
 return <><PageTabs page={tab} onGo={T} tabs={[['cycle','月度 / 季度考核发起'],['regular','转正考核发起'],['status','考核周期状态']]}/>{tab==='regular'?<RegularStart data={data} onAction={onAction} busy={busy} onGo={onGo}/>:tab==='status'?<CycleStatus data={data} onAction={onAction} busy={busy}/>:<CycleLaunch data={data} onAction={onAction} busy={busy} onNext={onNext}/>}</>;
}
function CycleLaunch({data,onAction,busy,onNext}:Any){
 const d=data.launch,admin=data.user.roles.includes('admin'),first=d?defaultMonth(d.people):0;
 const [picked,P]=useState<string|null>(null),[off,O]=useState<string[]>([]),[open,Op]=useState<string[]>([]);if(!d)return null;
 const i=Math.max(0,picked?d.months.findIndex((m:Any)=>m.month===picked):first),m=d.months[i];
 const depts=[...new Set<string>(d.people.map(departmentLabel))].sort(compare).map(name=>{const list=d.people.filter((p:Any)=>departmentLabel(p)===name),go=list.filter((p:Any)=>ready(p,i));
  return {name,list,go,monthly:go.filter((p:Any)=>p.states[i]==='monthly').length,quarter:go.filter((p:Any)=>p.states[i]==='quarter').length,done:list.filter((p:Any)=>p.states[i]==='in').length,none:list.filter((p:Any)=>['none','out'].includes(p.states[i])).length,issues:list.filter((p:Any)=>p.issue&&p.states[i]!=='in')};});
 const chosen=depts.filter(x=>x.go.length&&!off.includes(x.name)),people=chosen.flatMap(x=>x.go),sum=(k:'monthly'|'quarter')=>chosen.reduce((n,x)=>n+x[k],0),done=depts.reduce((n,x)=>n+x.done,0),label=cycleLabel({month:m.month});
 const state=(p:Any)=>p.states[i]==='in'?'已发起':p.issue?p.issue:p.states[i]==='out'?'本期不考核':p.states[i]==='none'?'仅季度考核，本月不考核':(KIND_LABELS as Any)[p.states[i]];
 async function launch(){
  if(!window.confirm(`发起 ${label}？\n\n${chosen.length} 个部门，${people.length} 人：月度考核 ${sum('monthly')} 人${sum('quarter')?'，季度考核 '+sum('quarter')+' 人':''}。\n截止 ${m.due}，飞书提醒按原有计划发送。`))return;
  P(m.month);await onAction('launchCycle',{month:m.month,personIds:people.map((p:Any)=>p.id)},false);}
 return <section className="panel launch-panel"><div className="panel-heading"><h3>发起月度 / 季度考核 <span>{admin?'全部部门':'你负责的部门'}</span></h3></div>
  <div className="setting-bottom"><Hint>选择月份和部门后发起。每人做月度还是季度考核，按“考核人员维护”里的周期类别确定；3、6、9、12月做季度考核的人员，当月不再做月度考核。各HRBP分别发起自己的部门，互不影响。{!admin&&'你本人的考核由其他HRBP或管理员发起。'}</Hint></div>
  <div className="launch-months" role="group" aria-label="选择考核月份">{d.months.map((x:Any,n:number)=>{const wait=d.people.filter((p:Any)=>ready(p,n)).length,has=d.people.some((p:Any)=>p.states[n]==='in');return <button key={x.month} type="button" aria-pressed={n===i} className={n===i?'is-active':''} onClick={()=>{P(x.month);O([]);Op([]);}}><b>{cycleLabel({month:x.month})}</b><small>{!has?'未发起':wait?'部分已发起，还有 '+wait+' 人':'已发起'}</small></button>;})}</div>
  <div className="table-scroll"><table className="people-table launch-table"><thead><tr><th>部门</th><th>月度考核</th><th>季度考核</th><th>本月不考核</th><th>已发起</th><th>待补资料</th></tr></thead><tbody>{depts.map(x=>{const show=open.includes(x.name);return <React.Fragment key={x.name}><tr>
   <td><span className="launch-dept"><input type="checkbox" aria-label={'发起 '+x.name} disabled={!x.go.length} checked={x.go.length>0&&!off.includes(x.name)} onChange={e=>O(e.target.checked?off.filter(n=>n!==x.name):[...off,x.name])}/><button type="button" className="link-button" aria-expanded={show} onClick={()=>Op(show?open.filter(n=>n!==x.name):[...open,x.name])}>{show?<ChevronDown size={14}/>:<ChevronRight size={14}/>}{x.name}<small>{x.list.length} 人</small></button></span></td>
   <td>{x.monthly||'—'}</td><td>{x.quarter||'—'}</td><td>{x.none||'—'}</td><td>{x.done||'—'}</td><td>{x.issues.length?<span className="warn-text">{x.issues.length}</span>:'—'}</td></tr>
   {show&&<tr className="launch-names"><td colSpan={6}>{x.list.map((p:Any)=><span key={p.id}>{p.name}<small className={p.issue&&p.states[i]!=='in'?'warn-text':''}>{state(p)}</small></span>)}</td></tr>}</React.Fragment>;})}</tbody></table></div>
  <div className="launch-foot"><p>{people.length?<>将发起 <b>{people.length}</b> 人，截止 {m.due}</>:done?<>{label}已发起 <b>{done}</b> 人，截止 {m.due}</>:'本月没有可以发起的人员。'}</p>
   {done>0&&<button onClick={()=>onNext(m.cycleId)}>去维护人员<ArrowRight size={14}/></button>}{people.length>0&&<button className="primary" disabled={busy} onClick={launch}><Send size={14}/>发起考核</button>}</div>
  {m.launches.length>0&&<div className="launch-log">{m.launches.map((x:Any)=><p key={x.at}>{x.at.slice(0,10)} {x.actorName} 发起 {x.count} 人</p>)}</div>}
 </section>;
}
