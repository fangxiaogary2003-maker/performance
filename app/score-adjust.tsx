'use client';
import React,{useState} from 'react';
import {Plus,Minus,Trash2,Send,AlertTriangle,Check,X,Undo2} from 'lucide-react';
import {rulesFor,ADJUST_LABEL,ADJUST_RULE,ADJUST_LIMIT,ZERO_TEXT,adjustPoints,adjustTotals,keptItems,normalizeAdjust,ruleEffect,awaitsManager} from '../lib/score-adjust.mjs';
type Any=any;
const LABEL=ADJUST_LABEL as Any;
const signed=(i:Any)=>adjustPoints(i,'−');
const ruleFor=(r:Any,rules:Any[])=>rules.find((x:Any)=>x.id===r.ruleId),isZero=(r:Any,rules:Any[])=>{const x=ruleFor(r,rules);return x?x.effect==='zero':!!r.zero;};
const hint=(r:Any,rules:Any[],text:string)=>ruleFor(r,rules)?.only==='quarter'?'写明触碰了哪一条红线、具体事项和依据':text;
// 新条目默认用该类别的第一条规则。
const newRow=(kind:string,rules:Any[])=>({kind,ruleId:rules.find((x:Any)=>x.kind===kind)?.id,points:'',reason:''});
// 选规则：选中后显示适用情形；判0分的规则不用填分数。
function RuleSelect({r,rules,label,disabled,onChange}:Any){
 const x=ruleFor(r,rules);
 return <label className="sheet-field adjust-rule">适用规则<select aria-label={label+'适用规则'} value={x?r.ruleId:''} disabled={disabled} onChange={e=>onChange({ruleId:e.target.value})}>{!x&&<option value="" disabled>{r.rule?r.rule+'（规则已删除）':'未关联规则'}</option>}{rules.filter((y:Any)=>y.kind===r.kind).map((y:Any)=><option key={y.id} value={y.id}>{y.name}（{ruleEffect(y)}）</option>)}</select>{x&&<small className="adjust-rule-text">{x.text}</small>}</label>;
}
function PointsField({r,rules,label,name,disabled,onChange}:Any){
 if(isZero(r,rules))return <div className="rule-zero"><AlertTriangle size={15}/>{ZERO_TEXT}</div>;
 return <label className="sheet-field">{name}<input aria-label={label} type="number" min={0.01} max={ruleFor(r,rules)?.max??ADJUST_LIMIT} step={0.01} value={r.points??''} disabled={disabled} onChange={e=>onChange({points:e.target.value===''?'':Number(e.target.value)})}/></label>;
}
const time=(v:string)=>v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
// 只读列表：考核表、季度明细共用。
export function AdjustList({items}:Any){
 if(!items?.length)return <p className="subtle">没有加分项或减分项。</p>;
 return <ul className="adjust-list">{items.map((i:Any,n:number)=><li key={n} className={'is-'+i.kind}><b>{LABEL[i.kind]} {signed(i)}</b><span>{i.reason}{i.rule&&<small>适用规则：{i.rule}</small>}{i.suggestedBy&&<small>{i.suggestedBy} 建议，HRBP 已采纳</small>}</span></li>)}</ul>;
}
const outcome=(x:Any,items:Any[])=>{if(x.status==='pending')return '待HRBP审批';if(x.status==='withdrawn')return '已撤回';if(x.status==='rejected')return '未采纳：'+x.note;const used=(items||[]).find((i:Any)=>i.suggestionId===x.id);return !used?'已采纳，后由HRBP移除':used.points===x.points&&!used.zero===!x.zero?'已采纳':'已采纳，按“'+signed(used)+'”计入';};
// 部门负责人看到的建议及处理结果；本人提出的、还没审核的可以撤回。
export function SuggestionList({suggestions,items,userId,onWithdraw,busy,direct=false}:Any){
 if(!suggestions?.length)return null;
 return <ul className="adjust-list">{suggestions.map((x:Any)=><li key={x.id} className={'is-'+x.kind+(x.status==='pending'?'':' is-closed')}><b>建议{LABEL[x.kind]} {signed(x)}</b><span>{x.reason}<small>{x.rule&&x.rule+' · '}{x.actorName} · {time(x.at)} · {direct&&x.status==='approved'?'已计入总分':outcome(x,items)}</small></span>{onWithdraw&&(x.status==='pending'||(direct&&x.status==='approved'))&&x.actorId===userId&&<button type="button" disabled={busy} onClick={()=>onWithdraw(x)}><Undo2 size={14}/>撤回</button>}</li>)}</ul>;
}
export function SuggestForm({onSubmit,busy,name,rules}:Any){
 const [item,I]=useState<Any>(()=>newRow('plus',rules)),[error,E]=useState('');
 async function send(){let clean;try{[clean]=normalizeAdjust([item],rules);}catch(e:Any){E(e.message.replace('第1条',''));return;}E('');if(await onSubmit(clean))I(newRow('plus',rules));}
 return <div className={'adjust-row suggest-row is-'+item.kind}><label className="sheet-field">类别<select aria-label="建议类别" value={item.kind} onChange={e=>I({...newRow(e.target.value,rules),reason:item.reason})}><option value="plus">加分</option><option value="minus">减分</option></select></label><PointsField r={item} rules={rules} label="建议分数" name="建议分数" onChange={(p:Any)=>I({...item,...p})}/><RuleSelect r={item} rules={rules} label="建议" onChange={(p:Any)=>I({...item,...p})}/><label className="sheet-field">原因（必填）<textarea aria-label="建议原因" maxLength={1000} value={item.reason} placeholder={hint(item,rules,'写明'+(name||'员工')+'的具体事项、结果和依据')} onChange={e=>I({...item,reason:e.target.value})}/></label><button type="button" className="primary" disabled={busy} onClick={send}><Send size={14}/>提交建议</button>{error&&<p className="notice-inline is-error" role="alert">{error}</p>}</div>;
}
// 上级考评表里的建议：可以写多条，随整张表一起提交。
export function SuggestFields({rows,onChange,disabled,name,rules,prefix=''}:Any){
 const set=(n:number,p:Any)=>onChange(rows.map((r:Any,i:number)=>i===n?{...r,...p}:r)),add=(kind:string)=>onChange([...rows,newRow(kind,rules)]);
 return <div className="adjust-editor">{rows.map((r:Any,n:number)=>{const label=prefix+'第'+(n+1)+'条建议';return <div className={'adjust-row is-'+r.kind} key={n}><div className="adjust-kind"><b>建议{LABEL[r.kind]}</b></div><PointsField r={r} rules={rules} label={label+'分数'} name={LABEL[r.kind]+'分数'} disabled={disabled} onChange={(p:Any)=>set(n,p)}/><RuleSelect r={r} rules={rules} label={label} disabled={disabled} onChange={(p:Any)=>set(n,p)}/><label className="sheet-field">原因（必填）<textarea aria-label={label+'原因'} maxLength={1000} value={r.reason} disabled={disabled} placeholder={hint(r,rules,'写明'+(name||'员工')+'的具体事项、结果和依据')} onChange={e=>set(n,{reason:e.target.value})}/></label><button type="button" className="sheet-remove" aria-label={'删除'+label} disabled={disabled} onClick={()=>onChange(rows.filter((_:Any,i:number)=>i!==n))}><Trash2 size={14}/>删除</button></div>;})}
  <div className="button-row"><button type="button" disabled={disabled||rows.length>=10} onClick={()=>add('plus')}><Plus size={15}/>建议加分</button><button type="button" disabled={disabled||rows.length>=10} onClick={()=>add('minus')}><Minus size={15}/>建议减分</button></div></div>;
}
// HRBP编辑区：先处理建议，再填写自己的加减分。value={rows,decisions}，由外层统一保存。
export function AdjustFields({value,onChange,suggestions,disabled,rules,a}:Any){
 const {rows,decisions}=value,pending=(suggestions||[]).filter((x:Any)=>x.status==='pending'),closed=(suggestions||[]).filter((x:Any)=>x.status!=='pending'),zero=rows.some((r:Any)=>isZero(r,rules)),{plus,minus}=adjustTotals(rows.filter((r:Any)=>!isZero(r,rules)));
 const set=(n:number,p:Any)=>onChange({rows:rows.map((r:Any,i:number)=>i===n?{...r,...p}:r),decisions}),add=(kind:string)=>onChange({rows:[...rows,newRow(kind,rules)],decisions});
 const drop=(id:string)=>decisions.filter((d:Any)=>d.id!==id),without=(id:string)=>rows.filter((r:Any)=>r.suggestionId!==id);
 const decide=(x:Any,approve:boolean)=>onChange({rows:approve?[...without(x.id),{kind:x.kind,points:x.points??'',reason:x.reason,ruleId:x.ruleId,rule:x.rule,zero:x.zero,suggestionId:x.id,suggestedBy:x.actorName}]:without(x.id),decisions:[...drop(x.id),{id:x.id,approve,note:''}]}),undo=(x:Any)=>onChange({rows:without(x.id),decisions:drop(x.id)});
 const remove=(n:number)=>{const id=rows[n].suggestionId,waiting=id&&pending.some((x:Any)=>x.id===id);onChange({rows:rows.filter((_:Any,i:number)=>i!==n),decisions:waiting?drop(id):decisions});};
 return <div className="adjust-editor">
  {pending.length>0&&<div className="adjust-review"><h5>部门负责人的建议 · {pending.length} 条待审批</h5>{pending.map((x:Any)=>{const d=decisions.find((d:Any)=>d.id===x.id);return <div key={x.id} className={'adjust-suggestion is-'+x.kind}><div><b>建议{LABEL[x.kind]} {signed(x)}</b><p>{x.reason}</p><small>{x.rule&&x.rule+' · '}{x.actorName} · {time(x.at)}{d?.approve&&' · 已选采纳，保存后生效，下方可以调整'}</small>{d&&!d.approve&&<label className="sheet-field">不采纳的原因（必填）<input aria-label={'不采纳'+x.actorName+'建议的原因'} maxLength={1000} value={d.note} disabled={disabled} onChange={e=>onChange({rows,decisions:decisions.map((y:Any)=>y.id===x.id?{...y,note:e.target.value}:y)})}/></label>}</div><div className="button-row">{!d&&!zero&&a&&awaitsManager(a,x,a.preview?.weights)?<span className="badge planned"><i/>上级评分完成后审批</span>:d?<button type="button" disabled={disabled} onClick={()=>undo(x)}><Undo2 size={14}/>重新选择</button>:<><button type="button" disabled={disabled} onClick={()=>decide(x,false)}><X size={14}/>不采纳</button><button type="button" className="primary" disabled={disabled} onClick={()=>decide(x,true)}><Check size={14}/>采纳</button></>}</div></div>;})}</div>}
  {rows.map((r:Any,n:number)=><div className={'adjust-row is-'+r.kind} key={n}><div className="adjust-kind"><b>{LABEL[r.kind]}项</b>{r.suggestedBy&&<small>{r.suggestedBy} 建议</small>}</div><PointsField r={r} rules={rules} label={'第'+(n+1)+'条'+LABEL[r.kind]+'分数'} name={LABEL[r.kind]+'分数'} disabled={disabled} onChange={(p:Any)=>set(n,p)}/><RuleSelect r={r} rules={rules} label={'第'+(n+1)+'条'} disabled={disabled} onChange={(p:Any)=>set(n,p)}/><label className="sheet-field">原因（必填）<textarea aria-label={'第'+(n+1)+'条'+LABEL[r.kind]+'原因'} maxLength={1000} value={r.reason} disabled={disabled} placeholder={hint(r,rules,r.kind==='plus'?'具体贡献、结果和依据':'具体事项、影响和依据')} onChange={e=>set(n,{reason:e.target.value})}/></label>{!disabled&&<button type="button" className="sheet-remove" aria-label={'删除第'+(n+1)+'条'} onClick={()=>remove(n)}><Trash2 size={14}/>删除</button>}</div>)}
  {!disabled&&<div className="button-row"><button type="button" onClick={()=>add('plus')} disabled={rows.length>=20}><Plus size={15}/>新增加分项</button><button type="button" onClick={()=>add('minus')} disabled={rows.length>=20}><Minus size={15}/>新增减分项</button></div>}
  {zero&&<p className="notice-inline is-error adjust-zero" role="status"><AlertTriangle size={16}/>保存后，这位员工本期绩效判定为不合规，总分为 0 分，不论其他得分和加分。请写明事实和依据。</p>}
  <p className={plus>ADJUST_LIMIT||minus>ADJUST_LIMIT?'adjust-over':'subtle'}>{rows.length?'合计：加分 '+plus+' 分，减分 '+minus+' 分。':'没有加减分时留空。'}{ADJUST_RULE}</p>
  {closed.length>0&&<details className="hint"><summary>已处理的建议 · {closed.length} 条</summary><SuggestionList suggestions={closed} items={rows}/></details>}
 </div>;
}
export const adjustPayload=(v:Any,rules:Any,a:Any)=>({items:normalizeAdjust(v.rows,rules,keptItems(a)).map((i:Any,n:number)=>({...i,...(v.rows[n].suggestionId?{suggestionId:v.rows[n].suggestionId}:{})})),decisions:v.decisions});
export const decisionProblem=(v:Any,suggestions:Any[])=>{const d=v.decisions.find((d:Any)=>!d.approve&&!d.note.trim());return d?'请填写不采纳“'+((suggestions||[]).find((x:Any)=>x.id===d.id)?.actorName||'')+'”建议的原因':'';};
// 考核表最后的“加分项与减分项”（HRBP以外的人）：部门负责人在这里提建议；员工在结果发布后才能看到。
export function ScoreAdjustSection({data,a,onAction,busy}:Any){
 const access=a.scoreAdjustAccess,own=a.employeeId===data.user.id,published=a.status!=='active',x=a.scoreAdjust,p=published?a.calculationSnapshot:a.preview;
 if(published?!p?.adjust:!access||own)return null;
 const {plus,minus,zero}=adjustTotals(x?.items),total=published?a.finalScore:p?.finalScore,suggest=access?.canSuggest;
 return <section className="sheet-section adjust-section" id={'score-adjust-'+a.id}><div className="sheet-section-title"><div><h4>加分项与减分项</h4><p>{suggest?a.hrbpSelf?'你填写的加分或减分直接计入总分，不需HRBP审批。':'你可以建议加分或减分，HRBP 审批同意后计入总分。':'在绩效总分基础上直接加减；部门负责人可以建议，由 HRBP 审批。'}</p></div><span>{zero?'判 0 分':plus||minus?[plus&&'+'+plus,minus&&'−'+minus].filter(Boolean).join(' / ')+' 分':'无'}</span></div>
  <AdjustList items={x?.items}/>{total!=null&&p?.referenceTotal!=null&&(plus>0||minus>0||zero)&&<p className="adjust-total">加减前 {p.referenceTotal} 分，计入后 <b>{total} 分</b></p>}
  {!own&&a.adjustSuggestions?.length>0&&<><h5>建议记录</h5><SuggestionList suggestions={a.adjustSuggestions} items={x?.items} userId={data.user.id} busy={busy} direct={a.hrbpSelf} onWithdraw={published?null:(s:Any)=>onAction('withdrawScoreSuggestion',{id:a.id,suggestionId:s.id},false)}/></>}
  {suggest&&<><h5>建议加减分</h5><SuggestForm rules={rulesFor(data.adjustRules.rules,a)} name={a.employeeName} busy={busy} onSubmit={(item:Any)=>onAction('suggestScoreAdjust',{id:a.id,item},false)}/></>}
 </section>;
}
