'use client';
import React,{useMemo,useState} from 'react';
import {Send,Users,FileText,ClipboardCheck,PenLine,ArrowRight,ChevronDown,ChevronRight} from 'lucide-react';
import {DepartmentGroups,departmentLabel} from './department-groups';
import {RegularStart} from './regular-start';
import {Hint} from './hint';
import {WorkSheetImportButton} from './work-sheet';
import {TaskTableImportButton} from './task-table-import';
import {OkrImportButton} from './okr-import';
import {cycleLabel} from '../lib/assessment-period.mjs';
import {KIND_LABELS} from '../lib/assess-kind.mjs';
import {QUARTER_ITEMS,PROFIT_STANDARD,TALENT_STANDARD} from '../lib/quarter-review.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
type Any=any;
// 绩效考核工作台的二级目录：按考核顺序排列。overview 是评分待办。
export const WORKBENCH_STEPS:Any=[['launch','考核周期启动',Send],['roster','考核人员维护',Users],['forms','考评表维护',FileText],['overview','考评任务',ClipboardCheck]];
export const workbenchStep=(page:string)=>({assign:'roster',quarter:'forms',team:'overview',review:'overview'} as Any)[page]||page;
// 手机上左侧菜单收起，用页面顶部的步骤条切换。
export function WorkbenchSteps({page,onGo}:Any){const now=workbenchStep(page);return <nav className="wb-steps" aria-label="绩效考核工作台目录">{WORKBENCH_STEPS.map(([k,l]:Any,i:number)=><button key={k} className={now===k?'is-active':''} aria-current={now===k?'page':undefined} onClick={()=>onGo(k)}><i>{i+1}</i>{l}</button>)}</nav>;}
export function PageTabs({tabs,page,onGo}:Any){return tabs.length<2?null:<div className="publish-scope page-tabs">{tabs.map(([k,l]:Any)=><button type="button" key={k} className={page===k?'is-active':''} onClick={()=>onGo(k)}>{l}</button>)}</div>;}
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
const ready=(p:Any,i:number)=>!p.issue&&['monthly','quarter'].includes(p.states[i]);
// 默认选中：本期、下一期里还没发起的月份；都发起过则看有没有要补发的人，最后回到本期。
const defaultMonth=(people:Any)=>{const has=(i:number)=>people.some((p:Any)=>ready(p,i)),started=(i:number)=>people.some((p:Any)=>p.states[i]==='in');return [0,1].find(i=>has(i)&&!started(i))??[0,1].find(has)??0;};
// 1 考核周期启动
export function CycleLaunch({data,onAction,busy,onNext}:Any){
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
 return <><section className="panel launch-panel"><div className="panel-heading"><h3>发起月度 / 季度考核 <span>{admin?'全部部门':'你负责的部门'}</span></h3></div>
  <div className="setting-bottom"><Hint>选择月份和部门后发起。每人做月度还是季度考核，按“考核人员维护”里的周期类别确定；3、6、9、12月做季度考核的人员，当月不再做月度考核。各HRBP分别发起自己的部门，互不影响。{!admin&&'你本人的考核由其他HRBP或管理员发起。'}</Hint></div>
  <div className="launch-months" role="group" aria-label="选择考核月份">{d.months.map((x:Any,n:number)=>{const wait=d.people.filter((p:Any)=>ready(p,n)).length,has=d.people.some((p:Any)=>p.states[n]==='in');return <button key={x.month} type="button" aria-pressed={n===i} className={n===i?'is-active':''} onClick={()=>{P(x.month);O([]);Op([]);}}><b>{cycleLabel({month:x.month})}</b><small>{!has?'未发起':wait?'部分已发起，还有 '+wait+' 人':'已发起'}</small></button>;})}</div>
  <div className="table-scroll"><table className="people-table launch-table"><thead><tr><th>部门</th><th>月度考核</th><th>季度考核</th><th>本月不考核</th><th>已发起</th><th>待补资料</th></tr></thead><tbody>{depts.map(x=>{const show=open.includes(x.name);return <React.Fragment key={x.name}><tr>
   <td><span className="launch-dept"><input type="checkbox" aria-label={'发起 '+x.name} disabled={!x.go.length} checked={x.go.length>0&&!off.includes(x.name)} onChange={e=>O(e.target.checked?off.filter(n=>n!==x.name):[...off,x.name])}/><button type="button" className="link-button" aria-expanded={show} onClick={()=>Op(show?open.filter(n=>n!==x.name):[...open,x.name])}>{show?<ChevronDown size={14}/>:<ChevronRight size={14}/>}{x.name}<small>{x.list.length} 人</small></button></span></td>
   <td>{x.monthly||'—'}</td><td>{x.quarter||'—'}</td><td>{x.none||'—'}</td><td>{x.done||'—'}</td><td>{x.issues.length?<span className="warn-text">{x.issues.length}</span>:'—'}</td></tr>
   {show&&<tr className="launch-names"><td colSpan={6}>{x.list.map((p:Any)=><span key={p.id}>{p.name}<small className={p.issue&&p.states[i]!=='in'?'warn-text':''}>{state(p)}</small></span>)}</td></tr>}</React.Fragment>;})}</tbody></table></div>
  <div className="launch-foot"><p>{people.length?<>将发起 <b>{people.length}</b> 人，截止 {m.due}</>:done?<>{label}已发起 <b>{done}</b> 人，截止 {m.due}</>:'本月没有可以发起的人员。'}{m.cycleId&&!m.rule&&<small>本月还没有绑定绩效方案，请管理员在“方案管理”中绑定后再发布结果。</small>}</p>
   {done>0&&<button onClick={()=>onNext(m.cycleId)}>去维护人员<ArrowRight size={14}/></button>}{people.length>0&&<button className="primary" disabled={busy} onClick={launch}><Send size={14}/>发起考核</button>}</div>
  {m.launches.length>0&&<div className="launch-log">{m.launches.map((x:Any)=><p key={x.at}>{x.at.slice(0,10)} {x.actorName} 发起 {x.count} 人</p>)}</div>}
 </section><RegularStart data={data} onAction={onAction} busy={busy}/></>;
}
// 3 考评表维护：工作任务逐人设置来源，其余按统一模板。
export function FormSetup({data,cycleId,onAction,onOpen,busy}:Any){
 const [only,F]=useState(false),cycle=data.cycles.find((c:Any)=>c.id===cycleId),all=useMemo(()=>(data.roster||[]).filter((r:Any)=>r.cycleId===cycleId&&r.state==='included'&&r.canManage),[data,cycleId]);if(!cycle)return null;
 const unset=(r:Any)=>r.task?.source==='未设置'&&r.assessmentStatus==='active',rows=(only?all.filter(unset):all),todo=all.filter(unset).length,rule=data.rules.find((r:Any)=>r.id===cycle.ruleId),w=rule?.weights,pc=(n:number)=>Math.round(n*100)/100+'%';
 const kinds=['monthly','quarter','regular'].filter(k=>all.some((r:Any)=>r.kind===k)),std=data.quarter?.standards||{profit:PROFIT_STANDARD,talent:TALENT_STANDARD};
 const WHO:Any={okr:'HRBP录入，或上级按考核表评分',quality:'直属上级和HRBP',collaboration:'两位指定评分人'},HOW:Any={okr:'在上方逐人设置',quality:'统一模板',collaboration:'统一模板',profit:std.profit,talent:std.talent};
 const items=(k:string)=>k==='quarter'?QUARTER_ITEMS.map((x:Any)=>({...x,weight:x.weight+'%'})):[['okr','工作任务',w&&pc(w.work*w.okr/100)],['quality','价值观（综合素质）',w&&pc(w.quality)],['collaboration','跨部门',w&&pc(w.work*w.collaboration/100)]].map(([key,name,weight])=>({key,name,weight:weight||'待绑定方案',by:WHO[key as string]}));
 return <><section className="panel"><div className="panel-heading"><h3>工作任务得分 <span>{all.length} 人 · {todo?todo+' 人未设置':'已全部设置'}</span></h3><div className="button-row"><WorkSheetImportButton data={data} cycleId={cycleId} onAction={onAction} busy={busy}/><TaskTableImportButton data={data} cycleId={cycleId} onAction={onAction} busy={busy}/><OkrImportButton data={data} cycleId={cycleId} onAction={onAction} busy={busy}/></div></div>
   <div className="setting-bottom"><Hint>每人每期只用一种来源：① 直接录入0—100分，可用Excel批量导入；② 导入工作任务考核表，由上级逐项评分，员工本人也可以导入；③ 从飞书多维表格导入；④ 已固定关联多维表格的部门自动同步，由管理员确认。</Hint>{todo>0&&<label className="check-label"><input type="checkbox" checked={only} onChange={e=>F(e.target.checked)}/>只看未设置的 {todo} 人</label>}</div>
   <DepartmentGroups rows={rows} head={['姓名','考核类别','得分来源','得分','员工自评','操作']} colSpan={6} expandAll={only||all.length<=8} empty={only?'已全部设置。':'本期还没有你负责的考核人员，请先发起考核周期。'} summary={(l:Any[])=>{const n=l.filter(unset).length;return n?'未设置 '+n+' 人':'已设置';}} renderRow={(r:Any)=><tr><td><b>{r.name}</b></td><td>{(KIND_LABELS as Any)[r.kind]}</td><td>{!r.task?'—':<span className={'badge '+(unset(r)?'returned':'accepted')}><i/>{r.task.source}</span>}</td><td>{r.task?.score!=null?r.task.score+' 分':'—'}</td><td>{r.submitted?'已提交':'未提交'}</td><td>{r.task&&<button onClick={()=>onOpen(r.assessmentId)}><PenLine size={13}/>{unset(r)?'去设置':'查看'}</button>}</td></tr>}/></section>
  <section className="panel"><div className="panel-heading"><h3>统一评分模板 <span>{cycleLabel(cycle)}</span></h3></div>{(kinds.length?kinds:['monthly']).map(k=><div className="form-template" key={k}><h4>{(KIND_LABELS as Any)[k]}</h4><div className="table-scroll"><table className="people-table"><thead><tr><th>考核项目</th><th>权重</th><th>谁来评</th><th>评分标准</th></tr></thead><tbody>{items(k).map((x:Any)=><tr key={x.key}><td><b>{x.name}</b></td><td>{x.weight}</td><td>{x.by}</td><td>{HOW[x.key]}</td></tr>)}</tbody></table></div></div>)}
   {([['价值观（综合素质）六项',FORM_TEMPLATE.quality],['跨部门五项',FORM_TEMPLATE.collaboration]] as Any).map(([title,list]:Any)=><details className="form-template" key={title}><summary>{title}评分标准</summary><div className="table-scroll"><table className="people-table"><tbody>{list.map((x:Any)=><tr key={x.key}><td><b>{x.name}</b><small>{x.weight}%</small></td><td>{x.standard}</td></tr>)}</tbody></table></div></details>)}</section></>;
}
