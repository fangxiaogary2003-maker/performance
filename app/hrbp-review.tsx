'use client';
import React,{useEffect,useState} from 'react';
import {currentAssessment} from '../lib/assessment-eligibility.mjs';
import {monthlyFormSource,monthlyFormValues,monthlyFormEditSource} from '../lib/monthly-form.mjs';
import {hrbpReviewSource} from '../lib/hrbp-review.mjs';
import {qualityEvaluationComplete} from '../lib/quality-review.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete} from '../lib/quality-self-review.mjs';
import {effectiveOkr} from '../lib/external-okr.mjs';
import {ExternalOkrEntry} from './external-okr-entry';
import {WorkSheetSection} from './work-sheet';
import {isQuarter} from '../lib/assess-kind.mjs';
import {talentDone,talentProblem,qualityName} from '../lib/quarter-items.mjs';
import {rulesFor} from '../lib/score-adjust.mjs';
import {TalentScores,ProfitSection,RedLineList,talentFilled} from './quarter-score';
import {ScoreCheck,useScoreCheck} from './score-check';
import {AdjustFields,AdjustList,adjustPayload,decisionProblem} from './score-adjust';
import {QualityScores,ReviewNotices,ReviewSaveBar,ReviewSteps,filledQuality,numeric as num,qualityProblem,same,useReviewDirty} from './review-parts';
type Any=any;
const rowsOf=(items:Any[])=>(items||[]).map(({kind,points,reason,ruleId,rule,zero,suggestionId,suggestedBy}:Any)=>({kind,points:points??'',reason,ruleId,rule,zero,...(suggestionId?{suggestionId,suggestedBy}:{})}));
// 归属人员绩效考评：工作任务得分、综合素质、加减分在一张表里填写，一次保存。填好的部分先保存，没填的部分以后再补。
export function HrbpReviewSheet({data,a,onAction,busy}:Any){
 const ctx={pilotWorkspace:data.pilot,tasks:data.tasks},source=hrbpReviewSource(ctx,a),formSource=monthlyFormSource(data,a,'hrbp'),editSource=monthlyFormEditSource(data,a,'hrbp',data.user.id),draft=a.monthlyFormDrafts?.hrbp?.actorId===data.user.id?a.monthlyFormDrafts.hrbp:null,savedDraft=draft?.source===formSource?draft:null;
 const quarter=isQuarter(a),rules=rulesFor(data.adjustRules?.rules||[],a),talentSaved=()=>({values:a.talentEvaluations?.hrbp?.values||{},comment:a.talentEvaluations?.hrbp?.comment||''});
 const suggestions=a.adjustSuggestions||[],pendingIds=new Set(suggestions.filter((x:Any)=>x.status==='pending').map((x:Any)=>x.id));
 const saved=()=>{const q=monthlyFormValues(data,a,'hrbp') as Any;return {okr:{score:a.hrbpOkrEvaluation?.score??'',comment:a.hrbpOkrEvaluation?.comment||''},values:q.values,comment:q.comment,talent:talentSaved(),adjust:{rows:rowsOf(a.scoreAdjust?.items),decisions:[] as Any[]}};};
 const initial=()=>{const base=saved(),d=savedDraft?.form,r=d?.review;if(!d)return base;const out:Any={...base,values:d.values,comment:d.comment};if(r?.source===source){const decisions=r.decisions.filter((x:Any)=>pendingIds.has(x.id)),ok=(id:string)=>!pendingIds.has(id)&&suggestions.some((s:Any)=>s.id===id&&s.status==='approved')||decisions.some((x:Any)=>x.id===id&&x.approve);out.okr=r.okr;if(quarter&&r.talent)out.talent=r.talent;out.adjust={rows:r.adjust.filter((i:Any)=>!i.suggestionId||ok(i.suggestionId)).map((i:Any)=>i.suggestionId?((x:Any)=>({...i,suggestedBy:x?.actorName,...(x?.ruleId===i.ruleId?{rule:x?.rule,zero:x?.zero}:{})}))(suggestions.find((s:Any)=>s.id===i.suggestionId)):{kind:i.kind,points:i.points,reason:i.reason,ruleId:i.ruleId,...((x:Any)=>x?{rule:x.rule,zero:x.zero}:{})(a.scoreAdjust?.items?.find((x:Any)=>x.kind===i.kind&&x.ruleId===i.ruleId))}),decisions};}return out;};
 const [form,F]=useState<Any>(initial),[base,B]=useState(source),[editBase,EB]=useState(editSource),[dirty,D]=useState(false),[saving,S]=useState(false),[error,E]=useState(''),check=useScoreCheck();
 const reset=()=>{F(initial());B(source);EB(editSource);D(false);E('');};
 useEffect(()=>{if(!dirty)reset();},[source,editSource,draft?.updatedAt,dirty]);
 useReviewDirty(dirty,a.id);
 const update=(patch:Any)=>{F((f:Any)=>({...f,...(typeof patch==='function'?patch(f):patch)}));D(true);E('');};
 const live=currentAssessment(data,a)&&a.status==='active',submitted=a.monthlySubmission?.status==='submitted',locked=busy||saving,stale=base!==source||editBase!==editSource;
 const okrDirect=!a.externalOkr&&!a.workSheet,okrEdit=live&&okrDirect&&(!a.reassessmentHistory?.length||submitted),qualityEdit=live&&submitted&&(!qualitySelfReviewRequired(a)||qualitySelfReviewComplete(a)),adjustEdit=live&&!!a.scoreAdjustAccess?.canEdit,canEdit=okrEdit||qualityEdit||adjustEdit;
 const okr=effectiveOkr(a),okrScore=okr.score,qualityDone=qualityEvaluationComplete(a.qualityEvaluations?.hrbp),noQuality=a.preview?.weights?.hrQuality===0,filled=filledQuality(form.values);
 const adjustVisible=a.status==='active'?!!a.scoreAdjustAccess:!!a.calculationSnapshot?.adjust;
 // 只提交有变化的部分；填了一半的部分提示补齐，不影响存草稿。
 function parts(){
  const now=saved(),body:Any={};
  if(okrEdit&&!same(form.okr,now.okr)){if(typeof form.okr.score!=='number'||form.okr.score<0||form.okr.score>100)throw Error('工作任务得分请填写0—100分');body.okr=form.okr;}
  if(qualityEdit&&(!same(form.values,now.values)||form.comment!==now.comment)&&(filled||form.comment.trim()||qualityDone)){const p=qualityProblem(form.values,form.comment,qualityName(a));if(p)throw Error(p);body.quality={values:form.values,comment:form.comment};}
  if(quarter&&qualityEdit&&!noQuality&&!same(form.talent,now.talent)&&(talentFilled(form.talent.values)||form.talent.comment.trim()||talentDone(a,'hrbp'))){const p=talentProblem(form.talent.values,form.talent.comment);if(p)throw Error(p);body.talent=form.talent;}
  if(adjustEdit&&(!same(rowsOf(form.adjust.rows),now.adjust.rows)||form.adjust.decisions.length)){const p=decisionProblem(form.adjust,suggestions);if(p)throw Error(p);body.adjust=adjustPayload(form.adjust,rules,a);}
  return body;
 }
 // 可以单独提交的部分（例如先审核加减分）；没评完的不会混进去。
 const partial=()=>{try{return Object.keys(parts()).length>0;}catch{return false;}};
 async function save(part=false){if(!canEdit||locked||stale)return;if(!part&&!check.run())return;let body;try{body=parts();if(!Object.keys(body).length)throw Error(savedDraft?'没有可提交的内容':'内容没有变化');}catch(e:Any){E(e.message);return;}if(body.adjust?.items.some((i:Any)=>i.zero)&&!a.scoreAdjust?.items?.some((i:Any)=>i.zero)&&!window.confirm(`确认判定 ${a.employeeName} 本期绩效不合规？保存后总分为 0 分，不论其他得分和加分。结果发布前可以修改。`))return;S(true);try{if(await onAction('submitHrbpReview',{id:a.id,source:base,...body},false)){D(false);check.done();}}finally{S(false);}}
 async function saveDraft(){if(locked||stale)return;S(true);try{if(await onAction('saveMonthlyFormDraft',{id:a.id,kind:'hrbp',source:formSource,editSource:editBase,form:{tasks:[],values:form.values,comment:form.comment,review:{source:base,okr:form.okr,...(quarter?{talent:form.talent}:{}),adjust:form.adjust.rows,decisions:form.adjust.decisions}}},false))D(false);}finally{S(false);}}
 const steps:[string,string,boolean][]=[['work-task-'+a.id,'工作任务得分 · '+(okrScore===null?(a.workSheet?'待上级评分':a.externalOkr?'待来源评分':'待填写'):okrScore+' 分'),okrScore!==null],['quality-score-'+a.id,qualityName(a)+' · '+(noQuality?'本方案不需HRBP评分':qualityDone?'已评分':submitted?'待评分':(a.setupGate?'待确认考评表':'待员工提交自评')),qualityDone||noQuality]];
 if(quarter&&!noQuality)steps.push(['quarter-score-'+a.id,'人才建设 · '+(talentDone(a,'hrbp')?'已评分':submitted?'待评分':(a.setupGate?'待确认考评表':'待员工提交自评')),talentDone(a,'hrbp')]);
 if(adjustVisible)steps.push(['score-adjust-'+a.id,'加减分 · '+(pendingIds.size&&live?pendingIds.size+' 条建议待审批':a.scoreAdjust?.items?.some((i:Any)=>i.zero)?'违规判 0 分':a.scoreAdjust?.items?.length?'已填写':'无'),!pendingIds.size]);
 return <ScoreCheck check={check} title={a.employeeName+' · 绩效考评表'} onPartial={check.open&&partial()?()=>save(true):null}><div className="monthly-sheet-form hrbp-review">
  <ReviewSteps steps={steps}/>
  {a.selfScoreConfirm&&<p className="subtle">本人已按授权直接打分，{a.selfScoreConfirm.byName}已{a.selfScoreConfirm.changed?'修改 '+a.selfScoreConfirm.changed+' 处并确认':'确认，未作修改'}。</p>}
  <ReviewNotices draftStale={draft&&!savedDraft&&live} stale={dirty&&stale} onReload={reset}/>
  <section className="sheet-section" id={'work-task-'+a.id}><div className="sheet-section-title"><div><h4>1 工作任务得分</h4><p>{a.externalOkr?'得分由多维表格同步，管理员确认后生效。':a.workSheet?'按下方工作任务考核表计分，由上级逐项评分。':a.directScore?'考评表维护中已选择直接填分，请在这里填写0—100分。':'直接填写0—100分；也可以在下方填写或导入工作任务考核表，由上级评分。两种方式只用一种。'}</p></div><span>{okrScore===null?'未评':okrScore+' / 100'}</span></div>
   {okrDirect&&<div className="form-grid" data-score="工作任务得分"><label className="sheet-field">工作任务得分（0—100）<input aria-label="工作任务得分（0—100）" required placeholder="0-100" type="number" min={0} max={100} step={0.01} value={form.okr.score} disabled={!okrEdit||locked} onChange={e=>update({okr:{...form.okr,score:num(e.target.value)}})}/></label><label className="sheet-field">评分说明（选填）<input aria-label="工作任务评分说明" maxLength={3000} value={form.okr.comment} disabled={!okrEdit||locked} onChange={e=>update({okr:{...form.okr,comment:e.target.value}})}/></label></div>}
  </section>
  {a.externalOkr?<ExternalOkrEntry data={data} a={a} onAction={onAction} busy={busy}/>:!a.directScore&&<WorkSheetSection key={'sheet-'+a.id} data={data} a={a} kind="hrbp" onAction={onAction} busy={busy}/>}
  <QualityScores a={a} no={2} required={!noQuality} who="HRBP" values={form.values} comment={form.comment} disabled={!qualityEdit||locked} hint={submitted||!live?'参考员工自评分、已填事项与评分标准，独立填写0—10分。':'员工提交自评后开放评分；工作任务得分和加减分可以先填。'} onValue={(k:string,v:Any)=>update((f:Any)=>({values:{...f.values,[k]:v}}))} onComment={(comment:string)=>update({comment})}/>
  {quarter&&<>{!noQuality&&<TalentScores a={a} who="HRBP" value={form.talent} done={talentDone(a,'hrbp')} disabled={!qualityEdit||locked} hint={submitted||!live?'对照标准逐项填写0—10分，与直属上级评分按比例合成。':'员工提交自评后开放评分。'} onChange={(talent:Any)=>update({talent})}/>}<ProfitSection a={a}/></>}
  {adjustVisible&&<section className="sheet-section adjust-section" id={'score-adjust-'+a.id}><div className="sheet-section-title"><div><h4>{quarter?5:3} 加分项与减分项</h4><p>在绩效总分基础上加减。可以直接填写；部门负责人的建议在上级评分完成后审批，采纳后才计入总分；规则在“考评表维护”中修改。{quarter&&'触碰季度考核红线项的，请新增减分项并选择对应红线，总分判 0 分。'}</p></div></div>{quarter&&<RedLineList rules={rules} a={a}/>}
   {adjustEdit?<AdjustFields a={a} rules={rules} value={form.adjust} suggestions={suggestions} disabled={locked} onChange={(adjust:Any)=>update({adjust})}/>:<AdjustList items={a.scoreAdjust?.items}/>}</section>}
  {error&&<p className="notice-inline is-error" role="alert">{error}</p>}
  {canEdit&&<ReviewSaveBar dirty={dirty} savedDraft={savedDraft} saving={saving} disabled={locked||stale} onDraft={submitted?saveDraft:null} onSubmit={()=>save()} hint="提交时会检查是否全部评完，没评完的会亮色标出。"/>}
 </div></ScoreCheck>;
}
