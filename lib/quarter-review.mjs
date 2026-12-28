// 季度考核的评分项与总分。工作任务、价值观（综合素质六项）、跨部门沿用统一模板和同一张考评表；
// 人才建设由直属上级评分；公司季度利润由管理员每季度录入一次，全体相同。
import template from './form-template.json' with {type:'json'};
import {ensure} from './errors.mjs';
import {currentMonth} from './assessment-period.mjs';
import {gradeBand,zeroWhy} from './grade-policy.mjs';
import {effectiveOkr,externalOkrBlocker} from './external-okr.mjs';
import {monthlyCollaborationResult} from './monthly-collaboration.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete} from './quality-self-review.mjs';
import {activeZero,adjustApplies,adjustTotals,clampTotal,pendingSuggestions,pendingSuggestionText} from './score-adjust.mjs';
import {QUARTER_FROM,quarterOf,isQuarter} from './assess-kind.mjs';
export const QUARTER_ITEMS=[
 {key:'okr',name:'工作任务',weight:60,by:'HRBP录入，或上级按考核表评分'},
 {key:'quality',name:'价值观',weight:10,by:'直属上级和HRBP'},
 {key:'collaboration',name:'跨部门',weight:10,by:'两位指定评分人'},
 {key:'profit',name:'公司季度利润',weight:10,by:'管理员统一录入'},
 {key:'talent',name:'人才建设',weight:10,by:'直属上级'}];
