'use client';
import React,{useState} from 'react';
import {Send,FileText,Users,ArrowRight} from 'lucide-react';
import {Hint} from './hint';
import {departmentLabel} from './department-groups';
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
const stateOf=(r:any)=>r.assessmentStatus!=='active'?['accepted','结果已发布']:!r.submitted?r.setup&&r.setup.state!=='confirmed'?['planned',r.setup.problem?'待设置考评表':'待确认考评表']:['returned','待员工自评']:['submitted','评分中'];
// 转正考核：HRBP随时为单个试用期员工发起，不需要管理员开启月份。
export function RegularStart({data,onAction,busy,onGo}:any){
 const [id,I]=useState(''),[due,D]=useState(''),[done,N]=useState('');if(!data.launch)return null;
 const people=data.launch.people.filter((p:any)=>p.regularIssue!==undefined),depts=[...new Set<string>(people.map(departmentLabel))].sort(compare),p=people.find((x:any)=>x.id===id&&!x.regularIssue);
 const months=new Map(data.cycles.filter((c:any)=>c.regular).map((c:any)=>[c.id,c.month])),records=(data.roster||[]).filter((r:any)=>months.has(r.cycleId)&&r.state==='included'&&r.canManage).sort((a:any,b:any)=>String(months.get(b.cycleId)).localeCompare(String(months.get(a.cycleId)))||compare(a.name,b.name));
 async function start(){if(await onAction('startRegular',{personId:p.id,...(due?{due}:{})},false)){N(p.name);I('');D('');}}
 return <section className="panel"><div className="panel-heading"><h3>转正考核发起 <span>试用期员工 {people.length} 人</span></h3></div>
  <div className="setting-bottom"><Hint>一次为一名试用期员工发起，随时可以发起，不影响当月的月度考核。内容和权重与月度考核相同，考核整个试用期的表现，按试用期标准定级。</Hint></div>
  {done&&<p className="notice-inline regular-note" role="status">已为{done}发起转正考核并通知本人。请在下方设置考评表和跨部门评分人；考评表提交确认后，开始员工自评和跨部门评分。</p>}
  {people.length?<div className="regular-form"><label className="sheet-field">试用期员工<select aria-label="选择转正考核员工" value={p?id:''} onChange={e=>{I(e.target.value);N('');}}><option value="">请选择员工</option>{depts.map(d=><optgroup key={d} label={d}>{people.filter((x:any)=>departmentLabel(x)===d).sort((a:any,b:any)=>compare(a.name,b.name)).map((x:any)=><option key={x.id} value={x.id} disabled={!!x.regularIssue}>{x.name}{x.regularIssue?'（'+x.regularIssue+'）':''}</option>)}</optgroup>)}</select></label>
    <label className="sheet-field">完成日期<input type="date" aria-label="转正考核完成日期" value={due} onChange={e=>D(e.target.value)}/></label>
    <button className="primary" disabled={busy||!p} onClick={start}><Send size={14}/>发起并通知员工</button>
    <small>{p?`${departmentLabel(p)} · 直属上级 ${p.managerName||'未设置'} · HRBP ${p.hrbpName||'未设置'}`:'完成日期不填时，默认7天后。'}</small></div>
   :<div className="regular-form"><small>你负责的人员中还没有试用期员工。</small></div>}
  <div className="regular-link"><span>名单里没有要发起的人？先把员工类别设为“试用期员工”。</span><button onClick={()=>onGo('roster')}>去考核人员维护<ArrowRight size={14}/></button></div>
  {records.length>0&&<div className="table-scroll"><table className="people-table"><thead><tr>{['员工','部门','发起月份','完成日期','状态','操作'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{records.map((r:any)=>{const [tone,label]=stateOf(r),live=r.assessmentStatus==='active';return <tr key={r.assessmentId}><td><b>{r.name}</b></td><td>{departmentLabel(r)}</td><td>{String(months.get(r.cycleId))}</td><td>{r.regularDue||'—'}</td><td><span className={'badge '+tone}><i/>{label}</span></td><td>{live?<div className="button-row regular-actions"><button onClick={()=>onGo('forms',r.cycleId)}><FileText size={13}/>设置考评表</button>{!r.noCross&&<button onClick={()=>onGo('assign',r.cycleId)}><Users size={13}/>{r.reviewerNames?.length?'更换评分人':'指定评分人'}</button>}</div>:'—'}</td></tr>;})}</tbody></table></div>}</section>;
}
