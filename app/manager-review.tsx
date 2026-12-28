'use client';
import React,{useEffect,useState} from 'react';
import {currentAssessment} from '../lib/assessment-eligibility.mjs';
import {monthlyFormSource,monthlyFormValues,monthlyFormEditSource} from '../lib/monthly-form.mjs';
import {quarterForForm} from '../lib/manager-review.mjs';
import {MANAGER_ITEMS,quarterLabel,quarterMonths} from '../lib/quarter-review.mjs';
import {qualityEvaluationComplete} from '../lib/quality-review.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete} from '../lib/quality-self-review.mjs';
import {sheetActive,workSheetScore,noteRequired} from '../lib/work-sheet.mjs';
import {effectiveOkr} from '../lib/external-okr.mjs';
import {normalizeAdjust} from '../lib/score-adjust.mjs';
import {WorkSheetScoringSection} from './work-sheet';
import {AdjustList,SuggestionList,SuggestFields} from './score-adjust';
import {QuarterScoreFields} from './quarter-score';
import {QualityScores,ReviewNotices,ReviewSaveBar,ReviewSteps,filledQuality,qualityProblem,same,useReviewDirty} from './review-parts';
type Any=any;
const suggested=(rows:Any[],label:string)=>{try{return normalizeAdjust(rows);}catch(e:Any){throw Error(label+e.message);}};
// 下属绩效考评：一个下属的工作任务、综合素质、加减分建议和季度考核在一张表里填写，一次提交。
export function ManagerReviewSheet({data,a,onAction,busy}:Any){
 const source=monthlyFormSource(data,a,'manager'),editSource=monthlyFormEditSource(data,a,'manager'),draft=a.monthlyFormDrafts?.manager?.actorId===data.user.id?a.monthlyFormDrafts.manager:null,savedDraft=draft?.source===source?draft:null,q=quarterForForm(data,a);
 const quarterSaved=()=>({scores:Object.fromEntries(MANAGER_ITEMS.map((i:Any)=>[i.key,q?.manager?.scores?.[i.key]??''])),notes:Object.fromEntries(MANAGER_ITEMS.map((i:Any)=>[i.key,q?.manager?.notes?.[i.key]||'']))});
 const saved=()=>{const v=monthlyFormValues(data,a,'manager') as Any;return {rating:{values:v.values,comment:v.comment,...(v.work?{work:v.work}:{})},suggestions:[] as Any[],quarter:quarterSaved(),quarterSuggestions:[] as Any[]};};
 const initial=()=>{const base=saved(),d=savedDraft?.form,r=d?.review;if(!d)return base;const mine=r?.quarter&&q&&r.quarter.id===q.id&&(r.quarter.expected??null)===(q.manager?.at??null);return {rating:{values:d.values,comment:d.comment,...(d.work?{work:d.work}:{})},suggestions:r?.suggestions||[],quarter:mine?{scores:r.quarter.scores,notes:r.quarter.notes}:base.quarter,quarterSuggestions:mine?r.quarter.suggestions||[]:[]};};
 const quarterKey=(q?.id||'')+':'+(q?.manager?.at||''),[form,F]=useState<Any>(initial),[base,B]=useState(source),[editBase,EB]=useState(editSource),[quarterBase,QB]=useState(quarterKey),[dirty,D]=useState(false),[saving,S]=useState(false),[error,E]=useState('');
 const reset=()=>{F(initial());B(source);EB(editSource);QB(quarterKey);D(false);E('');};
 useEffect(()=>{if(!dirty)reset();},[source,editSource,quarterKey,draft?.updatedAt,dirty]);useReviewDirty(dirty,a.id);
 const update=(fn:Any)=>{F((f:Any)=>({...f,...fn(f)}));D(true);E('');},rating=(fn:Any)=>update((f:Any)=>({rating:{...f.rating,...fn(f.rating)}}));
 const live=currentAssessment(data,a)&&a.status==='active',submitted=a.monthlySubmission?.status==='submitted',locked=busy||saving,stale=base!==source||editBase!==editSource||quarterBase!==quarterKey;
 const sheet=sheetActive(a),rateEdit=live&&submitted&&(!qualitySelfReviewRequired(a)||qualitySelfReviewComplete(a)),suggestEdit=live&&!!a.scoreAdjustAccess?.canSuggest,quarterEdit=!!q?.canScore,canEdit=rateEdit||suggestEdit||quarterEdit;
 const okr=effectiveOkr(a).score,sheetDone=sheet&&workSheetScore(a.workSheet)!==null,qualityDone=qualityEvaluationComplete(a.qualityEvaluations?.manager),adjustVisible=a.status==='active'?!!a.scoreAdjustAccess&&a.employeeId!==data.user.id:!!a.calculationSnapshot?.adjust,waiting=(a.adjustSuggestions||[]).filter((x:Any)=>x.status==='pending').length;
 // 只提交有变化的部分。工作任务和综合素质一起评完；加减分建议、季度考核可以单独提交。
 function parts(){
  const now=saved(),body:Any={},r=form.rating;
  if(rateEdit&&!same(r,now.rating)){
   for(const [n,row] of (r.work||[]).entries()){if([row.timeliness,row.quality].some((v:Any)=>typeof v!=='number'||v<0||v>10))throw Error('工作任务请评完全部任务，每项0—10分：第'+(n+1)+'项还没评完。还没评完可以先保存草稿');if(noteRequired(row.timeliness,row.quality)&&!row.comment.trim())throw Error('工作任务第'+(n+1)+'项：评分大于9分或小于7.5分，请填写上级评语');}
   const p=qualityProblem(r.values,r.comment);if(p)throw Error(p);body.rating=r;
  }
  if(suggestEdit&&form.suggestions.length)body.suggestions=suggested(form.suggestions,'加减分建议');
  if(quarterEdit){const x:Any={id:q.id,expected:q.manager?.at??null};
   if(!same(form.quarter,now.quarter)){const bad=MANAGER_ITEMS.filter((i:Any)=>{const v=form.quarter.scores[i.key];return typeof v!=='number'||v<0||v>10||!form.quarter.notes[i.key]?.trim();});if(bad.length)throw Error('季度考核请填写0—10分和评分依据：'+bad.map((i:Any)=>i.name).join('、'));Object.assign(x,form.quarter);}
   if(q.canSuggest&&form.quarterSuggestions.length)x.suggestions=suggested(form.quarterSuggestions,'季度加减分建议');
   if(x.scores||x.suggestions)body.quarter=x;}
  return body;
 }
 async function save(){if(!canEdit||locked||stale)return;let body;try{body=parts();if(!Object.keys(body).length)throw Error('内容没有变化');}catch(e:Any){E(e.message);return;}S(true);try{if(await onAction('submitManagerReview',{id:a.id,source:base,...body},false))D(false);}finally{S(false);}}
 async function saveDraft(){if(locked||stale)return;S(true);try{if(await onAction('saveMonthlyFormDraft',{id:a.id,kind:'manager',source:base,editSource:editBase,form:{tasks:[],...form.rating,review:{suggestions:form.suggestions,...(quarterEdit?{quarter:{id:q.id,expected:q.manager?.at??null,...form.quarter,suggestions:form.quarterSuggestions}}:{})}}},false))D(false);}finally{S(false);}}
 const steps:Any[]=[['work-task-'+a.id,'工作任务 · '+(sheet?(sheetDone?okr+' 分':submitted?'待评分':'待员工提交自评'):okr===null?'由HRBP录入':okr+' 分'),sheet?sheetDone:okr!==null],['quality-score-'+a.id,'综合素质 · '+(qualityDone?'已评分':submitted?'待评分':'待员工提交自评'),qualityDone]];
 if(adjustVisible)steps.push(['score-adjust-'+a.id,'加减分建议 · '+(waiting?waiting+' 条待HRBP审核':a.adjustSuggestions?.length?'已处理':'选填'),true]);
 if(q)steps.push(['quarter-score-'+a.id,'季度考核 · '+(q.status==='published'?'已发布':q.manager?'已评分':'待评分'),!!q.manager]);
 return <div className="monthly-sheet-form hrbp-review">
  <ReviewSteps steps={steps}/>
  <ReviewNotices draftStale={draft&&!savedDraft&&live} stale={dirty&&stale} onReload={reset}/>
  <div id={'work-task-'+a.id}>{sheet?<WorkSheetScoringSection no="1 " a={a} work={form.rating.work} disabled={!rateEdit||locked} setRow={(id:string,k:string,v:Any)=>rating((r:Any)=>({work:r.work.map((x:Any)=>x.id===id?{...x,[k]:v}:x)}))}/>:<section className="sheet-section"><div className="sheet-section-title"><div><h4>1 工作任务</h4><p>{a.externalOkr?'得分由多维表格同步，无需上级评分。':'员工没有提交工作任务考核表，得分由HRBP直接录入，无需上级评分。'}</p></div><span>{okr===null?'待录入':okr+' / 100'}</span></div></section>}</div>
  <QualityScores a={a} no={2} who="主管" values={form.rating.values} comment={form.rating.comment} disabled={!rateEdit||locked} hint={submitted||!live?'参考员工自评分、已填事项与评分标准，独立填写0—10分。':'员工提交自评后开放评分。'} onValue={(k:string,v:Any)=>rating((r:Any)=>({values:{...r.values,[k]:v}}))} onComment={(comment:string)=>rating(()=>({comment}))}/>
  {adjustVisible&&<section className="sheet-section adjust-section" id={'score-adjust-'+a.id}><div className="sheet-section-title"><div><h4>3 加减分建议（选填）</h4><p>在绩效总分基础上建议加分或减分，HRBP 审核采纳后计入总分。</p></div></div>
   {a.scoreAdjust?.items?.length>0&&<><h5>已计入总分</h5><AdjustList items={a.scoreAdjust.items}/></>}
   {a.adjustSuggestions?.length>0&&<><h5>建议记录</h5><SuggestionList suggestions={a.adjustSuggestions} items={a.scoreAdjust?.items} userId={data.user.id} busy={locked} onWithdraw={live?(s:Any)=>onAction('withdrawScoreSuggestion',{id:a.id,suggestionId:s.id},false):null}/></>}
   {suggestEdit?<SuggestFields rows={form.suggestions} disabled={locked} name={a.employeeName} onChange={(suggestions:Any)=>update(()=>({suggestions}))}/>:live&&a.hrbpId===data.user.id&&<p className="subtle">你同时是该员工的HRBP，请在“HRBP考评”中直接填写加减分。</p>}</section>}
  {q&&<section className="sheet-section" id={'quarter-score-'+a.id}><div className="sheet-section-title"><div><h4>{adjustVisible?4:3} {quarterLabel(q.quarter)}考核</h4><p>按 {quarterMonths(q.quarter).map((m:string)=>Number(m.slice(5))).join('、')} 月的整体表现评分，结果单独计算，不影响本月绩效。公司季度利润由管理员录入，跨部门由指定评分人评价。</p></div><span>{q.status==='published'?'已发布':q.manager?'已评分':'待评分'}</span></div>
   <QuarterScoreFields scores={form.quarter.scores} notes={form.quarter.notes} disabled={!quarterEdit||locked} onChange={(quarter:Any)=>update(()=>({quarter}))}/>
   {(q.canSuggest||q.suggestions?.length>0)&&<div className="adjust-section"><h5>季度加减分建议（选填）</h5><SuggestionList suggestions={q.suggestions} items={q.adjust?.items} userId={data.user.id} busy={locked} onWithdraw={q.canSuggest?(s:Any)=>onAction('withdrawQuarterSuggestion',{id:q.id,suggestionId:s.id},false):null}/>{q.canSuggest&&<SuggestFields prefix="季度" rows={form.quarterSuggestions} disabled={locked} name={a.employeeName} onChange={(quarterSuggestions:Any)=>update(()=>({quarterSuggestions}))}/>}</div>}</section>}
  {error&&<p className="notice-inline is-error" role="alert">{error}</p>}
  {canEdit&&<ReviewSaveBar dirty={dirty} savedDraft={savedDraft} saving={saving} disabled={locked||stale} onDraft={rateEdit?saveDraft:null} onSubmit={save} hint={rateEdit?'工作任务和综合素质须一起评完；加减分建议选填。':'本次可填写的部分提交后立即生效。'}/>}
 </div>;
}
