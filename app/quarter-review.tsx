'use client';
import React,{useMemo,useState} from 'react';
import {Users,X,Search,Send,Download,PenLine,GitBranch,Eye,FilePlus,Save,Plus} from 'lucide-react';
import {QUARTER_ITEMS,MANAGER_ITEMS,QUARTER_BANDS,quarterLabel,quarterMonths,totalFormula} from '../lib/quarter-review.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {DimensionFields} from './form-sections';
import {AdjustEditor,AdjustList,SuggestForm,SuggestionList} from './score-adjust';
import {sheetsWorkbookBytes,download} from '../lib/exports.mjs';
type Any=any;
const fmt=(v:Any)=>v==null?'—':String(v);
const months=(q:string)=>quarterMonths(q).map((m:string)=>Number(m.slice(5))).join('、')+'月';
const WEIGHTS=QUARTER_ITEMS.map((i:Any)=>i.name+i.weight+'%').join('，');
function Dialog({title,onClose,children,footer,wide}:Any){return <div className="overlay modal-overlay"><section className={'modal quarter-modal'+(wide?' is-wide':'')} role="dialog" aria-modal="true" aria-label={title} onKeyDown={e=>{if(e.key==='Escape')onClose();}}><div className="drawer-top"><h3>{title}</h3><button className="icon-button" aria-label="关闭" autoFocus onClick={onClose}><X/></button></div><div className="modal-content">{children}</div>{footer&&<div className="modal-footer">{footer}</div>}</section></div>;}

