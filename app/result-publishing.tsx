'use client';
import React,{useMemo,useState} from 'react';
import {revisionFetch} from '../lib/page-revision.mjs';
import {Send,Mail,CheckCircle2,AlertCircle,RefreshCw,ShieldCheck} from 'lucide-react';
import {appPath} from '../lib/app-path.mjs';
import {MAIL_STATUS} from '../lib/result-publishing.mjs';
import {departmentLabel} from './department-groups';

const fmt=(v:any)=>typeof v==='number'?String(Math.round(v*10)/10):'—';
const time=(v:any)=>v?new Date(v).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'';
const mailTone:any={sent:'accepted',failed:'returned',no_email:'returned',not_authorized:'submitted',demo:'planned',pilot:'planned'};

// Summary used by the workbench card and the publish page.
export function publishSummary(cycle:any){
 const rows=cycle?.rows||[];
 return {ready:rows.filter((r:any)=>r.ready).length,blocked:rows.filter((r:any)=>r.status==='active'&&!r.ready).length,published:rows.filter((r:any)=>r.status!=='active').length,
  mailed:rows.filter((r:any)=>r.mail?.status==='sent').length,mailPending:rows.filter((r:any)=>r.status!=='active'&&r.mail?.status!=='sent').length,total:rows.length};
}

export function MailAuthorization({mail,onTest,testing}:any){
 const back=typeof location!=='undefined'?location.pathname+'?page=publish':'';
 if(mail?.mode==='demo')return <div className="publish-mail-bar is-demo"><Mail size={16}/><span>演示环境：发布后只记录邮件状态，不发送真实邮件。</span></div>;
 if(mail?.mode!=='feishu')return <div className="publish-mail-bar is-off"><AlertCircle size={16}/><span>当前部署未接入飞书邮箱，发布后员工可在系统中查看结果，但不会收到邮件。</span></div>;
 const authHref=(mode:string)=>appPath('/auth/mail?return_to='+encodeURIComponent(back)+(mode?'&mode='+mode:''));
 if(mail.authorized)return <div className="publish-mail-bar is-ok"><ShieldCheck size={16}/><span>{mail.persistent?<>飞书邮箱已长期授权{mail.expiresAt?'（至 '+time(mail.expiresAt)+'，每次发信自动续期）':''}，服务重启不受影响。</>:<>飞书邮箱已授权（有效至 {time(mail.expiresAt)}，服务重启后需重新授权；<a href={authHref('')}>改为长期授权</a>）。</>}发布后将以<b>你本人的飞书邮箱</b>把结果发送给员工。</span>{onTest&&<button disabled={testing} onClick={onTest}><Mail size={14}/>{testing?'正在发送…':'给自己发测试邮件'}</button>}</div>;
 return <div className="publish-mail-bar is-warn"><AlertCircle size={16}/><span>发送结果邮件前，需要先授权以你的飞书邮箱发信。长期授权在服务重启后仍然有效，凭证加密保存、只用于发信，不保存密码。<small className="publish-mail-alt">如飞书提示权限错误（应用未开通“离线访问 offline_access”），可先<a href={authHref('short')}>仅授权本次（约 2 小时）</a>。</small></span><a className="primary" href={authHref('')}><Mail size={14}/>授权飞书邮箱（长期）</a></div>;
}

