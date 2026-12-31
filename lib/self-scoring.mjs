// 授权下属直接打分：CEO、品牌事业部总经理可以授权直接下属给自己打分。
// 下属提交的自评分直接作为考评分带给上级，上级确认或修改后生效，再交HRBP。授权记在下属的人员资料上，以后各期沿用，换了直属上级自动失效。
import {ensure} from './errors.mjs';
import {isTopLeader} from './top-leader.mjs';
import {FORM_TEMPLATE} from './form-engine.mjs';
import {staffCategory} from './employment-type.mjs';
import {sheetActive,sheetReady,sheetHasManagerScores,isKpi,isProduction,selfScores,managerScores,noteRequired,workValueScores} from './work-sheet.mjs';
import {isQuarter} from './assess-kind.mjs';
import {qualityItems,weightedScore} from './quarter-items.mjs';
import {roundTo} from './rounding.mjs';
export {isTopLeader};
const reports=(s,u)=>s.people.filter(p=>p.active&&p.managerId===u.id&&p.id!==u.id);
const problemOf=p=>staffCategory(p)==='production'?'产线员工，由上级评分':null;
const granted=(p,leaderId)=>!!p?.selfScoring&&p.selfScoring.by===leaderId;
export const selfScoringOf=(s,a)=>{
 if(a?.status!=='active'||a.employeeId===a.managerId)return null;const p=s.people.find(p=>p.id===a.employeeId);
 return p&&granted(p,a.managerId)&&!problemOf(p)&&isTopLeader(s.people.find(x=>x.id===a.managerId))?{by:p.selfScoring.by,byName:p.selfScoring.byName,at:p.selfScoring.at}:null;
};
export function selfScoringView(s,u){
 if(s.pilotWorkspace||!isTopLeader(u))return null;
 return {people:reports(s,u).map(p=>({id:p.id,name:p.name,dept:p.dept||'',position:p.position||'',on:granted(p,u.id)&&!problemOf(p),problem:problemOf(p)}))};
}
export function selfScoringMutate(s,u,action,b,at){
 if(action!=='setSelfScoring')return null;
 ensure(!s.pilotWorkspace&&isTopLeader(u),'仅CEO、品牌事业部总经理可以授权下属直接打分',403);ensure(typeof b.on==='boolean','请选择授权或取消授权');
 const ids=[...new Set(Array.isArray(b.ids)?b.ids:[])],mine=new Map(reports(s,u).map(p=>[p.id,p]));ensure(ids.length,'请选择下属');ensure(ids.every(id=>mine.has(id)),'只能授权自己的直接下属，请刷新后核对',403);
 for(const id of ids){const p=mine.get(id),problem=b.on&&problemOf(p);ensure(!problem,p.name+'：'+problem,409);if(b.on){if(!granted(p,u.id))p.selfScoring={by:u.id,byName:u.name,at};}else delete p.selfScoring;}
 return {target:ids.join(',')};
}
export const CONFIRM_COMMENT='已核对下属本人的打分。';
// 上级还没评过分时，用下属的打分作为初始内容；需要说明的分数带上下属写的说明。
export function selfScoredRating(a){
 if(!a?.selfScoring||a.status!=='active'||a.monthlySubmission?.status!=='submitted'||a.qualityEvaluations?.manager||!a.qualitySelfEvaluation||(sheetActive(a)&&sheetHasManagerScores(a.workSheet)))return null;
 const work=sheetReady(a)&&!a.workSheet.rows.some(isProduction)?a.workSheet.rows.map(r=>{const comment=noteRequired(...selfScores(r))&&r.selfNote?.trim()?('下属说明：'+r.selfNote.trim()).slice(0,3000):'';return isKpi(r)?{id:r.id,score:r.selfScore??'',comment}:{id:r.id,timeliness:r.selfTimeliness??'',quality:r.selfQuality??'',comment};}):null;
 return {values:Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,a.qualitySelfEvaluation.values?.[i.key]??''])),comment:CONFIRM_COMMENT,...(work?{work}:{})};
}
// “确认评分”里显示的下属打分：工作任务按百分制，综合素质按10分制。
// direct：不用打开考评表就能确认；季度考核还要上级填写人才建设，有草稿的以草稿为准，都要打开考评表。
export function selfScoredSummary(a,userId){
 const rating=selfScoredRating(a);if(!rating)return null;
 const rows=rating.work?a.workSheet.rows:[],average=r=>{const v=selfScores(r);return v.length&&v.every(Number.isFinite)?v.reduce((n,x)=>n+x,0)/v.length:null;};
 const work=rows.length&&rows.every(r=>average(r)!==null)?roundTo(rows.reduce((n,r)=>n+average(r)*r.weight/10,0),2):null,q=weightedScore(rating.values,qualityItems(a)),quality=q===null?null:roundTo(q,2);
 const notes=(rating.work||[]).every(r=>!noteRequired(...workValueScores(r))||!!r.comment.trim()),draft=a.monthlyFormDrafts?.manager?.actorId===userId;
 return {rating,work,quality,quarter:isQuarter(a),draft,direct:!isQuarter(a)&&!draft&&quality!==null&&(!rating.work||work!==null)&&notes};
}
// 上级确认时改动了几处分数。
export const selfScoreChanges=a=>FORM_TEMPLATE.quality.filter(i=>a.qualityEvaluations?.manager?.values?.[i.key]!==a.qualitySelfEvaluation?.values?.[i.key]).length+(sheetReady(a)?a.workSheet.rows.reduce((n,r)=>{const own=selfScores(r),set=managerScores(r);return n+own.filter((v,i)=>v!==set[i]).length;},0):0);
export function recordSelfScoreConfirm(s,a,u,at){
 if(!selfScoringOf(s,a)){delete a.selfScoreConfirm;return;}
 a.selfScoreConfirm={by:u.id,byName:u.name,at,submissionId:a.monthlySubmission?.id||null,changed:selfScoreChanges(a)};
}
export const selfScoreConfirmOf=a=>a.selfScoreConfirm&&a.qualityEvaluations?.manager&&a.selfScoreConfirm.submissionId===(a.monthlySubmission?.id||null)?a.selfScoreConfirm:undefined;