// 直属上级：部门指标、价值观、人才建设一次评完。
function ManagerDialog({r,onAction,busy,onClose}:Any){
 const [scores,S]=useState<Any>(()=>({...r.manager?.scores})),[notes,N]=useState<Any>(()=>({...r.manager?.notes})),[expected]=useState(r.manager?.at??null);
 return <div className="overlay modal-overlay"><section className="modal quarter-modal" role="dialog" aria-modal="true" aria-label="季度上级评分"><div className="drawer-top"><h3>{r.employeeName} · {quarterLabel(r.quarter)}考核</h3><button className="icon-button" aria-label="关闭" onClick={onClose}><X/></button></div>
  <form onSubmit={async e=>{e.preventDefault();if(await onAction('scoreQuarterManager',{id:r.id,scores,notes,expected},false))onClose();}}><div className="modal-content"><p>请按 {months(r.quarter)} 的整体表现评分，每项 0—10 分，三项一次提交。公司季度利润由管理员录入，跨部门由指定评分人评价。</p>
   {MANAGER_ITEMS.map((i:Any)=><div className="quarter-score-item" key={i.key}><label className="sheet-field"><span><b>{i.name}</b><small>权重 {i.weight}%</small></span><input aria-label={i.name+'评分'} type="number" required min={0} max={10} step={0.1} value={scores[i.key]??''} onChange={e=>S({...scores,[i.key]:e.target.value===''?undefined:Number(e.target.value)})}/></label><label className="sheet-field">评分依据<textarea aria-label={i.name+'评分依据'} required maxLength={3000} placeholder={i.key==='target'?'季度指标、目标值和实际完成情况':i.key==='values'?'本季度的具体行为事例':'团队培养、梯队建设、招聘与留任情况'} value={notes[i.key]||''} onChange={e=>N({...notes,[i.key]:e.target.value})}/></label></div>)}
  </div><div className="modal-footer"><button type="button" onClick={onClose}>取消</button><button className="primary" disabled={busy}><Save size={15}/>提交评分</button></div></form></section></div>;
}
// 负责的HRBP：季度总分基础上的加分项、减分项。
function AdjustDialog({r,onAction,busy,onClose}:Any){
 const [expected]=useState(r.adjust?.at??null),leave=()=>{if(!(window as Any).__performanceAdjustDirty||window.confirm('放弃当前未保存的加分项、减分项？'))onClose();};
 return <Dialog wide title={r.employeeName+' · '+quarterLabel(r.quarter)+'加分项与减分项'} onClose={leave}><p>在季度总分基础上直接加减。直属上级的建议采纳后才计入总分；结果发布后本人可以看到分数和原因。</p><AdjustEditor items={r.adjust?.items} suggestions={r.suggestions} busy={busy} onCancel={onClose} onSave={(body:Any)=>onAction('saveQuarterAdjust',{id:r.id,expected,...body},false)}/></Dialog>;
}
// 直属上级：建议季度加减分，由HRBP审核。
function SuggestDialog({r,userId,onAction,busy,onClose}:Any){
 return <Dialog wide title={r.employeeName+' · '+quarterLabel(r.quarter)+'加减分建议'} onClose={onClose}><p>HRBP 审核采纳后计入季度总分。</p><AdjustList items={r.adjust?.items}/><SuggestionList suggestions={r.suggestions} items={r.adjust?.items} userId={userId} busy={busy} onWithdraw={(s:Any)=>onAction('withdrawQuarterSuggestion',{id:r.id,suggestionId:s.id},false)}/><SuggestForm name={r.employeeName} busy={busy} onSubmit={(item:Any)=>onAction('suggestQuarterAdjust',{id:r.id,item},false)}/></Dialog>;
}
function ReviewerDialog({r,onAction,busy,onClose}:Any){
 const [values,V]=useState<Any>(()=>({...r.evaluation?.values})),[comment,C]=useState(r.evaluation?.comment||''),[expected]=useState(r.evaluation?.at??null);
 return <Dialog title={r.employeeName+' · 季度跨部门评分'} onClose={onClose}><p>请按 {quarterLabel(r.quarter)}（{months(r.quarter)}）的整体协作表现评分，每项 0—10 分，各占 20%。被评价人看不到评分人是谁。</p><form onSubmit={async e=>{e.preventDefault();if(await onAction('scoreQuarterReviewer',{id:r.id,values,comment,expected},false))onClose();}}><DimensionFields items={FORM_TEMPLATE.collaboration} values={values} setValues={V}/><label className="field">评价依据<textarea required maxLength={3000} value={comment} onChange={e=>C(e.target.value)}/></label><button className="primary full" disabled={busy}>提交跨部门评分</button></form></Dialog>;
}
function AssignDialog({r,candidates,onAction,busy,onClose}:Any){
 const [ids,I]=useState<string[]>(r.reviewerIds),[q,Q]=useState(''),name=(id:string)=>candidates.find((p:Any)=>p.id===id);
 const list=candidates.filter((p:Any)=>p.id!==r.employeeId&&p.dept&&p.dept!==r.dept&&!ids.includes(p.id)&&(!q.trim()||(p.name+' '+p.dept).toLowerCase().includes(q.trim().toLowerCase())));
 return <Dialog title={'为 '+r.employeeName+' 指定两位跨部门评分人'} onClose={onClose} footer={<><button onClick={onClose}>取消</button><button className="primary" disabled={busy||ids.length!==2} onClick={async()=>{if(await onAction('assignQuarterReviewers',{id:r.id,version:r.version,reviewerIds:ids},false))onClose();}}>保存评分人</button></>}>
  <p>从其他部门选两位，已选 {ids.length}/2。更换其中一位时，另一位已提交的评分保留。</p><div className="quarter-chips">{ids.map(id=><button type="button" key={id} aria-label={'移除'+(name(id)?.name||'')} onClick={()=>I(ids.filter(x=>x!==id))}>{name(id)?.name||'已停用人员'}<small>{name(id)?.dept}</small><X size={14}/></button>)}</div>
  <div className="search-box"><Search size={16}/><input aria-label="搜索评分人" placeholder="搜索姓名或部门" value={q} onChange={e=>Q(e.target.value)}/></div>
  <div className="quarter-pick">{list.slice(0,60).map((p:Any)=><button type="button" key={p.id} disabled={ids.length>=2} onClick={()=>I([...ids,p.id])}><b>{p.name}</b><small>{p.dept}</small></button>)}{list.length>60&&<p className="subtle">还有 {list.length-60} 人，请输入姓名缩小范围。</p>}{!list.length&&<p className="subtle">没有符合条件的人员。</p>}</div></Dialog>;
}
function DetailBody({r,profit}:Any){
 const x=r.result;return <><div className="quarter-total"><b>{fmt(x.total)}</b><span>{x.grade||'未定级'}</span></div><p className="quarter-formula">{totalFormula(x)}</p>
  <table className="people-table"><thead><tr><th>考核项目</th><th>权重</th><th>得分（10分制）</th><th>评分依据</th></tr></thead><tbody>{QUARTER_ITEMS.map((i:Any)=><tr key={i.key}><td><b>{i.name}</b><small>{i.by}</small></td><td>{x.weights?.[i.key]??i.weight}%</td><td>{fmt(x.items[i.key])}</td><td className="quarter-note">{i.key==='profit'?x.profitNote||profit?.note||'—':i.key==='collaboration'?((r.comments||[]).filter(([,c]:Any)=>c).map(([n,c]:Any,k:number)=><p key={k}>{n}：{c}</p>)):r.notes?.[i.key]||'—'}</td></tr>)}</tbody></table>{x.adjust&&<div className="quarter-adjust"><h4>加分项与减分项</h4><AdjustList items={x.adjust.items}/></div>}<p className="subtle">{QUARTER_BANDS}。</p></>;
}
const DetailDialog=({r,profit,onClose}:Any)=><Dialog wide title={r.employeeName+' · '+quarterLabel(r.quarter)+'考核明细'} onClose={onClose}><DetailBody r={r} profit={profit}/>{r.result.missing?.length>0&&<ul className="missing-list">{r.result.missing.map((m:string)=><li key={m}>{m}</li>)}</ul>}</Dialog>;