// 已发布结果的等级仍按旧员工类型：列出名单和等级变化，管理员核对后一次更新。
function TypeGradeSync({list,data,headers,onRefresh,notify}:any){
 const [busy,B]=useState(false);if(!list?.length)return null;
 async function sync(){
  if(!window.confirm(`确认按当前员工类型更新 ${list.length} 人的等级？\n\n${list.slice(0,10).map((r:any)=>`${r.name}：${r.fromGrade||'—'} → ${r.toGrade||'—'}`).join('\n')}${list.length>10?'\n等':''}\n\n总分不变，考核表和绩效报告同步更新。不会自动通知员工。`))return;
  B(true);try{const r=await revisionFetch(appPath('/api/syncTypeGrades'),{method:'POST',headers:headers(),body:JSON.stringify({items:list.map(({id,toType,toGrade}:any)=>({id,toType,toGrade})),revision:data.revision})}),x=await r.json();if(!r.ok)throw Error(x.error);await onRefresh();notify(`已按当前员工类型更新 ${list.length} 人的等级`);}
  catch(e:any){notify(e.message||'操作失败');}finally{B(false);}
 }
 return <section className="panel type-grade-sync"><div className="panel-heading"><h3>等级与员工类型不一致 <span>{list[0].month} · {list.length} 人</span></h3><button className="primary" disabled={busy} onClick={sync}>按当前员工类型更新等级</button></div>
  <p className="workbench-note">这些结果发布时按原来的员工类型定级，之后在人员管理中调整了类型。更新后，等级和考核表的分档标准按当前类型显示，总分不变。</p>
  <div className="table-scroll"><table className="people-table"><thead><tr>{['员工','部门','员工类型','总分','等级变化'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{list.map((r:any)=><tr key={r.id}><td><b>{r.name}</b></td><td><small>{departmentLabel(r)}</small></td><td>{r.fromType} → {r.toType}</td><td>{fmt(r.finalScore)}</td><td>{r.fromGrade||'—'} → <b>{r.toGrade||'—'}</b></td></tr>)}</tbody></table></div></section>;
}

export function ResultPublishing({data,headers,onRefresh,notify,cycleId}:any){
 const cycles=data.publishing?.cycles||[];
 const [picked,P]=useState<Record<string,boolean>>({}),[sendMail,M]=useState(true),[busy,B]=useState(false),[last,L]=useState<any>(null),[filter,F]=useState('all'),admin=data.user.roles.includes('admin'),anyDirect=cycles.some((c:any)=>c.rows.some((r:any)=>r.direct)),anyHrbp=cycles.some((c:any)=>c.rows.some((r:any)=>r.hrbp)),both=!admin&&anyDirect&&anyHrbp,[scope,Sc]=useState(admin?(anyDirect?'direct':'all'):'all');
 // Follows the month chosen in the page header (same as the workbench), so the month and its bound scheme always match.
 const raw=cycleId?cycles.find((c:any)=>c.cycleId===cycleId):cycles[0],monthName=data.cycles?.find((c:any)=>c.id===cycleId)?.month||'';
 // Admins choose 直属下属 / 全部; a manager who is also an HRBP chooses 全部 / 直属下属 / HRBP负责人员.
 const cycle=raw&&(scope==='direct'?{...raw,rows:raw.rows.filter((r:any)=>r.direct)}:scope==='hrbp'?{...raw,rows:raw.rows.filter((r:any)=>r.hrbp)}:raw);
 const sum=publishSummary(cycle),mail=data.resultMail||{mode:'off'};
 const rows=useMemo(()=>(cycle?.rows||[]).filter((r:any)=>filter==='all'||(filter==='ready'?r.ready:filter==='blocked'?r.status==='active'&&!r.ready:r.status!=='active')),[cycle,filter]);
 const chosen=(cycle?.rows||[]).filter((r:any)=>picked[r.id]&&r.ready);
 const noEmail=chosen.filter((r:any)=>!r.email).length;
 if(!raw)return <section className="panel"><div className="setting-bottom"><p>{monthName?monthName+' 没有你可以发布的考核结果。可在右上角“考核工作月份”切换月份。':'当前没有你可以发布的考核结果。'}</p></div></section>;
 async function call(path:string,ids:string[]){
  B(true);try{const r=await revisionFetch(appPath('/api/'+path),{method:'POST',headers:headers(),body:JSON.stringify({ids,sendMail,revision:data.revision})}),x=await r.json();if(!r.ok)throw Error(x.error);
   L(x);P({});await onRefresh();const ok=x.outcome.filter((o:any)=>o.ok).length,sent=x.mail.filter((m:any)=>m.status==='sent').length;
   notify(path==='publishResults'?`已发布 ${ok} 人结果${sendMail?`，邮件已发送 ${sent} 人`:''}`:`邮件已发送 ${sent} 人`);}
  catch(e:any){notify(e.message||'操作失败');}finally{B(false);}
 }
 async function testMail(){
  B(true);try{const r=await revisionFetch(appPath('/api/testResultMail'),{method:'POST',headers:headers(),body:JSON.stringify({revision:data.revision})}),x=await r.json();if(!r.ok)throw Error(x.error||'测试邮件发送失败');
   notify(x.status==='sent'?'测试邮件已发送到 '+x.to+'，请到飞书邮箱查收':'演示环境：不发送真实邮件（收件人 '+x.to+'）');}
  catch(e:any){notify(e.message||'测试邮件发送失败');}finally{B(false);}
 }
 function publish(only?:any){
  const chosen=only?[only]:(cycle?.rows||[]).filter((r:any)=>picked[r.id]&&r.ready),noEmail=chosen.filter((r:any)=>!r.email).length;
  if(!chosen.length)return;
  const mailLine=!sendMail?'本次不发送邮件。':mail.mode==='feishu'&&!mail.authorized?'你尚未授权飞书邮箱，结果会发布，但邮件不会发出（之后可授权后补发）。':`将以你的飞书邮箱发送结果邮件给 ${chosen.length-noEmail} 人${noEmail?`；${noEmail} 人没有邮箱，不发送`:''}。`;
  if(!window.confirm(`确认发布 ${cycle.month} 考核结果？\n\n发布 ${chosen.length} 人：${chosen.slice(0,10).map((r:any)=>r.name).join('、')}${chosen.length>10?' 等':''}\n${mailLine}\n\n发布后员工可在“我的绩效”查看结果并收到飞书通知；发布后不能撤回。`))return;
  call('publishResults',chosen.map((r:any)=>r.id));
 }
 const readyIds=(cycle.rows||[]).filter((r:any)=>r.ready).map((r:any)=>r.id),allPicked=readyIds.length>0&&readyIds.every((id:string)=>picked[id]);
 const resend=(cycle.rows||[]).filter((r:any)=>r.status!=='active'&&r.email&&r.mail?.status!=='sent');
 return <div className="publish-page">
  <TypeGradeSync list={data.publishing?.typeMismatches} data={data} headers={headers} onRefresh={onRefresh} notify={notify}/>
  <section className="panel">
   <div className="panel-heading"><h3>发布考核结果 <span>{cycle.month} 工作月份（右上角切换）</span></h3>
</div>
   {admin&&<div className="publish-scope"><button className={scope==='direct'?'is-active':''} onClick={()=>{Sc('direct');P({});}}>我的直属下属</button><button className={scope==='all'?'is-active':''} onClick={()=>{Sc('all');P({});}}>全部人员（管理员）</button></div>}
   {both&&<div className="publish-scope">{[['all','全部'],['direct','我的直属下属'],['hrbp','我负责的人员（HRBP）']].map(([k,l])=><button key={k} className={scope===k?'is-active':''} onClick={()=>{Sc(k);P({});}}>{l}</button>)}</div>}
   <p className="workbench-note">{admin?(scope==='direct'?'当前只显示你的直属下属。':'管理员可发布全部人员，用于上级无法发布等情况。'):anyHrbp&&anyDirect?'列出你的直属下属和你作为 HRBP 负责的人员。':anyHrbp?'列出你作为 HRBP 负责的人员。':'只列出你的直属下属。'}评分全部完成后才可发布；发布时系统按已确认的评分规则计算总分与等级并冻结。</p>
   <div className="publish-stats">
    <button className={filter==='all'?'is-active':''} onClick={()=>F('all')}><b>{sum.total}</b>全部</button>
    <button className={filter==='ready'?'is-active':''} onClick={()=>F('ready')}><b className="ok">{sum.ready}</b>评分已齐，可发布</button>
    <button className={filter==='blocked'?'is-active':''} onClick={()=>F('blocked')}><b className="warn">{sum.blocked}</b>评分未齐</button>
    <button className={filter==='published'?'is-active':''} onClick={()=>F('published')}><b>{sum.published}</b>已发布（邮件已发 {sum.mailed}）</button>
   </div>
   <MailAuthorization mail={mail} onTest={testMail} testing={busy}/>
   <div className="table-scroll"><table className="people-table publish-table"><thead><tr>
    <th><input type="checkbox" aria-label="全选可发布人员" disabled={!readyIds.length} checked={allPicked} onChange={e=>P(e.target.checked?Object.fromEntries(readyIds.map((id:string)=>[id,true])):{})}/></th>
    {['员工','部门','发布状态','总分','等级','工作任务','综合素质','跨部门','员工邮箱','结果邮件','操作'].map(x=><th key={x}>{x}</th>)}</tr></thead>
    <tbody>{!rows.length&&<tr><td colSpan={12}><small>{admin&&scope==='direct'?'你在本月没有直属下属的考核单；可切换到“全部人员”。':'没有符合条件的人员。'}</small></td></tr>}{rows.map((r:any)=><tr key={r.id} className={r.ready?'is-ready':''}>
     <td><input type="checkbox" aria-label={'选择 '+r.name} disabled={!r.ready||busy} checked={!!picked[r.id]} onChange={e=>P({...picked,[r.id]:e.target.checked})}/></td>
     <td><b>{r.name}</b></td><td><small>{departmentLabel(r)}</small></td>
     <td>{r.status!=='active'?<><span className="badge accepted"><i/>已发布</span><small>{time(r.publishedAt)}{r.publishedByName?' · '+r.publishedByName:''}{r.viewedAt?' · 员工已查看':''}</small></>
      :r.ready?<span className="badge submitted"><i/>可发布</span>
      :<><span className="badge returned"><i/>评分未齐</span><small className="publish-blockers">{r.blockers.join('；')}</small></>}</td>
     <td><b>{fmt(r.total)}</b>{r.status==='active'&&r.ready&&<small>预计</small>}</td><td>{r.grade||'—'}</td>
     <td>{fmt(r.scores?.work)}</td><td>{fmt(r.scores?.quality)}</td><td>{fmt(r.scores?.collaboration)}</td>
     <td>{r.email?<small>{r.email}</small>:<small className="warn-text">未登记</small>}</td>
     <td>{r.mail?<><span className={'badge '+(mailTone[r.mail.status]||'planned')}><i/>{MAIL_STATUS[r.mail.status]||r.mail.status}</span><small>{time(r.mail.at)}{r.mail.error?' · '+r.mail.error:''}</small></>:r.status!=='active'?<small>未发送</small>:<small>发布时发送</small>}</td>
     <td>{r.ready?<button className="primary" disabled={busy} onClick={()=>publish(r)}><Send size={13}/>发布</button>:r.status!=='active'&&r.email&&r.mail?.status!=='sent'?<button disabled={busy} onClick={()=>call('sendResultMail',[r.id])}><RefreshCw size={13}/>补发邮件</button>:null}</td>
    </tr>)}</tbody></table></div>
   <div className="publish-actions">
    <label className="publish-mail-toggle"><input type="checkbox" checked={sendMail} onChange={e=>M(e.target.checked)}/>同时发送结果邮件到员工飞书邮箱（含总分、等级、各项得分及评语）</label>
    <div>
     {resend.length>0&&<button disabled={busy} onClick={()=>call('sendResultMail',resend.map((r:any)=>r.id))}><RefreshCw size={14}/>补发结果邮件（{resend.length} 人）</button>}
     <button className="primary" disabled={busy||!chosen.length} onClick={()=>publish()}><Send size={14}/>{chosen.length?`发布已选 ${chosen.length} 人结果${sendMail?'并发送邮件':''}`:'请勾选可发布的人员'}</button>
    </div>
   </div>
   {last&&<div className="publish-result">
    {last.outcome.filter((o:any)=>!o.ok).map((o:any)=><p key={o.id} className="warn-text"><AlertCircle size={13}/>{o.name}：{o.error}</p>)}
    {last.mail.map((m:any)=><p key={m.id}>{m.status==='sent'?<CheckCircle2 size={13}/>:<Mail size={13}/>}{m.name}：{MAIL_STATUS[m.status]||m.status}{m.to?'（'+m.to+'）':''}{m.error?' · '+m.error:''}</p>)}
   </div>}
  </section>
 </div>;
}
