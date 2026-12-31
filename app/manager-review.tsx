'use client';
import {isHrbpOf} from '../lib/hrbp-of.mjs';
import React,{useEffect,useState} from 'react';
import {currentAssessment} from '../lib/assessment-eligibility.mjs';
import {monthlyFormSource,monthlyFormValues,monthlyFormEditSource} from '../lib/monthly-form.mjs';
import {talentDone,talentProblem,qualityName} from '../lib/quarter-items.mjs';
import {isQuarter} from '../lib/assess-kind.mjs';
import {qualityEvaluationComplete} from '../lib/quality-review.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete} from '../lib/quality-self-review.mjs';
import {sheetActive,sheetReady,workSheetScore,noteRequired,workValueScores} from '../lib/work-sheet.mjs';
import {selfScoredRating} from '../lib/self-scoring.mjs';
import {effectiveOkr} from '../lib/external-okr.mjs';
import {normalizeAdjust,rulesFor} from '../lib/score-adjust.mjs';
import {WorkSheetScoringSection,WorkSheetSection} from './work-sheet';
import {AdjustList,SuggestionList,SuggestFields} from './score-adjust';
import {TalentScores,ProfitSection,RedLineList} from './quarter-score';
import {ScoreCheck,useScoreCheck} from './score-check';
import {QualityScores,ReviewNotices,ReviewSaveBar,ReviewSteps,filledQuality,qualityProblem,same,useReviewDirty} from './review-parts';
type Any=any;
const suggested=(rows:Any[],label:string,rules:Any)=>{try{return normalizeAdjust(rows,rules);}catch(e:Any){throw Error(label+e.message);}};
// 下属绩效考评：一个下属的工作任务、综合素质、加减分建议在一张表里填写，一次提交；季度考核再加人才建设。
export function ManagerReviewSheet({data,a,onAction,busy,next}:Any){
 const source=monthlyFormSource(data,a,'manager'),editSource=monthlyFormEditSource(data,a,'manager',data.user.id),draft=a.monthlyFormDrafts?.manager?.actorId===data.user.id?a.monthlyFormDrafts.manager:null,savedDraft=draft?.source===source?draft:null,quarter=isQuarter(a);
 const rules=rulesFor(data.adjustRules?.rules||[],a),talentSaved=()=>({values:a.talentEvaluations?.manager?.values||{},comment:a.talentEvaluations?.manager?.comment||''});
 const saved=()=>{const v=monthlyFormValues(data,a,'manager') as Any;return {rating:{values:v.values,comment:v.comment,...(v.work?{work:v.work}:{})},suggestions:[] as Any[],talent:talentSaved()};};
 const prefill=selfScoredRating(a);
 const initial=()=>{const base=saved(),d=savedDraft?.form,r=d?.review;if(!d)return prefill?{...base,rating:{...base.rating,...prefill}}:base;return {rating:{values:d.values,comment:d.comment,...(d.work?{work:d.work}:{})},suggestions:r?.suggestions||[],talent:quarter&&r?.talent?r.talent:base.talent};};
 const [form,F]=useState<Any>(initial),[base,B]=useState(source),[editBase,EB]=useState(editSource),[dirty,D]=useState(false),[saving,S]=useState(false),[error,E]=useState(''),check=useScoreCheck();
 const reset=()=>{F(initial());B(source);EB(editSource);D(false);E('');};
 useEffect(()=>{if(!dirty)reset();},[source,editSource,draft?.updatedAt,dirty,!!prefill]);useReviewDirty(dirty,a.id);
 const update=(fn:Any)=>{F((f:Any)=>({...f,...fn(f)}));D(true);E('');},rating=(fn:Any)=>update((f:Any)=>({rating:{...f.rating,...fn(f.rating)}}));
 const live=currentAssessment(data,a)&&a.status==='active',submitted=a.monthlySubmission?.status==='submitted',locked=busy||saving,stale=base!==source||editBase!==editSource;
 const sheet=sheetReady(a),canPlan=live&&a.workSheetAccess?.managerProblem===null,unfilled=sheetActive(a)&&!sheet,rateEdit=live&&submitted&&(!qualitySelfReviewRequired(a)||qualitySelfReviewComplete(a)),suggestEdit=live&&!!a.scoreAdjustAccess?.canSuggest,canEdit=rateEdit||suggestEdit;
 const okr=effectiveOkr(a).score,sheetDone=sheet&&workSheetScore(a.workSheet)!==null,qualityDone=qualityEvaluationComplete(a.qualityEvaluations?.manager),adjustVisible=a.status==='active'?!!a.scoreAdjustAccess&&a.employeeId!==data.user.id:!!a.calculationSnapshot?.adjust,waiting=(a.adjustSuggestions||[]).filter((x:Any)=>x.status==='pending').length;
 // 只提交有变化的部分。工作任务和综合素质一起评完；加减分建议可以单独提交。
 function parts(){
  const now=saved(),body:Any={},r=form.rating;
  if(rateEdit&&!same(r,now.rating)){
   for(const [n,row] of (r.work||[]).entries()){if(workValueScores(row).some((v:Any)=>typeof v!=='number'||v<0||v>10))throw Error('工作任务请评完全部任务，每项0—10分：第'+(n+1)+'项还没评完。还没评完可以先保存草稿');if(noteRequired(...workValueScores(row))&&!row.comment.trim())throw Error('工作任务第'+(n+1)+'项：评分在9分及以上或小于7.5分，请填写上级评语');}
   const p=qualityProblem(r.values,r.comment,qualityName(a));if(p)throw Error(p);body.rating=r;
  }
  if(suggestEdit&&form.suggestions.length)body.suggestions=suggested(form.suggestions,'加减分建议',rules);
  if(rateEdit&&quarter&&(body.rating||!same(form.talent,now.talent))){const t=form.talent,p=talentProblem(t.values,t.comment);if(p)throw Error(p);if(!same(t,now.talent))body.talent=t;}
  return body;
 }
 // 可以单独提交的部分（例如只提加减分建议）；没评完的不会混进去。
 const partial=()=>{try{return Object.keys(parts()).length>0;}catch{return false;}};
 async function save(part=false){if(!canEdit||locked||stale)return;if(!part&&!check.run())return;let body;try{body=parts();if(!Object.keys(body).length)throw Error('内容没有变化');}catch(e:Any){E(e.message);return;}S(true);try{if(await onAction('submitManagerReview',{id:a.id,source:base,...body},false)){D(false);check.done();}}finally{S(false);}}
 async function saveDraft(){if(locked||stale)return;S(true);try{if(await onAction('saveMonthlyFormDraft',{id:a.id,kind:'manager',source:base,editSource:editBase,form:{tasks:[],...form.rating,review:{suggestions:form.suggestions,...(quarter?{talent:form.talent}:{})}}},false))D(false);}finally{S(false);}}
 const taskCount=form.rating.work?form.rating.work.filter((r:Any)=>workValueScores(r).every((v:Any)=>typeof v==='number')).length+'/'+form.rating.work.length:'',talentCount=Object.values(form.talent.values||{}).filter((v:Any)=>typeof v==='number').length;
 const finished=canEdit&&rateEdit&&qualityDone&&(!sheet||sheetDone)&&(!quarter||talentDone(a))&&!dirty&&!savedDraft&&!form.suggestions.length&&next?next:null;
 const full=(text:string)=>{const [x,y]=text.split('/');return x===y;},filling=(text:string)=>full(text)?'已填满，待提交':'已填 '+text+' 项',qualityCount=filledQuality(form.rating.values)+'/6';
 const steps:Any[]=[['work-task-'+a.id,'工作任务 · '+(sheet?(sheetDone?okr+' 分':submitted?filling(taskCount):(a.setupGate?'待HRBP确认考评表':'待员工提交自评')):unfilled?'待员工填写':okr===null?(canPlan?'可录入任务':'由HRBP录入'):okr+' 分'),sheet?sheetDone:okr!==null,sheet&&rateEdit&&!full(taskCount)],['quality-score-'+a.id,qualityName(a)+' · '+(qualityDone?'已评分':submitted?filling(qualityCount):(a.setupGate?'待HRBP确认考评表':'待员工提交自评')),qualityDone,rateEdit&&!full(qualityCount)]];
 if(adjustVisible)steps.push(['score-adjust-'+a.id,'加减分建议 · '+(waiting?waiting+' 条待HRBP审批':a.adjustSuggestions?.length?'已处理':'选填'),!!a.adjustSuggestions?.length&&!waiting]);
 if(quarter)steps.splice(2,0,['quarter-score-'+a.id,'人才建设 · '+(talentDone(a)?'已评分':submitted?filling(talentCount+'/3'):(a.setupGate?'待HRBP确认考评表':'待员工提交自评')),talentDone(a),rateEdit&&talentCount<3]);
 return <ScoreCheck check={check} title={a.employeeName+' · 绩效考评表'} onPartial={check.open&&partial()?()=>save(true):null}><div className="monthly-sheet-form hrbp-review">
  <ReviewSteps steps={steps}/>
  <ReviewNotices draftStale={draft&&!savedDraft&&live} stale={dirty&&stale} onReload={reset}/>
  {prefill&&rateEdit&&<div className="self-scored" role="status"><b>{a.employeeName} 已按授权直接打分</b><p>下面已带出下属本人的分数。同意就直接点“确认分数”；有不同意见，改分后再确认。{quarter&&'人才建设下属不打分，请你填写。'}</p></div>}
  <div id={'work-task-'+a.id}>{sheet&&(submitted||!canPlan)?<WorkSheetScoringSection no="1 " a={a} work={form.rating.work} disabled={!rateEdit||locked} setRow={(id:string,k:string,v:Any)=>rating((r:Any)=>({work:r.work.map((x:Any)=>x.id===id?{...x,[k]:v}:x)}))}/>:null}{canPlan&&!(sheet&&submitted)||unfilled?<WorkSheetSection data={data} a={a} kind="manager" onAction={onAction} busy={busy}/>:sheet?null:<section className="sheet-section"><div className="sheet-section-title"><div><h4>1 工作任务</h4><p>{a.externalOkr?'得分由多维表格同步，无需上级评分。':data.selfScoring&&live&&okr===null&&a.workSheetAccess&&!a.directScore?'还没有录入工作任务，由HRBP或下属本人录入。':'得分由HRBP直接填写，无需上级评分。'}</p></div><span>{okr===null?'待录入':okr+' / 100'}</span></div></section>}</div>
  <QualityScores a={a} no={2} who="主管" values={form.rating.values} comment={form.rating.comment} disabled={!rateEdit||locked} hint={prefill&&rateEdit?'已带出下属本人的打分，请对照已填事项和评分标准核对。':submitted||!live?'参考员工自评分、已填事项与评分标准，独立填写0—10分。':'员工提交自评后开放评分。'} onValue={(k:string,v:Any)=>rating((r:Any)=>({values:{...r.values,[k]:v}}))} onComment={(comment:string)=>rating(()=>({comment}))}/>
  {quarter&&<><TalentScores a={a} who="主管" value={form.talent} done={talentDone(a)} disabled={!rateEdit||locked} hint={submitted||!live?a.hrbpSelf?'对照标准逐项填写0—10分。':'对照标准逐项填写0—10分，HRBP另行评分，按比例合成。':'员工提交自评后开放评分。'} onChange={(talent:Any)=>update(()=>({talent}))}/><ProfitSection a={a}/></>}
  {adjustVisible&&<section className="sheet-section adjust-section" id={'score-adjust-'+a.id}><div className="sheet-section-title"><div><h4>{quarter?5:3} 加减分建议（选填）</h4><p>{a.hrbpSelf?'在绩效总分基础上加分或减分，提交后直接计入总分，不需HRBP审批。':'在绩效总分基础上建议加分或减分；你评分完成后由 HRBP 审批，同意后计入总分。'}{quarter&&'触碰季度考核红线项的，请建议减分并选择对应红线。'}</p></div></div>{quarter&&<RedLineList rules={rules} a={a}/>}
   {a.scoreAdjust?.items?.length>0&&<><h5>已计入总分</h5><AdjustList items={a.scoreAdjust.items}/></>}
   {a.adjustSuggestions?.length>0&&<><h5>建议记录</h5><SuggestionList suggestions={a.adjustSuggestions} items={a.scoreAdjust?.items} userId={data.user.id} busy={locked} direct={a.hrbpSelf} onWithdraw={live?(s:Any)=>onAction('withdrawScoreSuggestion',{id:a.id,suggestionId:s.id},false):null}/></>}
   {suggestEdit?<SuggestFields rules={rules} rows={form.suggestions} disabled={locked} name={a.employeeName} onChange={(suggestions:Any)=>update(()=>({suggestions}))}/>:live&&isHrbpOf(data.user,a)&&<p className="subtle">你同时是该员工的HRBP，请在“HRBP考评”中直接填写加减分。</p>}</section>}
  {error&&<p className="notice-inline is-error" role="alert">{error}</p>}
  {canEdit&&<ReviewSaveBar finished={check.open?null:finished} left={rateEdit?check.left:0} onNext={check.next} dirty={dirty} savedDraft={savedDraft} saving={saving} disabled={locked||stale} onDraft={rateEdit?saveDraft:null} onSubmit={()=>save()} submitLabel={a.selfScoring&&rateEdit?'确认分数，交HRBP':undefined} hint={rateEdit?(quarter?'工作任务、价值观和人才建设':'工作任务和综合素质')+'须一起评完；加减分建议选填。':'本次可填写的部分提交后立即生效。'}/>}
 </div></ScoreCheck>;
}
