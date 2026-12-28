'use client';
import React,{useMemo,useRef,useState} from 'react';
import {PenLine,X,Save,Copy,FileSpreadsheet,Table2,Hash,Check} from 'lucide-react';
import {DepartmentGroups} from './department-groups';
import {Hint} from './hint';
import {AdjustRulesPanel,RuleRows} from './adjust-rules';
import {extraRules,normalizeExtraRules,ruleEffect,rulesFor} from '../lib/score-adjust.mjs';
import {WorkSheetSection,useDirty} from './work-sheet';
import {SheetSources} from './sheet-sources';
import {TaskTableImportButton,TaskTableLinks} from './task-table-import';
import {cycleLabel} from '../lib/assessment-period.mjs';
import {KIND_LABELS,KIND_FROM} from '../lib/assess-kind.mjs';
import {QUARTER_ITEMS} from '../lib/quarter-review.mjs';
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
 const [only,F]=useState(false),[openId,O]=useState<string|null>(null),[picked,P]=useState<string[]>([]),cycle=data.cycles.find((c:Any)=>c.id===cycleId),all=useMemo(()=>(data.roster||[]).filter((r:Any)=>r.cycleId===cycleId&&r.state==='included'&&r.canManage),[data,cycleId]);if(!cycle)return null;
 const active=(r:Any)=>r.assessmentStatus==='active',unset=(r:Any)=>r.task?.source==='未设置'&&active(r),rows=(only?all.filter(unset):all),todo=all.filter(unset).length,w=data.rules.find((r:Any)=>r.id===cycle.ruleId)?.weights;
 const kinds=['monthly','quarter','regular'].filter(k=>all.some((r:Any)=>r.kind===k)),HOW:Any={okr:'在上方逐人设置',quality:'统一模板',collaboration:'统一模板',profit:PROFIT_RULE,talent:'统一模板，见下方'};
 const crossOn=cycle.month>=KIND_FROM,canCross=(r:Any)=>crossOn&&active(r)&&r.kind!=='quarter'&&!!r.task,canPick=(r:Any)=>canCross(r)||(crossOn&&unset(r)),choices=rows.filter(canPick),chosen=picked.filter(id=>choices.some((r:Any)=>r.assessmentId===id)),inRows=(f:Any)=>chosen.filter(id=>choices.some((r:Any)=>r.assessmentId===id&&f(r))),crossIds=inRows(canCross),directIds=inRows((r:Any)=>unset(r));
 async function cross(enabled:boolean,ids:string[]){
  const rated=enabled?0:ids.filter(id=>crossRated(data.assessments.find((a:Any)=>a.id===id))).length;
  if(rated&&!window.confirm(`其中 ${rated} 人已有跨部门评分。改为不配置后，这些评分不再计入总分，但会保留；重新配置后恢复。确认继续？`))return;
  if(await onAction('setCrossReview',{ids,enabled},false))P([]);
 }
 const current=openId&&all.find((r:Any)=>r.assessmentId===openId),a=current&&data.assessments.find((x:Any)=>x.id===openId);
 return <><section className="panel"><div className="panel-heading"><h3>考评表设置 <span>{all.length} 人 · {todo?todo+' 人未设置工作任务':'工作任务已全部设置'}</span></h3></div>
   <div className="setting-bottom"><Hint>点“设置”逐人配置：是否需要跨部门评分、工作任务怎么评。员工或直属上级录入的任务会自动出现在这里；你保存后也会同步到考评任务和员工的“我的绩效”。考核表按单个员工导入，也可以引用同岗位或上周期的考核表。{!crossOn&&'本月只能直接填写任务分；2026年12月起可以设置考核表和跨部门。'}</Hint></div>
   <TaskTableLinks data={data} cycleId={cycleId} onAction={onAction} busy={busy}/>
   {(choices.length>0||todo>0)&&<div className="form-batch">{choices.length>0&&<><label className="check-label"><input type="checkbox" checked={chosen.length===choices.length} onChange={e=>P(e.target.checked?choices.map((r:Any)=>r.assessmentId):[])}/>全选</label><span>已选 {chosen.length} 人</span><button disabled={busy||!crossIds.length} onClick={()=>cross(false,crossIds)}>不配置跨部门</button><button disabled={busy||!crossIds.length} onClick={()=>cross(true,crossIds)}>配置跨部门</button><button disabled={busy||!directIds.length} title="只对还没有设置工作任务的员工生效，分数在考评任务中填写" onClick={async()=>{if(await onAction('setDirectScore',{ids:directIds},false))P([]);}}>直接填写任务分{directIds.length?'（'+directIds.length+' 人）':''}</button></>}{todo>0&&<label className="check-label form-only"><input type="checkbox" checked={only} onChange={e=>F(e.target.checked)}/>只看未设置的 {todo} 人</label>}</div>}
   <DepartmentGroups rows={rows} head={['姓名','考核类别','跨部门评分','工作任务来源','工作任务得分','操作']} colSpan={6} expandAll={only||all.length<=8} empty={only?'已全部设置。':'本期还没有你负责的考核人员，请先发起考核周期。'} summary={(l:Any[])=>{const n=l.filter(unset).length;return n?'未设置 '+n+' 人':'已设置';}} renderRow={(r:Any)=><tr><td><label className="check-label form-pick">{canPick(r)&&<input type="checkbox" aria-label={'选择'+r.name} checked={chosen.includes(r.assessmentId)} onChange={e=>P(e.target.checked?[...chosen,r.assessmentId]:chosen.filter(x=>x!==r.assessmentId))}/>}<b>{r.name}</b></label></td><td>{(KIND_LABELS as Any)[r.kind]}</td><td>{r.noCross?<span className="subtle">不配置</span>:'配置'}</td><td>{!r.task?'—':<span className={'badge '+(unset(r)?'returned':'accepted')}><i/>{sourceLabel(r)}</span>}{r.task?.linkId?<small>多维表格联动</small>:r.task?.enteredBy&&<small>{(ENTERED_BY as Any)[r.task.enteredBy]}{r.task.enteredBy!=='employee'&&r.task.enteredByName?' · '+r.task.enteredByName:''}</small>}</td><td>{r.task?.score!=null?r.task.score+' 分':r.task?.source==='考核表'?(r.task.filled?'待上级评分':'待员工填写'):r.task?.source==='HRBP录入'?'考评时填写':'—'}</td><td>{r.task&&<button onClick={()=>O(r.assessmentId)}><PenLine size={13}/>{!active(r)?'查看':'设置'}</button>}</td></tr>}/></section>
  {crossOn&&<AdjustRulesPanel data={data} onAction={onAction} busy={busy}/>}
  <section className="panel"><div className="panel-heading"><h3>统一评分模板 <span>{cycleLabel(cycle)}</span></h3></div>{(kinds.length?kinds:['monthly']).map(k=><div className="form-template" key={k}><h4>{(KIND_LABELS as Any)[k]}</h4><div className="table-scroll"><table className="people-table"><thead><tr><th>考核项目</th><th>权重</th><th>谁来评</th><th>评分标准</th></tr></thead><tbody>{itemsOf(k,w,false).map((x:Any)=><tr key={x.key}><td><b>{x.name}</b></td><td>{x.weight}</td><td>{x.by}</td><td>{HOW[x.key]}</td></tr>)}{crossOn&&<tr><td><b>加分项、减分项</b></td><td>总分基础上加减</td><td>上级可建议，HRBP审核</td><td>见上方加减分规则</td></tr>}</tbody></table></div>{k!=='quarter'&&crossOn&&w&&<p className="subtle">不配置跨部门的岗位：工作任务 {itemsOf(k,w,true)[0].weight}，价值观 {itemsOf(k,w,true)[1].weight}。</p>}</div>)}
   {([...(!kinds.length||kinds.some(k=>k!=='quarter')?[['价值观（综合素质）六项',FORM_TEMPLATE.quality],['跨部门五项',FORM_TEMPLATE.collaboration]]:[]),...(kinds.includes('quarter')?[['季度考核 · 价值观六项',qualityItems({kind:'quarter'})],['季度考核 · 跨部门五项',crossItems({kind:'quarter'})],['季度考核 · 人才建设三项',TALENT_ITEMS]]:[])] as Any).map(([title,list]:Any)=><details className="form-template" key={title}><summary>{title}评分标准</summary><div className="table-scroll"><table className="people-table"><tbody>{list.map((x:Any)=><tr key={x.key}><td><b>{x.name}</b><small>{weightText(x)}</small></td><td>{x.standard}</td></tr>)}</tbody></table></div></details>)}</section>
  {a&&<SetupDialog key={a.id} data={data} a={a} row={current} cycle={cycle} weights={w} canCross={canCross(current)} onAction={onAction} busy={busy} onClose={()=>O(null)}/>}</>;
}
const WAYS:Any=[['excel','Excel 导入',FileSpreadsheet,'上传填好的任务考核表'],['online','在线录入',PenLine,'在这里逐项填写任务或指标'],['copy','引用考核表',Copy,'同岗位或上周期的考核表'],['bitable','飞书多维表联动',Table2,'读取表格，更新后自动同步'],['direct','直接填写任务分',Hash,'不列任务，考评时再填分数']];
// 单个员工的考评表设置：跨部门配置、指标类型在表头下选择，所有修改由“保存设置”一次保存。
function SetupDialog({data,a,row,cycle,weights,canCross,onAction,busy,onClose}:Any){
 const kind=row.kind,mine=isHrbpOf(data.user,a)&&a.employeeId!==data.user.id,live=a.status==='active',sheets=cycle.month>=WORK_SHEET_FROM,okrOn=moduleEnabled(a,'okr');
 const now=a.externalOkr?'':a.workSheet?(a.workSheet.linkId?'bitable':a.workSheet.from==='bitable'?'bitable':'online'):a.hrbpOkrEvaluation?.linkId?'bitable':a.hrbpOkrEvaluation||a.directScore?'direct':'';
 const [way,W]=useState(now||(sheets?'':'direct')),[crossPick,C]=useState<boolean|null>(null),[sheet,S]=useState<Any>({dirty:false,type:rowsType(a.workSheet?.rows)}),[error,E]=useState(''),[saved,V]=useState(false),api=useRef<Any>(null),[extraPick,G]=useState<Any[]|null>(null);
 const edit=mine&&live&&okrOn&&!a.externalOkr,score=effectiveOkr(a).score,savedOff=withoutCross(a),off=crossPick===null?savedOff:!crossPick;
 const directChosen=!a.workSheet&&(a.directScore||a.hrbpOkrEvaluation)&&!a.hrbpOkrEvaluation?.linkId;
 const adjustOn=!!a.scoreAdjustAccess,canAdjust=!!a.scoreAdjustAccess?.canEdit,extra=extraPick||extraRules(a),extraChanged=!!extraPick&&JSON.stringify(extraPick)!==JSON.stringify(extraRules(a)),shared=rulesFor(data.adjustRules?.rules||[],{kind:a.kind});
 const crossChanged=canCross&&off!==savedOff,directChanged=edit&&way==='direct'&&!directChosen,changes=[crossChanged&&'跨部门评分',directChanged&&'直接填写任务分',sheet.dirty&&'工作任务考核表',extraChanged&&'加减分项'].filter(Boolean),dirty=crossChanged||sheet.dirty||extraChanged||(directChanged&&sheets);
 useDirty(dirty);
 const close=()=>{if(!dirty||window.confirm('有未保存的修改，确认放弃？'))onClose();};
 const hasSheet=(k:string)=>k==='excel'||k==='online'||k==='copy'||(k==='bitable'&&!!a.workSheet);
 function pick(k:string){if(k===way)return;if(!hasSheet(k)&&sheet.dirty){if(!window.confirm('考核表有未保存的内容，确认放弃？'))return;S({...sheet,dirty:false,type:rowsType(a.workSheet?.rows)});}E('');W(k);}
 function pickType(t:string){if(t===sheet.type)return;E('');if(edit&&hasSheet(way)&&api.current&&!api.current.switchType(t))return;S((x:Any)=>({...x,type:t}));if(a.workSheet&&!hasSheet(way))W('online');}
 async function save(){
  const body:Any={id:a.id};E('');
  if(crossChanged){if(off&&crossRated(a)&&!window.confirm(a.employeeName+'已有跨部门评分。改为不配置后，这些评分不再计入总分，但会保留；重新配置后恢复。确认保存？'))return;body.cross=!off;}
  if(directChanged){if(a.workSheet&&!window.confirm(`${a.employeeName}已有工作任务考核表（${a.workSheet.rows.length} 项）。改为直接填分后，考核表和已有评分移入历史记录，不再计分。确认保存？`))return;body.direct={source:hrbpOkrSource({pilotWorkspace:data.pilot},a)};}
  else if(sheet.dirty){const r=api.current.collect();if(r.error){E(r.error);return;}if(a.hrbpOkrEvaluation&&!window.confirm('这位员工已直接录入 '+a.hrbpOkrEvaluation.score+' 分。保存考核表后改按考核表计分，原分数保留在历史记录中。确认保存？'))return;body.sheet=r;}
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
    {edit&&sheets&&<div className="form-ways" role="radiogroup" aria-label="工作任务考评方式">{WAYS.map(([k,l,Icon,d]:Any)=><button type="button" role="radio" aria-checked={way===k} key={k} className={way===k?'is-active':''} onClick={()=>pick(k)}><Icon size={17}/><span><b>{l}{now===k&&<i><Check size={12}/>使用中</i>}</b><small>{d}</small></span></button>)}</div>}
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