const TITLE=/总监|经理|总经理|总裁|副总|负责人|主任|主管|CEO|COO|CFO|CTO|VP/i;
function MembersDialog({members,onAction,busy,onClose}:Any){
 const [q,Q]=useState(''),[pick,P]=useState<Record<string,boolean>>({}),on=(m:Any)=>pick[m.id]??m.on;
 const add=members.filter((m:Any)=>on(m)&&!m.on),del=members.filter((m:Any)=>!on(m)&&m.on),term=q.trim().toLowerCase();
 const list=members.filter((m:Any)=>term?(m.name+' '+m.department+' '+m.position).toLowerCase().includes(term):m.on||on(m)||m.leads>0||TITLE.test(m.position)).sort((a:Any,b:Any)=>Number(b.on)-Number(a.on)||a.department.localeCompare(b.department,'zh-CN')||a.name.localeCompare(b.name,'zh-CN'));
 async function save(){if(add.length&&!await onAction('setManagerLevel',{personIds:add.map((m:Any)=>m.id),value:true},false))return;if(del.length&&!await onAction('setManagerLevel',{personIds:del.map((m:Any)=>m.id),value:false},false))return;onClose();}
 return <Dialog wide title="设置经理级及以上人员" onClose={onClose} footer={<><span className="subtle">{add.length||del.length?`新增 ${add.length} 人，取消 ${del.length} 人`:'尚未修改'}</span><button onClick={onClose}>取消</button><button className="primary" disabled={busy||!(add.length+del.length)} onClick={save}>保存名单</button></>}>
  <p>勾选的人员参加季度考核，月度考核照常进行。下面默认列出已勾选、带下属或岗位名称像管理岗的人员；其他人请搜索。</p><div className="search-box"><Search size={16}/><input aria-label="搜索人员" placeholder="搜索姓名、部门或岗位" value={q} onChange={e=>Q(e.target.value)}/></div>
  <div className="quarter-members">{list.map((m:Any)=><label key={m.id} className={on(m)?'is-on':''}><input type="checkbox" checked={on(m)} onChange={e=>P({...pick,[m.id]:e.target.checked})}/><span><b>{m.name}</b><small>{m.position||'未填岗位'} · {m.department||'未设置部门'}{m.leads>0?' · 下属 '+m.leads+' 人':''}</small></span></label>)}{!list.length&&<p className="subtle">没有找到人员。</p>}</div></Dialog>;
}
function ProfitForm({quarter,profit,locked,onAction,busy}:Any){
 const [score,S]=useState<Any>(profit?.score??''),[note,N]=useState(profit?.note||'');
 return <form className="quarter-profit" onSubmit={e=>{e.preventDefault();onAction('setQuarterProfit',{quarter,score:Number(score),note,expected:profit?.at??null},false);}}><label className="field">利润得分（0—10分）<input aria-label="公司季度利润得分" type="number" required min={0} max={10} step={0.1} disabled={locked} value={score} onChange={e=>S(e.target.value)}/></label><label className="field">得分依据<input aria-label="利润得分依据" required maxLength={2000} disabled={locked} placeholder="例如：季度利润目标、实际完成和完成率" value={note} onChange={e=>N(e.target.value)}/></label><button className={profit?'':'primary'} disabled={busy||locked||score===''||!note.trim()||(profit&&Number(score)===profit.score&&note.trim()===profit.note)}>{profit?'更新得分':'保存得分'}</button></form>;
}