export const QUARTER_BANDS='季度考核只看总分：90分及以上优秀，85分及以上良好，75分及以上合格，70分及以上待改进，70分以下不合格';
export const PROFIT_STANDARD='按公司季度利润目标的完成情况评分，全体参加季度考核的人员使用同一得分。';
export const TALENT_STANDARD='按本季度团队培养、梯队建设、招聘与留任情况评分。';
export function quarterList(now=new Date()){const out=[],last=quarterOf(currentMonth(now));let [y,n]=[Number(QUARTER_FROM.slice(0,4)),Number(QUARTER_FROM.slice(6))];for(let q=QUARTER_FROM;q<=last;q=y+'-Q'+n){out.unshift(q);if(++n>4){n=1;y++;}}return out.length?out:[QUARTER_FROM];}
const isAdmin=u=>!!u.roles?.includes('admin');
const score=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10;
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
const text=(v,max,label)=>{const t=typeof v==='string'?v.trim():'';ensure(t,'请填写'+label);ensure(t.length<=max,label+'最多'+max+'字');return t;};
const weighted=values=>template.quality.every(i=>score(values?.[i.key]))?template.quality.reduce((n,i)=>n+values[i.key]*i.weight/100,0):null;
export const quarterProfit=(s,q)=>s.quarterSettings?.[q]?.profit||null;
export const quarterStandards=s=>({profit:s.quarterStandards?.profit||PROFIT_STANDARD,talent:s.quarterStandards?.talent||TALENT_STANDARD});
export const talentDone=a=>score(a?.talentEvaluation?.score);
export function quarterPreview(s,a,rule){
 const w=rule?.weights||template.referenceWeights,managerOnly=rule?.qualityScorer==='manager_only',mw=managerOnly?100:w.managerQuality,hw=managerOnly?0:w.hrQuality,missing=[];
 if(!rule)missing.push('尚未绑定经批准的评分规则');
 const raw=effectiveOkr(a).score,okr=raw===null?null:raw/10,blocked=externalOkrBlocker(a);if(blocked)missing.push(blocked);
 if(a.monthlySubmission?.status!=='submitted'&&a.status==='active')missing.push('员工尚未提交综合素质自评');
 if(qualitySelfReviewRequired(a)&&!qualitySelfReviewComplete(a))missing.push('价值观缺员工自评分或自评原因');
 const manager=weighted(a.qualityEvaluations?.manager?.values),hr=weighted(a.qualityEvaluations?.hrbp?.values);
 if(mw>0&&manager===null)missing.push('价值观缺上级评分');if(hw>0&&hr===null)missing.push('价值观缺HRBP评分');
 const quality=(mw>0&&manager===null)||(hw>0&&hr===null)?null:(manager||0)*mw/100+(hr||0)*hw/100;
 const cross=monthlyCollaborationResult(a,s.pilotWorkspace),collaboration=cross.score;
 if(cross.reviewerIds.length!==cross.expected)missing.push('请HRBP指定两位跨部门评分人');else if(collaboration===null)missing.push('跨部门五项评分未齐（'+cross.completed+'/'+cross.expected+'人完成）');
 const talent=talentDone(a)?a.talentEvaluation.score:null;if(talent===null)missing.push('人才建设缺上级评分');
 const own=quarterProfit(s,a.quarter),profit=score(own?.score)?own.score:null;if(profit===null)missing.push('公司季度利润得分未录入');
 const items={okr,quality,collaboration,profit,talent},done=QUARTER_ITEMS.every(i=>items[i.key]!==null),base=done?QUARTER_ITEMS.reduce((n,i)=>n+items[i.key]*i.weight/10,0):null;
 const adjust=adjustApplies(s,a)?adjustTotals(a.scoreAdjust?.items):null;if(adjust&&a.status==='active'&&pendingSuggestions(a).length)missing.push(pendingSuggestionText(pendingSuggestions(a).length));
 const total=base===null?null:clampTotal(base+(adjust?.plus||0)-(adjust?.minus||0)),zero=activeZero(s,a),red=a.redline||zero,finalScore=zero||(a.redline&&total!==null)?0:total,grade=finalScore===null?null:red?'不合格':gradeBand(finalScore);
 if(zero)missing.splice(0,missing.length,...missing.filter(x=>/加减分建议|评分规则/.test(x)));
 const r=v=>v===null?null:round(v);
 return {templateId:'okr-form-v1',kind:'quarter',quarter:a.quarter,assessmentScope:a.assessmentScope,workItemsEnabled:false,hrbpOkr:raw,ruleApproved:!!rule,ruleName:rule?.name||'原表参考口径（待确认）',weights:{...Object.fromEntries(QUARTER_ITEMS.map(i=>[i.key,i.weight])),managerQuality:mw,hrQuality:hw},taskScores:[],crossScores:[],collaborationMode:'monthly',monthlyCollaboration:cross,
  okr:r(okr),collaboration:r(collaboration),managerQuality:r(manager),hrQuality:r(hr),work:null,quality:quality===null?null:round(quality*10),profit,profitNote:own?.note||'',talent,bonus:0,...(adjust?{adjust}:{}),referenceTotal:base===null?null:round(base),finalScore:rule?finalScore:null,grade:rule?grade:null,
  gradeReason:grade===null?'评分尚未齐全，不将缺评分按0分判定。':red?zeroWhy(red)+'，等级为不合格。':`季度考核只看总分，总分 ${finalScore} 分，等级为${grade}。`,gateStatus:red?'redline':'quarter',gradingPolicy:'quarter-total-v1',blockers:[...new Set(missing)],ready:!!rule&&finalScore!==null&&!missing.length};
}
// 直属上级评人才建设。
export function scoreTalent(a,u,b,at){
 ensure(isQuarter(a),'只有季度考核需要评人才建设',409);ensure(score(b?.score),'人才建设须为0—10分');const note=text(b.note,3000,'人才建设的评分依据'),old=a.talentEvaluation;
 if(old&&old.score===b.score&&old.note===note)return;if(old)(a.talentHistory||=[]).push(structuredClone(old));a.talentEvaluation={score:b.score,note,actorId:u.id,actorName:u.name,at};
}
export function quarterMutate(s,u,action,b,at){
 if(!['setQuarterProfit','setQuarterStandards'].includes(action))return null;
 ensure(!s.pilotWorkspace,'独立测试中没有季度考核',403);ensure(isAdmin(u),'需要绩效管理员权限',403);
 if(action==='setQuarterStandards'){s.quarterStandards={profit:text(b.profit,2000,'公司利润评分标准'),talent:text(b.talent,2000,'人才建设评分标准'),at,actorId:u.id,actorName:u.name};return {target:'quarter'};}
 ensure(quarterList(new Date(at)).includes(b.quarter),'季度无效');const q=b.quarter,old=s.quarterSettings?.[q]||{};
 ensure(score(b.score),'利润得分须为0—10分');ensure(!s.assessments.some(a=>isQuarter(a)&&a.quarter===q&&a.status!=='active'),'本季度已有发布的结果，不能再改利润得分',409);
 ensure((b.expected??null)===(old.profit?.at??null),'利润得分刚被更新，请刷新核对',409);
 s.quarterSettings||={};s.quarterSettings[q]={...old,profit:{score:b.score,note:text(b.note,2000,'得分依据'),actorId:u.id,actorName:u.name,at},profitHistory:[...(old.profitHistory||[]),...(old.profit?[old.profit]:[])]};return {target:q};
}
// 管理员维护利润得分和统一评分标准；其他人只看到评分标准（考评表中显示）。
export function quarterView(s,u,now=new Date()){
 if(s.pilotWorkspace)return null;const admin=isAdmin(u),quarters=quarterList(now);
 return {standards:quarterStandards(s),...(admin?{quarters:quarters.map(q=>{const list=s.assessments.filter(a=>isQuarter(a)&&a.quarter===q);return {quarter:q,profit:quarterProfit(s,q),people:list.length,published:list.filter(a=>a.status!=='active').length};}),pending:quarters.filter(q=>!quarterProfit(s,q)&&s.assessments.some(a=>isQuarter(a)&&a.quarter===q&&a.status==='active')).length}:{})};
}
export function clearTalent(a,u,reason,at){if(!a.talentEvaluation)return false;(a.talentHistory||=[]).push({...a.talentEvaluation,clearedBy:u.id,clearReason:reason,clearedAt:at});delete a.talentEvaluation;return true;}
// 员工已提交、上级还没评人才建设。
export const talentPending=a=>isQuarter(a)&&a.status==='active'&&a.monthlySubmission?.status==='submitted'&&!talentDone(a);
