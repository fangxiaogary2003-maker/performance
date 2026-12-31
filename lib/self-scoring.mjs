// 授权下属直接打分：CEO、品牌事业部总经理可以授权直接下属给自己打分。
// 下属提交的自评分直接作为考评分带给上级，上级确认或修改后生效，再交HRBP。授权记在下属的人员资料上，以后各期沿用，换了直属上级自动失效。
import {ensure} from './errors.mjs';
import {FORM_TEMPLATE} from './form-engine.mjs';
import {staffCategory} from './employment-type.mjs';
import {sheetActive,sheetReady,sheetHasManagerScores,isKpi,isProduction,selfScores,managerScores,noteRequired} from './work-sheet.mjs';
export const isTopLeader=p=>!!p&&p.active!==false&&(/^(CEO|首席执行官)$/i.test((p.position||'').trim())||((p.position||'').trim()==='事业部总经理'&&/^品牌事业部/.test(p.departmentPath||p.dept||'')));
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
// 上级确认时改动了几处分数。
export const selfScoreChanges=a=>FORM_TEMPLATE.quality.filter(i=>a.qualityEvaluations?.manager?.values?.[i.key]!==a.qualitySelfEvaluation?.values?.[i.key]).length+(sheetReady(a)?a.workSheet.rows.reduce((n,r)=>{const own=selfScores(r),set=managerScores(r);return n+own.filter((v,i)=>v!==set[i]).length;},0):0);
export function recordSelfScoreConfirm(s,a,u,at){
 if(!selfScoringOf(s,a)){delete a.selfScoreConfirm;return;}
 a.selfScoreConfirm={by:u.id,byName:u.name,at,submissionId:a.monthlySubmission?.id||null,changed:selfScoreChanges(a)};
}
export const selfScoreConfirmOf=a=>a.selfScoreConfirm&&a.qualityEvaluations?.manager&&a.selfScoreConfirm.submissionId===(a.monthlySubmission?.id||null)?a.selfScoreConfirm:undefined;
