'use client';
import React,{useEffect,useState} from 'react';
import {Save,Send,CheckCircle2} from 'lucide-react';
import {currentAssessment} from '../lib/assessment-eligibility.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {monthlyFormSource,monthlyFormValues,monthlyFormEditSource} from '../lib/monthly-form.mjs';
import {hrbpReviewSource} from '../lib/hrbp-review.mjs';
import {qualityEvaluationComplete} from '../lib/quality-review.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete,qualitySelfItemComplete} from '../lib/quality-self-review.mjs';
import {effectiveOkr} from '../lib/external-okr.mjs';
import {ExternalOkrEntry} from './external-okr-entry';
import {WorkSheetSection} from './work-sheet';
import {AdjustFields,AdjustList,adjustPayload,decisionProblem} from './score-adjust';
type Any=any;
const num=(v:string)=>v===''?'':Number(v),show=(v:Any)=>v==null||v===''?'未填写':v,same=(x:Any,y:Any)=>JSON.stringify(x)===JSON.stringify(y);
const date=(v:string)=>new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const rowsOf=(items:Any[])=>(items||[]).map(({kind,points,reason,suggestionId,suggestedBy}:Any)=>({kind,points,reason,...(suggestionId?{suggestionId,suggestedBy}:{})}));
// 归属人员绩效考评：工作任务得分、综合素质、加减分在一张表里填写，一次保存。填好的部分先保存，没填的部分以后再补。
export function HrbpReviewSheet({data,a,onAction,busy}:Any){
 const ctx={pilotWorkspace:data.pilot,tasks:data.tasks},source=hrbpReviewSource(ctx,a),formSource=monthlyFormSource(data,a,'hrbp'),editSource=monthlyFormEditSource(data,a,'hrbp'),draft=a.monthlyFormDrafts?.hrbp?.actorId===data.user.id?a.monthlyFormDrafts.hrbp:null,savedDraft=draft?.source===formSource?draft:null;
 const suggestions=a.adjustSuggestions||[],pendingIds=new Set(suggestions.filter((x:Any)=>x.status==='pending').map((x:Any)=>x.id));
 const saved=()=>{const q=monthlyFormValues(data,a,'hrbp') as Any;return {okr:{score:a.hrbpOkrEvaluation?.score??'',comment:a.hrbpOkrEvaluation?.comment||''},values:q.values,comment:q.comment,adjust:{rows:rowsOf(a.scoreAdjust?.items),decisions:[] as Any[]}};};
 const initial=()=>{const base=saved(),d=savedDraft?.form,r=d?.review;if(!d)return base;const out:Any={...base,values:d.values,comment:d.comment};if(r?.source===source){const decisions=r.decisions.filter((x:Any)=>pendingIds.has(x.id)),ok=(id:string)=>!pendingIds.has(id)&&suggestions.some((s:Any)=>s.id===id&&s.status==='approved')||decisions.some((x:Any)=>x.id===id&&x.approve);out.okr=r.okr;out.adjust={rows:r.adjust.filter((i:Any)=>!i.suggestionId||ok(i.suggestionId)).map((i:Any)=>i.suggestionId?{...i,suggestedBy:suggestions.find((s:Any)=>s.id===i.suggestionId)?.actorName}:{kind:i.kind,points:i.points,reason:i.reason}),decisions};}return out;};
 const [form,F]=useState<Any>(initial),[base,B]=useState(source),[editBase,EB]=useState(editSource),[dirty,D]=useState(false),[saving,S]=useState(false),[error,E]=useState('');
 const reset=()=>{F(initial());B(source);EB(editSource);D(false);E('');};
 useEffect(()=>{if(!dirty)reset();},[source,editSource,draft?.updatedAt,dirty]);
 useEffect(()=>{(window as Any).__performanceFormDirty=dirty;const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>{(window as Any).__performanceFormDirty=false;window.removeEventListener('beforeunload',warn);};},[dirty]);
 useEffect(()=>{const q=new URLSearchParams(location.search);if(q.get('focus')==='quality'&&q.get('assessmentId')===a.id)document.getElementById('quality-score-'+a.id)?.scrollIntoView({block:'start'});},[a.id]);
 const update=(patch:Any)=>{F((f:Any)=>({...f,...(typeof patch==='function'?patch(f):patch)}));D(true);E('');};
 const live=currentAssessment(data,a)&&a.status==='active',submitted=a.monthlySubmission?.status==='submitted',locked=busy||saving,stale=base!==source||editBase!==editSource;
 const okrDirect=!a.externalOkr&&!a.workSheet,okrEdit=live&&okrDirect&&(!a.reassessmentHistory?.length||submitted),qualityEdit=live&&submitted&&(!qualitySelfReviewRequired(a)||qualitySelfReviewComplete(a)),adjustEdit=live&&!!a.scoreAdjustAccess?.canEdit,canEdit=okrEdit||qualityEdit||adjustEdit;
 const okr=effectiveOkr(a),okrScore=okr.score,qualityDone=qualityEvaluationComplete(a.qualityEvaluations?.hrbp),noQuality=a.preview?.weights?.hrQuality===0,filled=FORM_TEMPLATE.quality.filter((i:Any)=>typeof form.values?.[i.key]==='number').length;
 const adjustVisible=a.status==='active'?!!a.scoreAdjustAccess:!!a.calculationSnapshot?.adjust;
 // 只提交有变化的部分；填了一半的部分提示补齐，不影响存草稿。
 function parts(){
  const now=saved(),body:Any={};
  if(okrEdit&&!same(form.okr,now.okr)){if(typeof form.okr.score!=='number'||form.okr.score<0||form.okr.score>100)throw Error('工作任务得分请填写0—100分');body.okr=form.okr;}
  if(qualityEdit&&(!same(form.values,now.values)||form.comment!==now.comment)&&(filled||form.comment.trim()||qualityDone)){const bad=FORM_TEMPLATE.quality.filter((i:Any)=>{const v=form.values[i.key];return typeof v!=='number'||v<0||v>10;});if(bad.length)throw Error('综合素质请填写0—10分：'+bad.map((i:Any)=>i.name).join('、')+'。还没评完可以先保存草稿');if(!form.comment.trim())throw Error('请填写综合素质评分说明');body.quality={values:form.values,comment:form.comment};}
  if(adjustEdit&&(!same(rowsOf(form.adjust.rows),now.adjust.rows)||form.adjust.decisions.length)){const p=decisionProblem(form.adjust,suggestions);if(p)throw Error(p);body.adjust=adjustPayload(form.adjust);}
  return body;
 }
 async function save(){if(!canEdit||locked||stale)return;let body;try{body=parts();if(!Object.keys(body).length)throw Error(savedDraft?'没有可提交的内容':'内容没有变化');}catch(e:Any){E(e.message);return;}S(true);try{if(await onAction('submitHrbpReview',{id:a.id,source:base,...body},false))D(false);}finally{S(false);}}
 async function saveDraft(){if(locked||stale)return;S(true);try{if(await onAction('saveMonthlyFormDraft',{id:a.id,kind:'hrbp',source:formSource,editSource:editBase,form:{tasks:[],values:form.values,comment:form.comment,review:{source:base,okr:form.okr,adjust:form.adjust.rows,decisions:form.adjust.decisions}}},false))D(false);}finally{S(false);}}
 const steps:[string,string,boolean][]=[['work-task-'+a.id,'工作任务得分 · '+(okrScore===null?(a.workSheet?'待上级评分':a.externalOkr?'待来源评分':'待填写'):okrScore+' 分'),okrScore!==null],['quality-score-'+a.id,'综合素质 · '+(noQuality?'本方案不需HRBP评分':qualityDone?'已评分':submitted?'待评分':'待员工提交自评'),qualityDone||noQuality]];
 if(adjustVisible)steps.push(['score-adjust-'+a.id,'加减分 · '+(pendingIds.size&&live?pendingIds.size+' 条建议待审核':a.scoreAdjust?.items?.length?'已填写':'无'),!pendingIds.size]);
 return <div className="monthly-sheet-form hrbp-review">
  <nav className="hrbp-review-steps" aria-label="考评内容">{steps.map(([id,label,done],n)=><a key={id} href={'#'+id} className={done?'is-done':''}>{done?<CheckCircle2 size={15}/>:<i>{n+1}</i>}{label}</a>)}</nav>
  {draft&&!savedDraft&&live&&<p className="sheet-warning">原草稿对应的绩效内容已更新，当前显示最新记录，请重新核对。</p>}
  {dirty&&stale&&<div className="sheet-warning" role="alert">这张考评表已有更新，当前填写仍保留。<button type="button" onClick={()=>{if(window.confirm('确定载入最新记录并放弃当前未保存的修改吗？'))reset();}}>载入最新记录</button></div>}
  <section className="sheet-section" id={'work-task-'+a.id}><div className="sheet-section-title"><div><h4>1 工作任务得分</h4><p>{a.externalOkr?'得分由多维表格同步，管理员确认后生效。':a.workSheet?'按下方工作任务考核表计分，由上级逐项评分。':'直接填写0—100分；也可以在下方填写或导入工作任务考核表，由上级评分。两种方式只用一种。'}</p></div><span>{okrScore===null?'未评':okrScore+' / 100'}</span></div>
   {okrDirect&&<div className="form-grid"><label className="sheet-field">工作任务得分（0—100）<input aria-label="工作任务得分（0—100）" type="number" min={0} max={100} step={0.01} value={form.okr.score} disabled={!okrEdit||locked} onChange={e=>update({okr:{...form.okr,score:num(e.target.value)}})}/></label><label className="sheet-field">评分说明（选填）<input aria-label="工作任务评分说明" maxLength={3000} value={form.okr.comment} disabled={!okrEdit||locked} onChange={e=>update({okr:{...form.okr,comment:e.target.value}})}/></label></div>}
  </section>
  {a.externalOkr?<ExternalOkrEntry data={data} a={a} onAction={onAction} busy={busy}/>:<WorkSheetSection key={'sheet-'+a.id} data={data} a={a} kind="hrbp" onAction={onAction} busy={busy}/>}
  <section className="sheet-section quality-scoring" id={'quality-score-'+a.id}><div className="sheet-section-title"><div><h4>2 综合素质 · 六项评分</h4><p>{submitted||!live?'参考员工自评分、已填事项与评分标准，独立填写0—10分。':'员工提交自评后开放评分；工作任务得分和加减分可以先填。'}</p></div><span>评分 {filled}/6</span></div>
   <div className="sheet-table-scroll"><table className="sheet-table quality-sheet-table has-self-review review-quality"><thead><tr><th scope="col">综合素质与评分标准</th><th scope="col">员工自评（参考）</th><th scope="col">自评原因（当月事例）</th><th scope="col">HRBP评分</th></tr></thead><tbody>{FORM_TEMPLATE.quality.map((i:Any)=><tr key={i.key}><th scope="row"><b>{i.name}</b><small>权重 {i.weight}%</small><p>{i.standard}</p></th><td data-label="员工自评（参考）"><b className="quality-self-reference">{show(a.qualitySelfEvaluation?.values?.[i.key])}<small> / 10</small></b></td><td data-label="自评原因（当月事例）"><p className="sheet-text">{a.qualityCases?.[i.key]||(qualitySelfItemComplete(a.qualitySelfEvaluation?.values?.[i.key],'')?'该分数段无需填写事项说明':'尚未填写')}</p></td><td data-label="HRBP评分"><label className="sheet-field">{i.name}HRBP评分<input aria-label={i.name+'HRBP评分'} type="number" min={0} max={10} step={0.1} value={form.values?.[i.key]??''} disabled={!qualityEdit||locked} onChange={e=>{const v=num(e.target.value);update((f:Any)=>({values:{...f.values,[i.key]:v}}));}}/></label></td></tr>)}</tbody></table></div>
   <label className="sheet-field sheet-overall-comment">综合素质评分说明<textarea aria-label="综合素质评分说明" maxLength={3000} value={form.comment||''} disabled={!qualityEdit||locked} onChange={e=>update({comment:e.target.value})}/></label></section>
  {adjustVisible&&<section className="sheet-section adjust-section" id={'score-adjust-'+a.id}><div className="sheet-section-title"><div><h4>3 加分项与减分项</h4><p>在绩效总分基础上直接加减。部门负责人可以建议，采纳后才计入总分。</p></div></div>
   {adjustEdit?<AdjustFields value={form.adjust} suggestions={suggestions} disabled={locked} onChange={(adjust:Any)=>update({adjust})}/>:<AdjustList items={a.scoreAdjust?.items}/>}</section>}
  {error&&<p className="notice-inline is-error" role="alert">{error}</p>}
  {canEdit&&<div className="sheet-save-bar"><div aria-live="polite"><b>{dirty?'有尚未保存的修改':savedDraft?'草稿已保存':'当前填写内容'}</b><small>{savedDraft?'草稿保存于 '+date(savedDraft.updatedAt)+'，尚未计入评分。':'填好的部分会一起保存，没填的部分可以以后再补。'}</small></div><div>{submitted&&<button type="button" disabled={locked||stale} onClick={saveDraft}><Save size={16}/>保存草稿</button>}<button type="button" className="primary" disabled={locked||stale} onClick={save}><Send size={16}/>{saving?'处理中…':'提交绩效考评'}</button></div></div>}
 </div>;
}
