'use client';
import React,{useEffect} from 'react';
import {Save,Send,CheckCircle2} from 'lucide-react';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {qualityItems,qualityName,weightText} from '../lib/quarter-items.mjs';
import {ScoreInput} from './score-input';
import {itemGuide} from '../lib/score-options.mjs';
import {qualitySelfItemComplete} from '../lib/quality-self-review.mjs';
type Any=any;
const show=(v:Any)=>v==null||v===''?'未填写':v;
export const numeric=(v:string)=>v===''?'':Number(v);
export const same=(x:Any,y:Any)=>JSON.stringify(x)===JSON.stringify(y);
const date=(v:string)=>new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
// 上级和HRBP的绩效考评表共用的部分：进度、六项综合素质、提交栏。
export function useReviewDirty(dirty:boolean,id:string){
 useEffect(()=>{(window as Any).__performanceFormDirty=dirty;const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>{(window as Any).__performanceFormDirty=false;window.removeEventListener('beforeunload',warn);};},[dirty]);
 useEffect(()=>{const q=new URLSearchParams(location.search);if(q.get('focus')==='quality'&&q.get('assessmentId')===id)document.getElementById('quality-score-'+id)?.scrollIntoView({block:'start'});},[id]);
}
export const ReviewSteps=({steps}:Any)=><nav className="hrbp-review-steps" aria-label="考评内容">{steps.map(([id,label,done]:Any,n:number)=><a key={id} href={'#'+id} className={done?'is-done':''}>{done?<CheckCircle2 size={15}/>:<i>{n+1}</i>}{label}</a>)}</nav>;
export const filledQuality=(values:Any)=>FORM_TEMPLATE.quality.filter((i:Any)=>typeof values?.[i.key]==='number').length;
export function qualityProblem(values:Any,comment:string,name='综合素质'){
 const bad=FORM_TEMPLATE.quality.filter((i:Any)=>{const v=values[i.key];return typeof v!=='number'||v<0||v>10;});
 return bad.length?name+'请填写0—10分：'+bad.map((i:Any)=>i.name).join('、')+'。还没评完可以先保存草稿':!comment.trim()?'请填写'+name+'评分说明':'';
}
export function QualityScores({a,no,who,values,comment,hint,disabled,onValue,onComment,required=true}:Any){
 return <section className="sheet-section quality-scoring" id={'quality-score-'+a.id} data-score={required?qualityName(a):undefined}><div className="sheet-section-title"><div><h4>{no} {qualityName(a)} · 六项评分</h4><p>{hint}</p></div><span>评分 {filledQuality(values)}/6</span></div>
   <div className="sheet-table-scroll"><table className="sheet-table quality-sheet-table has-self-review review-quality"><thead><tr><th scope="col">{qualityName(a)}与评分标准</th><th scope="col">员工自评（参考）</th><th scope="col">自评原因（当月事例）</th><th scope="col">{who}评分</th></tr></thead><tbody>{qualityItems(a).map((i:Any)=><tr key={i.key}><th scope="row"><b>{i.name}</b><small>{weightText(i)}</small><p>{i.standard}</p></th><td data-label="员工自评（参考）"><b className="quality-self-reference">{show(a.qualitySelfEvaluation?.values?.[i.key])}<small> / 10</small></b></td><td data-label="自评原因（当月事例）"><p className="sheet-text">{a.qualityCases?.[i.key]||(qualitySelfItemComplete(a.qualitySelfEvaluation?.values?.[i.key],'')?'未填写（该分数段选填）':'尚未填写')}</p></td><td data-label={who+'评分'}><label className="sheet-field">{i.name}{who}评分<ScoreInput label={i.name+who+'评分'} guide={itemGuide(i)} required={required} value={values?.[i.key]} disabled={disabled} onChange={(v:Any)=>onValue(i.key,v)}/></label></td></tr>)}</tbody></table></div>
   <label className="sheet-field sheet-overall-comment">{qualityName(a)}评分说明<textarea aria-label={qualityName(a)+'评分说明'} required={required} maxLength={3000} value={comment||''} disabled={disabled} onChange={e=>onComment(e.target.value)}/></label></section>;
}
export function ReviewNotices({draftStale,stale,onReload}:Any){
 return <>{draftStale&&<p className="sheet-warning">原草稿对应的绩效内容已更新，当前显示最新记录，请重新核对。</p>}
  {stale&&<div className="sheet-warning" role="alert">这张考评表已有更新，当前填写仍保留。<button type="button" onClick={()=>{if(window.confirm('确定载入最新记录并放弃当前未保存的修改吗？'))onReload();}}>载入最新记录</button></div>}</>;
}
export function ReviewSaveBar({dirty,savedDraft,disabled,saving,onDraft,onSubmit,submitLabel='提交绩效考评',hint='填好的部分会一起保存，没填的部分可以以后再补。'}:Any){
 return <div className="sheet-save-bar"><div aria-live="polite"><b>{dirty?'有尚未保存的修改':savedDraft?'草稿已保存':'当前填写内容'}</b><small>{savedDraft?'草稿保存于 '+date(savedDraft.updatedAt)+'，尚未计入评分。':hint}</small></div><div>{onDraft&&<button type="button" disabled={disabled} onClick={onDraft}><Save size={16}/>保存草稿</button>}<button type="button" className="primary" disabled={disabled} onClick={onSubmit}><Send size={16}/>{saving?'处理中…':submitLabel}</button></div></div>;
}