export function QuarterReview({data,onAction,busy,compact=false}:Any){
 const d=data.quarter,[quarter,Q]=useState<string>(d?.defaultQuarter||''),[open,O]=useState<Any>(null),[picked,P]=useState<string[]>([]);
 const all=useMemo(()=>(d?.reviews||[]).filter((r:Any)=>r.quarter===quarter),[d,quarter]);
 if(!d?.relevant)return null;
 const own=all.find((r:Any)=>r.own),rows=all.filter((r:Any)=>!r.own||d.admin),toRate=d.toRate.filter((r:Any)=>r.quarter===quarter),profit=d.profits[quarter],close=()=>O(null);
 const members=d.members||[],on=members.filter((m:Any)=>m.on),missing=on.filter((m:Any)=>!m.issue&&!all.some((r:Any)=>r.employeeId===m.id)),issues=on.filter((m:Any)=>m.issue);
 const ready=rows.filter((r:Any)=>r.status==='active'&&r.result.ready),chosen=picked.filter(id=>ready.some((r:Any)=>r.id===id)),mine=rows.filter((r:Any)=>r.canScore),todo=mine.filter((r:Any)=>!r.manager);
 const dialogRow=open&&(open.type==='rate'?d.toRate:d.reviews).find((r:Any)=>r.id===open.id);
 async function publish(){const n=chosen.length;if(!window.confirm(`确认发布 ${n} 人的${quarterLabel(quarter)}考核结果？\n发布后本人可以查看，分数不能再改。`))return;if(await onAction('publishQuarter',{ids:chosen},false))P([]);}
 function exportXlsx(){
  const line=(r:Any)=>[r.department,r.employeeName,r.position,...QUARTER_ITEMS.map((i:Any)=>r.result.items[i.key]??'未评'),r.result.adjust?.plus||0,r.result.adjust?.minus||0,r.result.total??'',r.result.grade||'',r.status==='published'?'已发布':r.result.missing.join('；')||'评分已齐，待发布'];
  download(sheetsWorkbookBytes([['季度考核',[['部门','姓名','岗位',...QUARTER_ITEMS.map((i:Any)=>i.name+'（'+i.weight+'%）'),'加分','减分','总分','等级','状态'],...rows.filter((r:Any)=>!r.own||r.status==='published').map(line)]],['计分说明',[['各项按10分制评分；总分 = 各项得分 × 权重 之和 × 10 + 加分 - 减分，最低0分、最高100分'],[WEIGHTS],[QUARTER_BANDS]]]]),quarter+'_季度考核结果.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
 }
 return <div className={'quarter-review'+(compact?' is-compact':'')}>
  <div className="quarter-top"><label className="field">考核季度<select aria-label="考核季度" value={quarter} onChange={e=>{Q(e.target.value);P([]);}}>{d.quarters.map((q:string)=><option key={q} value={q}>{quarterLabel(q)}（{months(q)}）</option>)}</select></label><p>经理级及以上人员每季度考核一次，结果单独计算，不影响月度绩效。{WEIGHTS}。</p></div>
  {toRate.length>0&&<section className="panel"><div className="panel-heading"><h3>待我季度跨部门评分 <span>{toRate.filter((r:Any)=>!r.evaluation).length} 人待评</span></h3></div>{toRate.map((r:Any)=><div className="employee-task" key={r.id}><div><b>{r.employeeName}</b><p>{r.department}</p></div>{r.evaluation&&<span className="badge accepted"><i/>已评分</span>}<button className={r.evaluation?'':'primary'} onClick={()=>O({type:'rate',id:r.id})}>{r.evaluation?'修改评分':'开始评分'}</button></div>)}</section>}
  {own&&<section className="panel"><div className="panel-heading"><h3>我的季度考核</h3><span className={'badge '+(own.status==='published'?'accepted':'planned')}><i/>{own.status==='published'?'已发布':'评分中'}</span></div><div className="setting-bottom">{own.status==='published'?<DetailBody r={own}/>:<p>评分完成并发布后，可以在这里查看各项得分和总分。</p>}</div></section>}
  {d.admin&&<section className="panel quarter-setup"><div className="panel-heading"><h3>季度准备</h3></div><div className="setting-bottom">
   <div className="quarter-step"><b>1</b><div><h4>考核人员</h4><p>已设置 {on.length} 位经理级及以上人员，本季度已有考核单 {all.length} 份。{issues.length>0&&<span className="warn">以下人员暂不能考核：{issues.map((m:Any)=>m.name+'（'+m.issue+'）').join('、')}。</span>}</p><div className="button-row"><button className={on.length?'':'primary'} onClick={()=>O({type:'members'})}><Users size={15}/>设置人员</button>{missing.length>0&&<button className="primary" disabled={busy} onClick={()=>onAction('openQuarter',{quarter},false)}><FilePlus size={15}/>生成 {missing.length} 份考核单</button>}</div></div></div>
   <div className="quarter-step"><b>2</b><div><h4>公司季度利润 · 10%</h4><p>录入一次，本季度全部人员共用。{profit?profit.actorName+' 已录入 '+profit.score+' 分。':''}</p><ProfitForm key={quarter+(profit?.at||'')} quarter={quarter} profit={profit} locked={all.some((r:Any)=>r.status==='published')} onAction={onAction} busy={busy}/></div></div></div></section>}
  {rows.length>0&&<section className="panel"><div className="panel-heading"><h3>考核名单 <span>{rows.length} 人{todo.length?' · 待我评分 '+todo.length+' 人':''}</span></h3><div className="button-row"><button onClick={exportXlsx}><Download size={14}/>导出 Excel</button>{d.admin&&<button className="primary" disabled={busy||!chosen.length} onClick={publish}><Send size={14}/>发布所选 {chosen.length} 人</button>}</div></div>
   <div className="table-scroll"><table className="people-table quarter-table"><thead><tr>{d.admin&&<th><input type="checkbox" aria-label="全选可发布人员" disabled={!ready.length} checked={ready.length>0&&chosen.length===ready.length} onChange={e=>P(e.target.checked?ready.map((r:Any)=>r.id):[])}/></th>}<th>员工</th>{QUARTER_ITEMS.map((i:Any)=><th key={i.key}>{i.name}<small>{i.weight}%</small></th>)}<th>加减分</th><th>总分</th><th>进度</th><th>操作</th></tr></thead><tbody>{rows.map((r:Any)=><tr key={r.id}>
    {d.admin&&<td data-label="选择"><input type="checkbox" aria-label={'选择'+r.employeeName} disabled={r.status!=='active'||!r.result.ready} checked={chosen.includes(r.id)} onChange={e=>P(e.target.checked?[...picked,r.id]:picked.filter(x=>x!==r.id))}/></td>}
    <td data-label="员工"><b>{r.employeeName}</b><small>{r.department}</small><small>上级：{r.managerName||'未设置'}</small></td>{QUARTER_ITEMS.map((i:Any)=><td key={i.key} data-label={i.name}>{fmt(r.result.items[i.key])}</td>)}<td data-label="加减分">{r.result.adjust?.plus||r.result.adjust?.minus?<>{r.result.adjust.plus>0&&<span className="adjust-plus">+{r.result.adjust.plus}</span>} {r.result.adjust.minus>0&&<span className="adjust-minus">−{r.result.adjust.minus}</span>}</>:'—'}</td><td data-label="总分"><b>{fmt(r.result.total)}</b>{r.result.grade&&<small>{r.result.grade}</small>}</td>
    <td data-label="进度">{r.status==='published'?<span className="badge accepted"><i/>已发布</span>:r.result.ready?<span className="badge submitted"><i/>可发布</span>:<><span className="badge planned"><i/>评分中</span>{r.result.missing.map((m:string)=><small key={m}>{m}</small>)}</>}</td>
    <td data-label="操作"><div className="quarter-actions">{r.canScore&&<button className={r.manager?'':'primary'} onClick={()=>O({type:'score',id:r.id})}><PenLine size={13}/>{r.manager?'修改评分':'去评分'}</button>}{r.canAssign&&<button className={r.reviewerIds.length===2?'':'primary'} onClick={()=>O({type:'assign',id:r.id})}><GitBranch size={13}/>{r.reviewerIds.length===2?'更换评分人':'指定评分人'}</button>}{r.canAdjust&&<button className={r.suggestions.some((x:Any)=>x.status==='pending')?'primary':''} onClick={()=>O({type:'adjust',id:r.id})}><Plus size={13}/>{r.suggestions.some((x:Any)=>x.status==='pending')?'审核加减分':'加减分'}</button>}{r.canSuggest&&<button onClick={()=>O({type:'suggest',id:r.id})}><Plus size={13}/>建议加减分</button>}{(!r.own||r.status==='published')&&<button onClick={()=>O({type:'detail',id:r.id})}><Eye size={13}/>明细</button>}{d.admin&&r.status==='active'&&<button className="text-button" disabled={busy} onClick={()=>{const reason=window.prompt('将'+r.employeeName+'移出本季度考核？已有评分会保留在记录中。请填写原因：');if(reason?.trim())onAction('removeQuarterReview',{id:r.id,version:r.version,reason},false);}}>移出</button>}</div></td></tr>)}</tbody></table></div><div className="setting-bottom"><p className="subtle">{QUARTER_BANDS}。</p></div></section>}
  {!rows.length&&!own&&!toRate.length&&!d.admin&&<section className="panel"><div className="setting-bottom"><p>本季度还没有需要你处理的季度考核。</p></div></section>}
  {open?.type==='members'&&<MembersDialog members={members} onAction={onAction} busy={busy} onClose={close}/>}
  {dialogRow&&open.type==='score'&&<ManagerDialog r={dialogRow} onAction={onAction} busy={busy} onClose={close}/>}
  {dialogRow&&open.type==='suggest'&&<SuggestDialog r={dialogRow} userId={data.user.id} onAction={onAction} busy={busy} onClose={close}/>}
  {dialogRow&&open.type==='adjust'&&<AdjustDialog r={dialogRow} onAction={onAction} busy={busy} onClose={close}/>}
  {dialogRow&&open.type==='rate'&&<ReviewerDialog r={dialogRow} onAction={onAction} busy={busy} onClose={close}/>}
  {dialogRow&&open.type==='assign'&&<AssignDialog r={dialogRow} candidates={d.candidates} onAction={onAction} busy={busy} onClose={close}/>}
  {dialogRow&&open.type==='detail'&&<DetailDialog r={dialogRow} profit={d.profits[dialogRow.quarter]} onClose={close}/>}
 </div>;
}
