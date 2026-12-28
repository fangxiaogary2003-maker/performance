'use client';
import React,{useEffect,useState} from 'react';
import {Plus,Minus,Trash2,Save,PenLine} from 'lucide-react';
import {ADJUST_LABEL,ADJUST_RULE,ADJUST_LIMIT,adjustTotals,normalizeAdjust} from '../lib/score-adjust.mjs';
type Any=any;
const LABEL=ADJUST_LABEL as Any;
// 只读列表：考核表、季度明细共用。
export function AdjustList({items}:Any){
 if(!items?.length)return <p className="subtle">没有加分项或减分项。</p>;
 return <ul className="adjust-list">{items.map((i:Any,n:number)=><li key={n} className={'is-'+i.kind}><b>{LABEL[i.kind]} {i.kind==='plus'?'+':'−'}{i.points}</b><span>{i.reason}</span></li>)}</ul>;
}
// HRBP填写：每条写分数和原因，保存后立即计入总分。onSave(items) 返回是否成功。
export function AdjustEditor({items,busy,onSave,onCancel}:Any){
 const [rows,R]=useState<Any[]>(()=>structuredClone(items||[])),[dirty,D]=useState(false),[error,E]=useState('');
 useEffect(()=>{(window as Any).__performanceAdjustDirty=dirty;const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>{(window as Any).__performanceAdjustDirty=false;window.removeEventListener('beforeunload',warn);};},[dirty]);
 const change=(next:Any[])=>{R(next);D(true);E('');},set=(n:number,k:string,v:Any)=>change(rows.map((r,i)=>i===n?{...r,[k]:v}:r)),add=(kind:string)=>change([...rows,{kind,points:'',reason:''}]);
 const {plus,minus}=adjustTotals(rows);
 async function save(){let clean;try{clean=normalizeAdjust(rows);}catch(e:Any){E(e.message);return;}if(await onSave(clean)){D(false);onCancel();}}
 return <div className="adjust-editor">
  {rows.map((r,n)=><div className={'adjust-row is-'+r.kind} key={n}><b>{LABEL[r.kind]}项</b><label className="sheet-field">{LABEL[r.kind]}分数<input aria-label={'第'+(n+1)+'条'+LABEL[r.kind]+'分数'} type="number" min={0.01} max={ADJUST_LIMIT} step={0.01} value={r.points} onChange={e=>set(n,'points',e.target.value===''?'':Number(e.target.value))}/></label><label className="sheet-field">原因（必填）<textarea aria-label={'第'+(n+1)+'条'+LABEL[r.kind]+'原因'} maxLength={1000} value={r.reason} placeholder={r.kind==='plus'?'具体贡献、结果和依据':'具体事项、影响和依据'} onChange={e=>set(n,'reason',e.target.value)}/></label><button type="button" className="sheet-remove" aria-label={'删除第'+(n+1)+'条'} onClick={()=>change(rows.filter((_,i)=>i!==n))}><Trash2 size={14}/>删除</button></div>)}
  <div className="button-row"><button type="button" onClick={()=>add('plus')} disabled={rows.length>=20}><Plus size={15}/>新增加分项</button><button type="button" onClick={()=>add('minus')} disabled={rows.length>=20}><Minus size={15}/>新增减分项</button></div>
  <p className={plus>ADJUST_LIMIT||minus>ADJUST_LIMIT?'adjust-over':'subtle'}>合计：加分 {plus} 分，减分 {minus} 分。{ADJUST_RULE}</p>
  {error&&<p className="notice-inline is-error" role="alert">{error}</p>}
  <div className="button-row adjust-actions"><button type="button" onClick={()=>{if(!dirty||window.confirm('放弃当前未保存的加分项、减分项？')){D(false);onCancel();}}}>取消</button><button type="button" className="primary" disabled={busy||!dirty} onClick={save}><Save size={15}/>保存加减分</button></div>
 </div>;
}
// 月度考核表最后的“加分项与减分项”。员工在结果发布后才能看到。
export function ScoreAdjustSection({data,a,onAction,busy}:Any){
 const [edit,O]=useState(false),[expected,X]=useState<Any>(null),access=a.scoreAdjustAccess,own=a.employeeId===data.user.id,published=a.status!=='active',x=a.scoreAdjust,p=published?a.calculationSnapshot:a.preview;
 if(published?!p?.adjust:!access||own)return null;
 const {plus,minus}=adjustTotals(x?.items),total=published?a.finalScore:p?.finalScore;
 return <section className="sheet-section adjust-section" id={'score-adjust-'+a.id}><div className="sheet-section-title"><div><h4>加分项与减分项</h4><p>{access?.canEdit?'在绩效总分基础上直接加减，由HRBP填写，保存后计入总分。':'由负责的HRBP填写，在绩效总分基础上直接加减。'}</p></div><span>{plus||minus?[plus&&'+'+plus,minus&&'−'+minus].filter(Boolean).join(' / ')+' 分':'无'}</span></div>
  {edit&&access?.canEdit?<AdjustEditor items={x?.items} busy={busy} onCancel={()=>O(false)} onSave={(items:Any)=>onAction('saveScoreAdjust',{id:a.id,expected,items},false)}/>:<><AdjustList items={x?.items}/>{total!=null&&p?.referenceTotal!=null&&(plus>0||minus>0)&&<p className="adjust-total">加减前 {p.referenceTotal} 分，计入后 <b>{total} 分</b></p>}{access?.canEdit&&<button type="button" onClick={()=>{X(x?.at??null);O(true);}}><PenLine size={14}/>{x?.items?.length?'修改加减分':'填写加减分'}</button>}</>}
 </section>;
}
