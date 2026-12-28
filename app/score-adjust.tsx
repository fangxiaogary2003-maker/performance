'use client';
import React,{useEffect,useState} from 'react';
import {Plus,Minus,Trash2,Save,Send,Check,X,Undo2} from 'lucide-react';
import {ADJUST_LABEL,ADJUST_RULE,ADJUST_LIMIT,adjustTotals,normalizeAdjust} from '../lib/score-adjust.mjs';
type Any=any;
const LABEL=ADJUST_LABEL as Any;
const signed=(i:Any)=>(i.kind==='plus'?'+':'−')+i.points;
const time=(v:string)=>v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
// 只读列表：考核表、季度明细共用。
export function AdjustList({items}:Any){
 if(!items?.length)return <p className="subtle">没有加分项或减分项。</p>;
 return <ul className="adjust-list">{items.map((i:Any,n:number)=><li key={n} className={'is-'+i.kind}><b>{LABEL[i.kind]} {signed(i)}</b><span>{i.reason}{i.suggestedBy&&<small>{i.suggestedBy} 建议，HRBP 已采纳</small>}</span></li>)}</ul>;
}
const outcome=(x:Any,items:Any[])=>{if(x.status==='pending')return '待HRBP审核';if(x.status==='withdrawn')return '已撤回';if(x.status==='rejected')return '未采纳：'+x.note;const used=(items||[]).find((i:Any)=>i.suggestionId===x.id);return !used?'已采纳，后由HRBP移除':used.points===x.points?'已采纳':'已采纳，按 '+used.points+' 分计入';};
// 部门负责人看到的建议及处理结果；本人提出的、还没审核的可以撤回。
export function SuggestionList({suggestions,items,userId,onWithdraw,busy}:Any){
 if(!suggestions?.length)return null;
 return <ul className="adjust-list">{suggestions.map((x:Any)=><li key={x.id} className={'is-'+x.kind+(x.status==='pending'?'':' is-closed')}><b>建议{LABEL[x.kind]} {signed(x)}</b><span>{x.reason}<small>{x.actorName} · {time(x.at)} · {outcome(x,items)}</small></span>{onWithdraw&&x.status==='pending'&&x.actorId===userId&&<button type="button" disabled={busy} onClick={()=>onWithdraw(x)}><Undo2 size={14}/>撤回</button>}</li>)}</ul>;
}
export function SuggestForm({onSubmit,busy,name}:Any){
 const [item,I]=useState<Any>({kind:'plus',points:'',reason:''}),[error,E]=useState('');
 async function send(){let clean;try{[clean]=normalizeAdjust([item]);}catch(e:Any){E(e.message.replace('第1条',''));return;}E('');if(await onSubmit(clean))I({kind:'plus',points:'',reason:''});}
 return <div className={'adjust-row suggest-row is-'+item.kind}><label className="sheet-field">类别<select aria-label="建议类别" value={item.kind} onChange={e=>I({...item,kind:e.target.value})}><option value="plus">加分</option><option value="minus">减分</option></select></label><label className="sheet-field">建议分数<input aria-label="建议分数" type="number" min={0.01} max={ADJUST_LIMIT} step={0.01} value={item.points} onChange={e=>I({...item,points:e.target.value===''?'':Number(e.target.value)})}/></label><label className="sheet-field">原因（必填）<textarea aria-label="建议原因" maxLength={1000} value={item.reason} placeholder={'写明'+(name||'员工')+'的具体事项、结果和依据'} onChange={e=>I({...item,reason:e.target.value})}/></label><button type="button" className="primary" disabled={busy} onClick={send}><Send size={14}/>提交建议</button>{error&&<p className="notice-inline is-error" role="alert">{error}</p>}</div>;
}
// 上级考评表里的建议：可以写多条，随整张表一起提交。
export function SuggestFields({rows,onChange,disabled,name,prefix=''}:Any){
 const set=(n:number,k:string,v:Any)=>onChange(rows.map((r:Any,i:number)=>i===n?{...r,[k]:v}:r)),add=(kind:string)=>onChange([...rows,{kind,points:'',reason:''}]);
 return <div className="adjust-editor">{rows.map((r:Any,n:number)=>{const label=prefix+'第'+(n+1)+'条建议';return <div className={'adjust-row is-'+r.kind} key={n}><div className="adjust-kind"><b>建议{LABEL[r.kind]}</b></div><label className="sheet-field">{LABEL[r.kind]}分数<input aria-label={label+'分数'} type="number" min={0.01} max={ADJUST_LIMIT} step={0.01} value={r.points} disabled={disabled} onChange={e=>set(n,'points',e.target.value===''?'':Number(e.target.value))}/></label><label className="sheet-field">原因（必填）<textarea aria-label={label+'原因'} maxLength={1000} value={r.reason} disabled={disabled} placeholder={'写明'+(name||'员工')+'的具体事项、结果和依据'} onChange={e=>set(n,'reason',e.target.value)}/></label><button type="button" className="sheet-remove" aria-label={'删除'+label} disabled={disabled} onClick={()=>onChange(rows.filter((_:Any,i:number)=>i!==n))}><Trash2 size={14}/>删除</button></div>;})}
  <div className="button-row"><button type="button" disabled={disabled||rows.length>=10} onClick={()=>add('plus')}><Plus size={15}/>建议加分</button><button type="button" disabled={disabled||rows.length>=10} onClick={()=>add('minus')}><Minus size={15}/>建议减分</button></div></div>;
}
// HRBP编辑区：先处理建议，再填写自己的加减分。value={rows,decisions}，由外层统一保存。
export function AdjustFields({value,onChange,suggestions,disabled}:Any){
 const {rows,decisions}=value,pending=(suggestions||[]).filter((x:Any)=>x.status==='pending'),closed=(suggestions||[]).filter((x:Any)=>x.status!=='pending'),{plus,minus}=adjustTotals(rows);
 const set=(n:number,k:string,v:Any)=>onChange({rows:rows.map((r:Any,i:number)=>i===n?{...r,[k]:v}:r),decisions}),add=(kind:string)=>onChange({rows:[...rows,{kind,points:'',reason:''}],decisions});
 const drop=(id:string)=>decisions.filter((d:Any)=>d.id!==id),without=(id:string)=>rows.filter((r:Any)=>r.suggestionId!==id);
 const decide=(x:Any,approve:boolean)=>onChange({rows:approve?[...without(x.id),{kind:x.kind,points:x.points,reason:x.reason,suggestionId:x.id,suggestedBy:x.actorName}]:without(x.id),decisions:[...drop(x.id),{id:x.id,approve,note:''}]}),undo=(x:Any)=>onChange({rows:without(x.id),decisions:drop(x.id)});
 const remove=(n:number)=>{const id=rows[n].suggestionId,waiting=id&&pending.some((x:Any)=>x.id===id);onChange({rows:rows.filter((_:Any,i:number)=>i!==n),decisions:waiting?drop(id):decisions});};
 return <div className="adjust-editor">
  {pending.length>0&&<div className="adjust-review"><h5>部门负责人的建议 · {pending.length} 条待审核</h5>{pending.map((x:Any)=>{const d=decisions.find((d:Any)=>d.id===x.id);return <div key={x.id} className={'adjust-suggestion is-'+x.kind}><div><b>建议{LABEL[x.kind]} {signed(x)}</b><p>{x.reason}</p><small>{x.actorName} · {time(x.at)}{d?.approve&&' · 已选采纳，保存后生效，下方可调整分数'}</small>{d&&!d.approve&&<label className="sheet-field">不采纳的原因（必填）<input aria-label={'不采纳'+x.actorName+'建议的原因'} maxLength={1000} value={d.note} disabled={disabled} onChange={e=>onChange({rows,decisions:decisions.map((y:Any)=>y.id===x.id?{...y,note:e.target.value}:y)})}/></label>}</div><div className="button-row">{d?<button type="button" disabled={disabled} onClick={()=>undo(x)}><Undo2 size={14}/>重新选择</button>:<><button type="button" disabled={disabled} onClick={()=>decide(x,false)}><X size={14}/>不采纳</button><button type="button" className="primary" disabled={disabled} onClick={()=>decide(x,true)}><Check size={14}/>采纳</button></>}</div></div>;})}</div>}
  {rows.map((r:Any,n:number)=><div className={'adjust-row is-'+r.kind} key={n}><div className="adjust-kind"><b>{LABEL[r.kind]}项</b>{r.suggestedBy&&<small>{r.suggestedBy} 建议</small>}</div><label className="sheet-field">{LABEL[r.kind]}分数<input aria-label={'第'+(n+1)+'条'+LABEL[r.kind]+'分数'} type="number" min={0.01} max={ADJUST_LIMIT} step={0.01} value={r.points} disabled={disabled} onChange={e=>set(n,'points',e.target.value===''?'':Number(e.target.value))}/></label><label className="sheet-field">原因（必填）<textarea aria-label={'第'+(n+1)+'条'+LABEL[r.kind]+'原因'} maxLength={1000} value={r.reason} disabled={disabled} placeholder={r.kind==='plus'?'具体贡献、结果和依据':'具体事项、影响和依据'} onChange={e=>set(n,'reason',e.target.value)}/></label>{!disabled&&<button type="button" className="sheet-remove" aria-label={'删除第'+(n+1)+'条'} onClick={()=>remove(n)}><Trash2 size={14}/>删除</button>}</div>)}
  {!disabled&&<div className="button-row"><button type="button" onClick={()=>add('plus')} disabled={rows.length>=20}><Plus size={15}/>新增加分项</button><button type="button" onClick={()=>add('minus')} disabled={rows.length>=20}><Minus size={15}/>新增减分项</button></div>}
  <p className={plus>ADJUST_LIMIT||minus>ADJUST_LIMIT?'adjust-over':'subtle'}>{rows.length?'合计：加分 '+plus+' 分，减分 '+minus+' 分。':'没有加减分时留空。'}{ADJUST_RULE}</p>
  {closed.length>0&&<details className="hint"><summary>已处理的建议 · {closed.length} 条</summary><SuggestionList suggestions={closed} items={rows}/></details>}
 </div>;
}
export const adjustPayload=(v:Any)=>({items:normalizeAdjust(v.rows).map((i:Any,n:number)=>({...i,...(v.rows[n].suggestionId?{suggestionId:v.rows[n].suggestionId}:{})})),decisions:v.decisions});
export const decisionProblem=(v:Any,suggestions:Any[])=>{const d=v.decisions.find((d:Any)=>!d.approve&&!d.note.trim());return d?'请填写不采纳“'+((suggestions||[]).find((x:Any)=>x.id===d.id)?.actorName||'')+'”建议的原因':'';};
// 季度考核弹窗用：单独保存。
export function AdjustEditor({items,suggestions,busy,onSave,onCancel}:Any){
 const [value,V]=useState<Any>(()=>({rows:structuredClone(items||[]),decisions:[]})),[dirty,D]=useState(false),[error,E]=useState('');
 useEffect(()=>{(window as Any).__performanceAdjustDirty=dirty;const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>{(window as Any).__performanceAdjustDirty=false;window.removeEventListener('beforeunload',warn);};},[dirty]);
 async function save(){let body;try{const p=decisionProblem(value,suggestions);if(p)throw Error(p);body=adjustPayload(value);}catch(e:Any){E(e.message);return;}if(await onSave(body)){D(false);onCancel();}}
 return <><AdjustFields value={value} suggestions={suggestions} disabled={busy} onChange={(v:Any)=>{V(v);D(true);E('');}}/>{error&&<p className="notice-inline is-error" role="alert">{error}</p>}
  <div className="button-row adjust-actions"><button type="button" onClick={()=>{if(!dirty||window.confirm('放弃当前未保存的加分项、减分项？')){D(false);onCancel();}}}>取消</button><button type="button" className="primary" disabled={busy||!dirty} onClick={save}><Save size={15}/>保存加减分</button></div></>;
}
// 考核表最后的“加分项与减分项”（HRBP以外的人）：部门负责人在这里提建议；员工在结果发布后才能看到。
export function ScoreAdjustSection({data,a,onAction,busy}:Any){
 const access=a.scoreAdjustAccess,own=a.employeeId===data.user.id,published=a.status!=='active',x=a.scoreAdjust,p=published?a.calculationSnapshot:a.preview;
 if(published?!p?.adjust:!access||own)return null;
 const {plus,minus}=adjustTotals(x?.items),total=published?a.finalScore:p?.finalScore,suggest=access?.canSuggest;
 return <section className="sheet-section adjust-section" id={'score-adjust-'+a.id}><div className="sheet-section-title"><div><h4>加分项与减分项</h4><p>{suggest?'你可以建议加分或减分，HRBP 审核采纳后计入总分。':'在绩效总分基础上直接加减；部门负责人可以建议，由 HRBP 审核。'}</p></div><span>{plus||minus?[plus&&'+'+plus,minus&&'−'+minus].filter(Boolean).join(' / ')+' 分':'无'}</span></div>
  <AdjustList items={x?.items}/>{total!=null&&p?.referenceTotal!=null&&(plus>0||minus>0)&&<p className="adjust-total">加减前 {p.referenceTotal} 分，计入后 <b>{total} 分</b></p>}
  {!own&&a.adjustSuggestions?.length>0&&<><h5>建议记录</h5><SuggestionList suggestions={a.adjustSuggestions} items={x?.items} userId={data.user.id} busy={busy} onWithdraw={published?null:(s:Any)=>onAction('withdrawScoreSuggestion',{id:a.id,suggestionId:s.id},false)}/></>}
  {suggest&&<><h5>建议加减分</h5><SuggestForm name={a.employeeName} busy={busy} onSubmit={(item:Any)=>onAction('suggestScoreAdjust',{id:a.id,item},false)}/></>}
 </section>;
}
