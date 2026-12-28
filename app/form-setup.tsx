'use client';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {PenLine,X,Save,Copy,CheckCheck,FileSpreadsheet,Table2,Hash,Check} from 'lucide-react';
import {DepartmentGroups} from './department-groups';
import {Hint} from './hint';
import {AdjustRulesPanel,RuleRows} from './adjust-rules';
import {extraRules,normalizeExtraRules,ruleEffect,rulesFor} from '../lib/score-adjust.mjs';
import {WorkSheetSection,useDirty} from './work-sheet';
import {SheetSources} from './sheet-sources';
import {TaskTableImportButton,TaskTableLinks} from './task-table-import';
import {cycleLabel} from '../lib/assessment-period.mjs';
import {KIND_LABELS,KIND_FROM} from '../lib/assess-kind.mjs';
import {QUARTER_ITEMS,QUARTER_BANDS} from '../lib/quarter-review.mjs';
import {QuarterProfit} from './quarter-review';
import {wayOf} from '../lib/form-setup-state.mjs';
import {PROFIT_RULE,TALENT_ITEMS,qualityItems,crossItems,weightText} from '../lib/quarter-items.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {noCross as withoutCross,formWeights,moduleEnabled} from '../lib/module-policy.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {isHrbpOf} from '../lib/hrbp-of.mjs';
import {effectiveOkr} from '../lib/external-okr.mjs';
import {WORK_SHEET_FROM,ENTERED_BY,SHEET_TYPES,rowsType} from '../lib/work-sheet.mjs';
type Any=any;
const pc=(n:number)=>Math.round(n*100)/100+'%';
const WHO:Any={okr:'上级按任务逐项评分，或HRBP直接填分',quality:'直属上级和HRBP',collaboration:'两位指定评分人'};
// 三大项在总分里的实际占比；不配置跨部门时并入工作任务。
function itemsOf(kind:string,weights:Any,off:boolean){
 if(kind==='quarter')return QUARTER_ITEMS.map((x:Any)=>({...x,weight:x.weight+'%'}));
 const w=weights&&(formWeights({noCross:off},weights) as Any);
 return [['okr','工作任务',w&&pc(w.work*w.okr/100)],['quality','价值观（综合素质）',w&&pc(w.quality)],['collaboration','跨部门',off?'不配置':w&&pc(w.work*w.collaboration/100)]].map(([key,name,weight])=>({key,name,weight:weight||'待绑定方案',by:key==='collaboration'&&off?'—':WHO[key as string]}));
}
const sourceLabel=(r:Any)=>!r.task?'—':r.task.source==='考核表'?`${r.task.type==='kpi'?'KPI指标':'OKR任务'} ${r.task.count} 项`:r.task.source==='HRBP录入'?'直接填分':r.task.source;
const crossRated=(a:Any)=>Object.keys(a?.monthlyCollaboration?.evaluations||{}).length>0;
export function FormSetup({data,cycleId,onAction,busy}:Any){
 const [show,F]=useState('all'),[opened,O]=useState<Any>(null),cycle=data.cycles.find((c:Any)=>c.id===cycleId),all=useMemo(()=>(data.roster||[]).filter((r:Any)=>r.cycleId===cycleId&&r.state==='included'&&r.canManage),[data,cycleId]);if(!cycle)return null;
 const active=(r:Any)=>r.assessmentStatus==='active',unset=(r:Any)=>r.task?.source==='未设置'&&active(r),todo=all.filter(unset).length,wait=all.filter((r:Any)=>active(r)&&r.setup&&r.setup.state!=='confirmed').length,need=all.filter((r:Any)=>active(r)&&r.setup).length,rows=show==='unset'?all.filter(unset):show==='wait'?all.filter((r:Any)=>active(r)&&r.setup&&r.setup.state!=='confirmed'):all,w=data.rules.find((r:Any)=>r.id===cycle.ruleId)?.weights;
 const kinds=['monthly','quarter','regular'].filter(k=>all.some((r:Any)=>r.kind===k)),HOW:Any={okr:'在上方逐人设置',quality:'统一模板',collaboration:'统一模板',profit:PROFIT_RULE,talent:'统一模板，见下方'};
 const crossOn=cycle.month>=KIND_FROM,canCross=(r:Any)=>crossOn&&active(r)&&r.kind!=='quarter'&&!!r.task;
 const forms=useMemo(()=>new Map<string,Any>(data.assessments.map((x:Any)=>[x.id,x])),[data]),current=opened&&all.find((r:Any)=>r.assessmentId===opened.id),a=current&&forms.get(opened.id);
 const ready=(l:Any[])=>l.filter((r:Any)=>active(r)&&r.setup&&!r.setup.problem&&r.setup.state!=='confirmed'),names=(l:Any[])=>l.slice(0,15).map((r:Any)=>r.name).join('、')+(l.length>15?'等':'');
 const send=(l:Any[])=>onAction('confirmForms',{items:l.map((r:Any)=>({id:r.assessmentId,key:r.setup.key}))},false);
 // 按部门提交：只提交已设置好、还没确认的人员。
 function sendDept(name:string,l:Any[]){const ok=ready(l),left=l.filter(unset);if(window.confirm(`提交“${name}”的考评表维护确认？\n本次确认 ${ok.length} 人：${names(ok)}${left.length?`\n还没有设置工作任务的 ${left.length} 人不会提交：${names(left)}`:''}\n确认后仍可修改，修改后需要重新确认。`))send(ok);}
 return <><section className="panel"><div className="panel-heading"><h3>考评表设置 <span>{all.length} 人 · {todo?todo+' 人未设置工作任务':'工作任务已全部设置'}{crossOn&&need>0&&` · 已确认 ${need-wait} / ${need} 人`}</span></h3></div>
   <div className="setting-bottom"><Hint>跨部门评分、指标类型、工作任务录入方式可以直接在名单里选择，选好录入方式后会打开该员工的考评表继续填写。维护好后点“提交确认”，也可以按部门一起提交；确认后又有修改的，需要重新确认。提交确认不影响员工自评和评分。员工或直属上级录入的任务会自动出现在这里；你保存后也会同步到考评任务和员工的“我的绩效”。考核表按单个员工导入，也可以引用同岗位或上周期的考核表。{!crossOn&&'本月只能直接填写任务分；2026年12月起可以设置考核表和跨部门。'}</Hint></div>
   <TaskTableLinks data={data} cycleId={cycleId} onAction={onAction} busy={busy}/>
   {all.length>0&&<div className="form-batch"><div className="publish-scope" role="group" aria-label="筛选">{[['all','全部 '+all.length],['unset','未设置 '+todo],...(crossOn?[['wait','待确认 '+wait]]:[])].map(([k,l])=><button type="button" key={k} className={show===k?'is-active':''} aria-pressed={show===k} onClick={()=>F(k)}>{l}</button>)}</div></div>}
   <DepartmentGroups rows={rows} head={['姓名','跨部门评分',...(crossOn?['指标类型']:[]),crossOn?'工作任务录入方式':'工作任务来源','工作任务得分',...(crossOn?['维护确认']:[]),'操作']} colSpan={crossOn?7:5} expandAll={show!=='all'||all.length<=8} empty={show==='unset'?'工作任务已全部设置。':show==='wait'?'已全部确认。':'本期还没有你负责的考核人员，请先发起考核周期。'} summary={(l:Any[])=>{const n=l.filter(unset).length,m=ready(l).length;return [n?'未设置 '+n+' 人':'已设置',crossOn&&(m?'待确认 '+m+' 人':!n&&'已确认')].filter(Boolean).join(' · ');}} action={crossOn?(l:Any[],name:string)=>{const n=ready(l).length;return n>0&&<button type="button" disabled={busy} aria-label={'提交'+name+'的维护确认'} onClick={()=>sendDept(name,l)}><CheckCheck size={14}/>按部门提交确认（{n} 人）</button>;}:undefined} renderRow={(r:Any)=><FormRow data={data} r={r} a={forms.get(r.assessmentId)} crossOn={crossOn} canCross={canCross(r)} unset={unset(r)} active={active(r)} onAction={onAction} busy={busy} onOpen={(x:Any)=>O({id:r.assessmentId,...x})} onConfirm={()=>send([r])}/>}/></section>
  <section className="panel"><div className="panel-heading"><h3>统一评分模板 <span>{cycleLabel(cycle)}</span></h3></div>{(kinds.length?kinds:['monthly']).map(k=><details className="form-template" key={k}><summary>{(KIND_LABELS as Any)[k]} · 考核项目与权重</summary><div className="table-scroll"><table className="people-table"><thead><tr><th>考核项目</th><th>权重</th><th>谁来评</th><th>评分标准</th></tr></thead><tbody>{itemsOf(k,w,false).map((x:Any)=><tr key={x.key}><td><b>{x.name}</b></td><td>{x.weight}</td><td>{x.by}</td><td>{HOW[x.key]}</td></tr>)}{crossOn&&<tr><td><b>加分项、减分项</b></td><td>总分基础上加减</td><td>上级可建议，HRBP审核</td><td>见下方加减分规则</td></tr>}</tbody></table></div>{k!=='quarter'&&crossOn&&w&&<p className="subtle">不配置跨部门的岗位：工作任务 {itemsOf(k,w,true)[0].weight}，价值观 {itemsOf(k,w,true)[1].weight}。</p>}{k==='quarter'&&<p className="subtle">总分 = 各项得分（10分制）× 权重之和 × 10，再加减HRBP填写的加减分。{QUARTER_BANDS}。</p>}</details>)}
   {crossOn&&<AdjustRulesPanel data={data} onAction={onAction} busy={busy}/>}
   {crossOn&&<QuarterProfit data={data} onAction={onAction} busy={busy}/>}
   {([...(!kinds.length||kinds.some(k=>k!=='quarter')?[['价值观（综合素质）六项',FORM_TEMPLATE.quality],['跨部门五项',FORM_TEMPLATE.collaboration]]:[]),...(kinds.includes('quarter')?[['季度考核 · 价值观六项',qualityItems({kind:'quarter'})],['季度考核 · 跨部门五项',crossItems({kind:'quarter'})],['季度考核 · 人才建设三项',TALENT_ITEMS]]:[])] as Any).map(([title,list]:Any)=><details className="form-template" key={title}><summary>{title}评分标准</summary><div className="table-scroll"><table className="people-table"><tbody>{list.map((x:Any)=><tr key={x.key}><td><b>{x.name}</b><small>{weightText(x)}</small></td><td>{x.standard}</td></tr>)}</tbody></table></div></details>)}</section>
  {a&&<SetupDialog key={a.id} intent={opened} data={data} a={a} row={current} cycle={cycle} weights={w} canCross={canCross(current)} onAction={onAction} busy={busy} onClose={()=>O(null)}/>}</>;
}
const WAYS:Any=[['excel','Excel 导入',FileSpreadsheet,'上传填好的任务考核表'],['online','在线录入',PenLine,'在这里逐项填写任务或指标'],['copy','引用考核表',Copy,'同岗位或上周期的考核表'],['bitable','飞书多维表联动',Table2,'读取表格，更新后自动同步'],['direct','直接填写任务分',Hash,'不列任务，考评时再填分数']];
const wayLabel=(k:string)=>WAYS.find((w:Any)=>w[0]===k)?.[1]||'未选择';
// 名单里的一行：跨部门、指标类型、录入方式直接选择。已有内容的改动要核对，转到考评表里保存。
function FormRow({data,r,a,crossOn,canCross,unset,active,onAction,busy,onOpen,onConfirm}:Any){
 const x=r.setup,mine=!!a&&isHrbpOf(data.user,a)&&a.employeeId!==data.user.id,edit=crossOn&&!!x&&mine&&active&&!a.externalOkr&&moduleEnabled(a,'okr'),sheet=!!a?.workSheet,fixed=sheet||!!a?.hrbpOkrEvaluation;
 function cross(on:boolean){if(!on&&crossRated(a)&&!window.confirm(r.name+'已有跨部门评分。改为不配置后，这些评分不再计入总分，但会保留；重新配置后恢复。确认修改？'))return;onAction('setCrossReview',{ids:[a.id],enabled:on},false);}
 const type=(t:string)=>sheet?onOpen({type:t}):onAction('setFormPlan',{id:a.id,type:t},false);
 async function way(k:string){
  if(k==='direct'&&!fixed){onAction('setDirectScore',{ids:[a.id]},false);return;}
  if(!fixed&&!await onAction('setFormPlan',{id:a.id,way:k},false))return;
  onOpen({way:k});
 }
 const typeText=!x||!a||a.externalOkr||!r.task?'—':x.way==='direct'||(!sheet&&a.hrbpOkrEvaluation)?'不用选择':!sheet&&x.way==='bitable'?'按表头识别':!sheet&&x.way==='copy'?'与引用的一致':!edit?(SHEET_TYPES as Any)[x.type]||'未选择':'';
 const source=!r.task?null:<><span className={'badge '+(unset?'returned':'accepted')}><i/>{sourceLabel(r)}</span>{r.task.linkId?<small>多维表格联动</small>:r.task.enteredBy&&<small>{(ENTERED_BY as Any)[r.task.enteredBy]}{r.task.enteredBy!=='employee'&&r.task.enteredByName?' · '+r.task.enteredByName:''}</small>}</>;
 const done=x?.state==='confirmed';
 return <tr className="form-row"><td><b>{r.name}</b><small>{(KIND_LABELS as Any)[r.kind]}</small></td>
  <td>{canCross?<select aria-label={r.name+'的跨部门评分'} value={r.noCross?'off':'on'} disabled={busy} onChange={e=>cross(e.target.value==='on')}><option value="on">配置</option><option value="off">不配置</option></select>:r.noCross?'不配置':r.kind==='quarter'?'必评':'配置'}</td>
  {crossOn&&<td>{typeText?<span className="subtle">{typeText}</span>:<select aria-label={r.name+'的指标类型'} value={x.type} disabled={busy} onChange={e=>type(e.target.value)}>{!x.type&&<option value="" disabled>请选择</option>}{Object.entries(SHEET_TYPES).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>}</td>}
  <td>{!r.task?'—':edit?<div className="form-way"><select aria-label={r.name+'的工作任务录入方式'} value={x.way} disabled={busy} onChange={e=>way(e.target.value)}>{!x.way&&<option value="" disabled>请选择</option>}{WAYS.map(([k,l]:Any)=><option key={k} value={k}>{l}</option>)}</select><div>{source}</div></div>:<>{source}</>}</td>
  <td>{r.task?.score!=null?r.task.score+' 分':r.task?.source==='考核表'?(r.task.filled?'待上级评分':'待员工填写'):r.task?.source==='HRBP录入'?'考评时填写':'—'}</td>
  {crossOn&&<td>{!x||!active?'—':<><span className={'badge '+(done?'accepted':x.state==='changed'?'returned':x.problem?'planned':'submitted')}><i/>{done?'已确认':x.state==='changed'?'有修改，待重新确认':x.problem?'待设置':'待确认'}</span>{done&&<small>{x.byName} · {new Date(x.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}</small>}</>}</td>}
  <td>{r.task&&<div className="button-row"><button onClick={()=>onOpen({})}><PenLine size={13}/>{!active?'查看':'设置'}</button>{crossOn&&x&&active&&!done&&<button className={x.problem?'':'primary'} disabled={busy||!!x.problem} title={x.problem||'核对无误后提交'} onClick={onConfirm}><Check size={13}/>提交确认</button>}</div>}</td></tr>;
}
// 单个员工的考评表设置：跨部门配置、指标类型在表头下选择，所有修改由“保存设置”一次保存。
function SetupDialog({intent={},data,a,row,cycle,weights,canCross,onAction,busy,onClose}:Any){
 const kind=row.kind,mine=isHrbpOf(data.user,a)&&a.employeeId!==data.user.id,live=a.status==='active',sheets=cycle.month>=WORK_SHEET_FROM,okrOn=moduleEnabled(a,'okr');
 const now=wayOf(a);
 const [way,W]=useState(intent.way||now||(sheets?'':'direct')),[crossPick,C]=useState<boolean|null>(null),[sheet,S]=useState<Any>({dirty:false,type:a.workSheet?rowsType(a.workSheet.rows):a.formPlan?.type||'okr'}),[error,E]=useState(''),[saved,V]=useState(false),api=useRef<Any>(null),[extraPick,G]=useState<Any[]|null>(null);
 const edit=mine&&live&&okrOn&&!a.externalOkr,score=effectiveOkr(a).score,savedOff=withoutCross(a),off=crossPick===null?savedOff:!crossPick;
 const directChosen=!a.workSheet&&(a.directScore||a.hrbpOkrEvaluation)&&!a.hrbpOkrEvaluation?.linkId;
 const adjustOn=!!a.scoreAdjustAccess,canAdjust=!!a.scoreAdjustAccess?.canEdit,extra=extraPick||extraRules(a),extraChanged=!!extraPick&&JSON.stringify(extraPick)!==JSON.stringify(extraRules(a)),shared=rulesFor(data.adjustRules?.rules||[],{kind:a.kind});
 const crossChanged=canCross&&off!==savedOff,directChanged=edit&&way==='direct'&&!directChosen,changes=[crossChanged&&'跨部门评分',directChanged&&'直接填写任务分',sheet.dirty&&'工作任务考核表',extraChanged&&'加减分项'].filter(Boolean),dirty=crossChanged||sheet.dirty||extraChanged||(directChanged&&sheets);
 useDirty(dirty);
 const close=()=>{if(!dirty||window.confirm('有未保存的修改，确认放弃？'))onClose();};
 const hasSheet=(k:string)=>k==='excel'||k==='online'||k==='copy'||(k==='bitable'&&!!a.workSheet);
 function pick(k:string){if(k===way)return;if(!hasSheet(k)&&sheet.dirty){if(!window.confirm('考核表有未保存的内容，确认放弃？'))return;S({...sheet,dirty:false,type:rowsType(a.workSheet?.rows)});}E('');W(k);}
 function pickType(t:string){if(t===sheet.type)return;E('');if(edit&&hasSheet(way)&&api.current&&!api.current.switchType(t))return;S((x:Any)=>({...x,type:t}));if(a.workSheet&&!hasSheet(way))W('online');}
 // 从名单里更换已有考核表的指标类型：打开后直接转换，核对后保存。
 useEffect(()=>{if(intent.type&&edit&&a.workSheet)pickType(intent.type);},[]);
 async function save(){
  const body:Any={id:a.id};E('');
  if(crossChanged){if(off&&crossRated(a)&&!window.confirm(a.employeeName+'已有跨部门评分。改为不配置后，这些评分不再计入总分，但会保留；重新配置后恢复。确认保存？'))return;body.cross=!off;}
  if(directChanged){if(a.workSheet&&!window.confirm(`${a.employeeName}已有工作任务考核表（${a.workSheet.rows.length} 项）。改为直接填分后，考核表和已有评分移入历史记录，不再计分。确认保存？`))return;body.direct={source:hrbpOkrSource({pilotWorkspace:data.pilot},a)};}
  else if(sheet.dirty){const r=api.current.collect();if(r.error){E(r.error);return;}if(a.hrbpOkrEvaluation&&!window.confirm('这位员工已直接录入 '+a.hrbpOkrEvaluation.score+' 分。保存考核表后改按考核表计分，原分数保留在历史记录中。确认保存？'))return;body.sheet={...r,way};}
  if(extraChanged)try{body.extra={expected:a.extraAdjustRules?.at??null,rules:normalizeExtraRules(extra,data.adjustRules?.rules)};}catch(e:Any){E(e.message);return;}
  if(await onAction('saveFormSetup',body,false)){C(null);G(null);if(body.sheet)api.current?.saved();V(true);}
 }
 const crossText=kind==='quarter'?'必评，季度考核固定项目':off?'不配置':'配置',toCopy=edit&&way==='copy'&&!a.workSheet&&!sheet.dirty,canType=edit&&sheets&&way!=='direct'&&!toCopy&&(way!=='bitable'||a.workSheet),typeText=a.externalOkr?'由部门多维表格同步':!okrOn?'本期已关闭':way==='direct'||(!edit&&directChosen)?'直接填写任务分，不用选择':toCopy?'与引用的考核表一致':edit&&way==='bitable'?'按多维表格的表头自动识别':a.workSheet?(SHEET_TYPES as Any)[sheet.type]:'未设置';
 return <div className="overlay modal-overlay" onClick={e=>{if(e.target===e.currentTarget)close();}}><section className="modal form-setup" role="dialog" aria-modal="true" aria-label={a.employeeName+'的考评表设置'}><div className="form-head"><div className="drawer-top"><h3>{a.employeeName} · {cycle.regular?'转正考核':Number(cycle.month.slice(0,4))+'年'+Number(cycle.month.slice(5))+'月'}考评表 <span>{(KIND_LABELS as Any)[kind]}</span></h3><button className="icon-button" aria-label="关闭" onClick={close}><X/></button></div>
  {sheets&&<div className="form-options">
   <div className="form-option"><b>跨部门评分</b>{canCross?<div className="publish-scope" role="group" aria-label="跨部门评分"><button type="button" className={off?'':'is-active'} aria-pressed={!off} disabled={busy} onClick={()=>C(true)}>配置跨部门</button><button type="button" className={off?'is-active':''} aria-pressed={off} disabled={busy} onClick={()=>C(false)}>不配置跨部门</button></div>:<span>{crossText}</span>}</div>
   <div className="form-option"><b>指标类型</b>{canType?<><div className="publish-scope" role="group" aria-label="指标类型">{Object.entries(SHEET_TYPES).map(([t,l])=><button type="button" key={t} className={sheet.type===t?'is-active':''} aria-pressed={sheet.type===t} disabled={busy} onClick={()=>pickType(t)}>{l}</button>)}</div><small>{sheet.type==='kpi'?'每项指标一个评分':'每项任务评时效和质量'}</small></>:<span>{typeText}</span>}</div>
  </div>}</div>
  <div className="modal-content">
   <section className="sheet-section"><div className="sheet-section-title"><div><h4>1 考核项目与权重</h4><p>{kind==='quarter'?'季度考核五项固定，跨部门为必评项目。':off?'该岗位不配置跨部门评分，权重已并入工作任务。':'该岗位没有跨部门协作时，可在上方选择“不配置跨部门”，权重自动并入工作任务。'}</p></div></div>
    <div className="form-weights">{itemsOf(kind,weights,off).map((x:Any)=><div key={x.key} className={x.weight==='不配置'?'is-off':''}><small>{x.name}</small><b>{x.weight}</b><span>{x.by}</span></div>)}</div>
    {canCross&&kind==='monthly'&&<p className="subtle">跨部门的选择会沿用到该员工之后的月度考核。{!off&&row.reviewerNames?.length<2&&'跨部门评分人在“考核人员维护 → 跨部门评分人指定”中设置。'}</p>}</section>
   <section className="sheet-section"><div className="sheet-section-title"><div><h4>2 工作任务考评项</h4><p>{a.externalOkr?'该员工的得分由部门固定关联的多维表格同步，由管理员确认，不在这里设置。':!okrOn?'本期工作任务考评已关闭。':!live?'结果已发布，只能查看。':!mine?'由该员工的HRBP设置，你可以查看。':sheets?'选择一种方式。前四种用同一张考核表；员工填写完成情况和自评，上级评分后自动算出得分；员工或直属上级也可以自己录入任务。':'2026年12月之前的考核只能直接填写任务分。'}</p></div><span>{score===null?'未评':score+' / 100'}</span></div>
    {edit&&sheets&&<div className="form-ways" role="radiogroup" aria-label="工作任务考评方式">{WAYS.map(([k,l,Icon,d]:Any)=><button type="button" role="radio" aria-checked={way===k} key={k} className={way===k?'is-active':''} onClick={()=>pick(k)}><Icon size={17}/><span><b>{l}{now===k&&(a.workSheet||directChosen||a.hrbpOkrEvaluation)&&<i><Check size={12}/>使用中</i>}</b><small>{d}</small></span></button>)}</div>}
    {edit&&way==='direct'&&<DirectChoice data={data} a={a} chosen={directChosen} onAction={onAction} busy={busy}/>}
    {edit&&way==='bitable'&&<div className="form-bitable"><p>粘贴多维表格链接，系统只读取{a.employeeName}本期的数据，表里的其他人不会带入，导入后立即生效。保持联动后，表格更新会在约15分钟内自动同步；在系统里改过的、上级已评分的不再覆盖。</p><div className="button-row"><TaskTableImportButton data={data} a={a} onAction={onAction} busy={busy}/></div><TaskTableLinks data={data} cycleId={cycle.id} a={a} onAction={onAction} busy={busy}/></div>}
    {edit&&way==='copy'&&<SheetSources data={data} a={a} busy={busy} onPick={(rows:Any,message:string)=>{E('');api.current?.load(rows,message);}}/>}
    {(edit?hasSheet(way):a.workSheet)&&<WorkSheetSection way={way==='bitable'?'online':way} data={data} a={a} kind={edit?'hrbp':'readonly'} setup={edit?{api,type:sheet.type,onChange:S}:undefined} onAction={onAction} busy={busy}/>}
   </section>
   {adjustOn&&(canAdjust||extra.length>0)&&<section className="sheet-section"><div className="sheet-section-title"><div><h4>3 加减分项</h4><p>{canAdjust?'统一规则已自动包含。需要给这位员工额外添加加分项或减分项时，在这里添加，只用于这张考评表；是否加减、加减多少，在考评时填写。':'这张考评表额外添加的加减分项，由HRBP设置。'}</p></div><span>额外 {extra.length} 条</span></div>
    <details className="form-shared"><summary>已包含的统一规则 · {shared.length} 条</summary><ul>{shared.map((r:Any)=><li key={r.id}><b>{r.name}</b><span>{ruleEffect(r)}</span></li>)}</ul></details>
    {canAdjust?<RuleRows rows={extra} busy={busy} noun="加减分项" onChange={(x:Any)=>{G(x);E('');}}/>:<ul className="form-extra">{extra.map((r:Any)=><li key={r.id}><b>{r.name}</b>（{ruleEffect(r)}）：{r.text}</li>)}</ul>}</section>}</div>
  <div className="modal-footer">{edit||canCross||canAdjust?<><small className={error?'is-error':changes.length?'is-changed':''} role={error?'alert':'status'}>{error||(changes.length?'未保存：'+changes.join('、'):saved?'已保存，已同步到考评任务和员工的“我的绩效”。':'修改后点“保存设置”，自动同步到考评任务和员工的“我的绩效”。')}</small><button onClick={close}>关闭</button><button className="primary" disabled={busy||!changes.length} onClick={save}><Save size={16}/>保存设置</button></>:<button onClick={close}>关闭</button>}</div></section></div>;
}
// 直接填分：这里只定方式，分数在“考评任务 → 归属人员绩效考评”中填写。
function DirectChoice({data,a,chosen,onAction,busy}:Any){
 const score=a.workSheet?null:a.hrbpOkrEvaluation?.score??null;
 return <div className="form-direct">{chosen?<><p><Check size={15}/><span><b>已选择直接填分{score===null?'':'，已填 '+score+' 分'}</b>{score===null?'现在不用填分数。考评时在“考评任务 → 归属人员绩效考评”中填写。':'如需修改，请在“考评任务 → 归属人员绩效考评”中修改。'}</span></p>{a.directScore&&score===null&&<button type="button" disabled={busy} onClick={()=>onAction('setDirectScore',{id:a.id,source:hrbpOkrSource({pilotWorkspace:data.pilot},a),off:true},false)}>取消直接填分</button>}</>
  :<p><span>不列具体任务，由HRBP给出0—100分。点下方“保存设置”后生效，员工和上级不再录入任务；分数在考评时填写。</span></p>}</div>;
}
