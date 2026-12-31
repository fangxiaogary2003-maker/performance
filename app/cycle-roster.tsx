'use client';
import React,{useEffect,useState} from 'react';
import {Search,UserMinus,UserPlus,UserCog} from 'lucide-react';
import {Hint} from './hint';
import {cycleLabel} from '../lib/assessment-period.mjs';
import {PLANS,PLAN_NOTE} from '../lib/assess-kind.mjs';
import {PERSON_TYPES,personType} from '../lib/employment-type.mjs';
import {DepartmentGroups,departmentLabel} from './department-groups';
import {ReviewerDialog,canEditReviewers} from './reviewer-dialog';
const STATE:any={included:['accepted','参加考核'],excluded:['returned','本期不考核'],absent:['planned','未纳入'],unplanned:['planned','仅季度考核，本月不考核']};
const KINDS:any={monthly:'月度考核',quarter:'季度考核',regular:'转正考核'};
const STATUS:any={active:'进行中',published:'已发布',archived:'已归档'};
const compare=(a:string,b:string)=>a.localeCompare(b,'zh-CN',{numeric:true});
const FEISHU='__feishu__',RULE='__rule__';
// Direct manager / HRBP editor; unpublished forms of the person move to the new owner on save.
function RelationEditor({r,data,busy,onAction,onClose}:any){
 const c=data.relationCandidates||{managers:[],hrbps:[]},label=(p:any)=>p.name+(p.dept?' · '+p.dept:'');
 const [manager,M]=useState(r.managerSource==='manual'?r.managerId||'':FEISHU),[reason,R]=useState('');
 const managers=c.managers.filter((p:any)=>p.id!==r.personId).sort((a:any,b:any)=>compare(a.name,b.name)),hrbpName=[...c.hrbps,...(data.people||[])].find((p:any)=>p.id===r.hrbpId)?.name;
 async function save(){const body:any={personId:r.personId,reason};if(manager===FEISHU)body.managerFollowFeishu=true;else body.managerId=manager;if(await onAction('setPersonRelations',body,false))onClose();}
 return <div className="relation-editor">
  <label>直属上级<select value={manager} onChange={e=>M(e.target.value)}><option value={FEISHU}>跟随飞书通讯录{r.managerSource!=='manual'&&r.managerName?`（当前：${r.managerName}）`:''}</option>{managers.map((p:any)=><option key={p.id} value={p.id}>{label(p)}</option>)}</select></label>
  <label>HRBP<input readOnly value={(hrbpName||'未设置')+'（在“架构管理”按部门设置）'}/></label>
  <label className="relation-reason">调整原因<input maxLength={500} placeholder="必填，例如：组织调整后改由新上级评分" value={reason} onChange={e=>R(e.target.value)}/></label>
  <p>手动指定的直属上级不会被飞书同步覆盖。本期未发布的考核单将改由新上级评分，原上级已给出的评分移入历史记录。HRBP 统一在“架构管理”按部门设置。</p>
  <div className="relation-actions"><button className="primary" disabled={busy||!reason.trim()||(manager!==FEISHU&&!manager)||false} onClick={save}>保存调整</button><button disabled={busy} onClick={onClose}>取消</button></div>
 </div>;
}
// Per-cycle roster maintained by admins and each person's HRBP. Removal keeps the record on the server.
export function CycleRosterPanel({data,cycleId,onAction,busy}:any){
 const [rating,RT]=useState(''),formOf=(r:any)=>data.assessments.find((x:any)=>x.id===r.assessmentId);
 const [picked,PK]=useState<string[]>([]),[bulkPlan,BP]=useState(''),[bulkType,BT]=useState(''),[kindOf,SK]=useState('');
 const [account,SA]=useState('active'),[dept,SD]=useState(''),[query,SQ]=useState(''),[state,SS]=useState(''),[editing,E]=useState<any>(null),[reason,R]=useState(''),[relating,RL]=useState<any>(null);
 const cycle=data.cycles.find((c:any)=>c.id===cycleId),name=(id:string)=>data.people.find((p:any)=>p.id===id)?.name||'—';
 const all=(data.roster||[]).filter((r:any)=>r.cycleId===cycleId),scoped=all.filter((r:any)=>account==='all'||(account==='active'?r.active!==false:r.active===false)),departments=[...new Set(scoped.map(departmentLabel))].sort(compare as any) as string[];
 const q=query.trim().toLocaleLowerCase(),rows=scoped.filter((r:any)=>(!dept||departmentLabel(r)===dept)&&(!state||r.state===state)&&(!kindOf||personType(r)===kindOf)&&(!q||r.name.toLocaleLowerCase().includes(q))).sort((a:any,b:any)=>compare(a.dept||'',b.dept||'')||compare(a.name,b.name));
 const count=(s:string)=>scoped.filter((r:any)=>r.active!==false&&r.state===s).length,disabledCount=all.filter((r:any)=>r.active===false).length;
 const clearEditors=()=>{E(null);R('');RL(null);};
 useEffect(()=>{E(null);R('');RL(null);PK([]);},[cycleId]);
 const canPick=rows.filter((r:any)=>(r.canSetPlan||r.canSetEmploymentType)&&r.active!==false).map((r:any)=>r.personId),chosen=picked.filter(id=>all.some((r:any)=>r.personId===id));
 // 员工类别决定定级标准；当前考核月份已发布的结果也会按新类别重新定级。
 async function setType(personIds:string[],type:string){
  const month=data.assessmentWorkMonth,ids=data.cycles.filter((c:any)=>!c.regular&&c.month===month).map((c:any)=>c.id),hit=(data.roster||[]).filter((r:any)=>ids.includes(r.cycleId)&&personIds.includes(r.personId)&&r.assessmentStatus==='published'&&personType(r)!==type);
  if(hit.length&&!window.confirm(`${hit.map((r:any)=>r.name).slice(0,10).join('、')}${hit.length>10?' 等 '+hit.length+' 人':''}的 ${month} 结果已发布。改为${(PERSON_TYPES as any)[type]}后，等级会按新标准重新判定，得分不变。确认更改？`))return false;
  return onAction('setPersonType',{personIds,type},false);
 }
 async function setPlan(personIds:string[],plan:string){return onAction('setAssessPlan',{personIds,plan},false);}
 // 本期类别：月度、季度、本次不考核，同一个月只能选一种。
 async function setKind(r:any,kind:string){
  if(kind==='none'){RL(null);E(r.personId);R('');return;}
  const reset=r.submitted&&kind!==r.kind;if(reset&&!window.confirm(`${r.name} 已提交自评。改为${KINDS[kind]}后会退回本人重新核对，已有评分移入历史记录。确认更改？`))return;
  await onAction('setCycleKind',{cycleId,personId:r.personId,kind,...(reset?{confirmReset:true}:{})},false);
 }
 async function save(r:any,include:boolean){const ok=await onAction('setRosterParticipation',{cycleId,personId:r.personId,include,reason:include?'':reason},false);if(ok){E(null);R('');}}
 if(!cycle)return null;
 return <section className="panel roster-panel"><div className="panel-heading"><h3>考核设置与本期名单 <span>{cycleLabel(cycle)}</span></h3></div>
  <div className="setting-bottom"><Hint>在这里设置每个人的员工类别、考核周期类别、本期考核、上级和跨部门评分人。{PLAN_NOTE}员工类别决定定级标准：正式员工、试用期员工、产线员工各用各的标准；试用期员工可以在“考核周期启动”发起转正考核。同一个月只做月度或季度其中一种，也可以选“本次不考核”。移出时保留已填写的内容和评分，重新纳入后原样恢复；已发布或归档的结果不能移出。{data.user.roles.includes('admin')?'':' 你可以维护自己负责的人员。'}</Hint></div>
  <div className="roster-tools"><span className="roster-count">{account!=='inactive'&&<><b>{count('included')}</b> 参加考核<b>{count('excluded')}</b> 本期不考核<b>{count('absent')}</b> 未纳入{count('unplanned')>0&&<><b>{count('unplanned')}</b> 仅季度考核</>}</>}{(disabledCount>0||account==='inactive')&&<small>{account==='active'?'已隐藏 '+disabledCount+' 个停用账号':'停用账号 '+disabledCount+' 人，保留历史记录'}</small>}</span>
   <select aria-label="筛选账号状态" value={account} onChange={e=>{SA(e.target.value);SD('');clearEditors();}}><option value="active">仅启用账号</option><option value="inactive">仅停用账号</option><option value="all">全部账号（含停用）</option></select>
   <select aria-label="筛选部门" value={dept} onChange={e=>SD(e.target.value)}><option value="">全部部门</option>{departments.map(d=><option key={d} value={d}>{d}</option>)}</select>
   <select aria-label="筛选名单状态" value={state} onChange={e=>{SS(e.target.value);clearEditors();}}><option value="">全部状态</option><option value="included">参加考核</option><option value="excluded">本期不考核</option><option value="absent">未纳入</option><option value="unplanned">仅季度考核，本月不考核</option></select>
   <select aria-label="筛选员工类别" value={kindOf} onChange={e=>{SK(e.target.value);clearEditors();}}><option value="">全部员工类别</option>{Object.entries(PERSON_TYPES).map(([k,l]:any)=><option key={k} value={k}>{l}</option>)}</select>
   <label className="roster-search"><Search size={14}/><input aria-label="搜索姓名" placeholder="搜索姓名" value={query} onChange={e=>SQ(e.target.value)}/></label></div>
  {canPick.length>0&&<div className="roster-bulk"><label className="check-label"><input type="checkbox" checked={canPick.every((id:string)=>picked.includes(id))} onChange={e=>PK(e.target.checked?canPick:[])}/>全选当前筛选</label><span>已选 {chosen.length} 人</span><select aria-label="批量设置考核周期类别" value={bulkPlan} onChange={e=>BP(e.target.value)}><option value="">选择周期类别</option>{Object.entries(PLANS).map(([k,l]:any)=><option key={k} value={k}>{l}</option>)}</select><button className={chosen.length&&bulkPlan?'primary':''} disabled={busy||!chosen.length||!bulkPlan} onClick={async()=>{if(await setPlan(chosen,bulkPlan)){PK([]);BP('');}}}>设置周期类别</button><select aria-label="批量设置员工类别" value={bulkType} onChange={e=>BT(e.target.value)}><option value="">选择员工类别</option>{Object.entries(PERSON_TYPES).map(([k,l]:any)=><option key={k} value={k}>{l}</option>)}</select><button className={chosen.length&&bulkType?'primary':''} disabled={busy||!chosen.length||!bulkType} onClick={async()=>{if(await setType(chosen,bulkType)){PK([]);BT('');}}}>设置员工类别</button></div>}
  <DepartmentGroups rows={rows} head={['姓名','员工类别','直属上级 / HRBP','周期类别','本期考核','跨部门评分人','操作']} colSpan={7} expandAll={!!(q||state||dept||kindOf)} empty={all.length?'没有符合筛选条件的人员。':'本期没有你可以维护的人员。'}
   summary={(list:any[])=>[...['included','excluded','absent','unplanned'].map(k=>[STATE[k][1],list.filter((r:any)=>r.active!==false&&r.state===k).length]),['停用账号',list.filter((r:any)=>r.active===false).length]].filter(([,n])=>n).map(([label,n])=>label+' '+n).join(' · ')}
   renderRow={(r:any)=>{const [tone,label]=STATE[r.state];return <><tr>
   <td>{(r.canSetPlan||r.canSetEmploymentType)&&r.active!==false&&<input type="checkbox" className="roster-pick" aria-label={'选择 '+r.name} checked={picked.includes(r.personId)} onChange={e=>PK(e.target.checked?[...picked,r.personId]:picked.filter(x=>x!==r.personId))}/>}<b>{r.name}</b>{r.active===false&&<small>历史记录</small>}</td>
   <td>{r.canSetEmploymentType&&r.active!==false?<select aria-label={r.name+'的员工类别'} disabled={busy} value={personType(r)} onChange={e=>setType([r.personId],e.target.value)}>{Object.entries(PERSON_TYPES).map(([k,l]:any)=><option key={k} value={k}>{l}</option>)}</select>:(PERSON_TYPES as any)[personType(r)]}</td><td>{r.managerName||name(r.managerId)}{r.managerSource==='manual'&&<em className="relation-tag">手动</em>}<small>HRBP {r.hrbpName||name(r.hrbpId)}{r.hrbpSource==='manual'&&r.hrbpId?' · 手动':''}{r.hrbpSelf&&'（本人，不需HRBP评分）'}</small>{r.active!==false&&r.canEditRelations&&relating!==r.personId&&<button className="link-button" disabled={busy} onClick={()=>RL(r.personId)}><UserCog size={12}/>调整</button>}</td>
   <td>{r.canSetPlan&&r.active!==false?<select aria-label={r.name+'的考核周期类别'} disabled={busy} value={r.plan} onChange={e=>setPlan([r.personId],e.target.value)}>{Object.entries(PLANS).map(([k,l]:any)=><option key={k} value={k}>{l}</option>)}</select>:(PLANS as any)[r.plan]}</td>
   <td>{r.active!==false&&r.canSetKind&&r.state!=='excluded'?<select aria-label={r.name+'的本期考核'} disabled={busy||(r.state==='absent'&&!!r.issue)} value={r.state==='included'?r.kind:''} onChange={e=>setKind(r,e.target.value)}>{r.state!=='included'&&<option value="">{r.state==='unplanned'?'本月不考核':'未纳入'}</option>}<option value="monthly">月度考核</option>{r.quarterMonth&&<option value="quarter">季度考核</option>}<option value="none">本次不考核</option></select>:<span className={'badge '+(r.active===false?'planned':tone)}><i/>{r.active===false?'账号已停用':r.state==='included'&&r.kind!=='monthly'?KINDS[r.kind]:label}</span>}{r.state==='excluded'&&<small>{r.reason}<br/>{r.actorName} · {r.at?.slice(0,10)}{r.keptRecord?' · 已保留原记录':''}</small>}{r.state==='absent'&&r.issue&&<small>{r.issue}</small>}{r.active===false&&<small>原名单：{label}</small>}{r.state==='included'&&r.assessmentStatus!=='active'&&<small>{STATUS[r.assessmentStatus]}</small>}</td>
   <td>{r.state!=='included'?'—':r.noCross?<span className="subtle">不配置</span>:<>{r.reviewerNames?.length?r.reviewerNames.join('、'):<span className="warn-text">待指定</span>}{canEditReviewers(data.user,formOf(r))&&<button className="link-button" disabled={busy} aria-label={(r.reviewerNames?.length?'修改':'指定')+r.name+'的跨部门评分人'} onClick={()=>RT(r.assessmentId)}>{r.reviewerNames?.length?'修改':'指定'}</button>}</>}</td>
   <td>{!r.canManage?<small>无维护权限</small>:editing===r.personId?<div className="roster-reason"><input autoFocus maxLength={500} placeholder="本期不考核的原因" value={reason} onChange={e=>R(e.target.value)}/><button className="primary" disabled={busy||!reason.trim()} onClick={()=>save(r,false)}>确认移出</button><button disabled={busy} onClick={()=>{E(null);R('');}}>取消</button></div>:r.state==='included'?<button disabled={busy||r.assessmentStatus!=='active'} onClick={()=>{E(r.personId);R('');}}><UserMinus size={13}/>本期不考核</button>:<button disabled={busy||r.active===false||(r.state==='absent'&&!!r.issue)} title={r.active===false?'请先在人员管理中恢复账号，再纳入本期考核':r.state==='absent'&&r.issue?r.issue:''} onClick={()=>save(r,true)}><UserPlus size={13}/>纳入本期</button>}</td>
  </tr>{relating===r.personId&&<tr className="relation-row"><td colSpan={7}><RelationEditor r={r} data={data} busy={busy} onAction={onAction} onClose={()=>RL(null)}/></td></tr>}</>;}}/>
  {rating&&canEditReviewers(data.user,formOf({assessmentId:rating}))&&<ReviewerDialog key={rating} data={data} subjects={[formOf({assessmentId:rating})]} onAction={onAction} busy={busy} onClose={()=>RT('')}/>}
 </section>;
}
