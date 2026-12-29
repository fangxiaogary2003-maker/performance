import {round2 as round,exactScores} from './rounding.mjs';
// 季度考核的评分项与总分。工作任务、价值观（综合素质六项）、跨部门沿用统一模板和同一张考评表；
// 人才建设三项由直属上级和HRBP分别评分；公司利润由任何一名HRBP（或管理员）每季度录入一次目标和实际达成，按完成率算分，全体相同。
import template from './form-template.json' with {type:'json'};
import {ensure} from './errors.mjs';
import {currentMonth} from './assessment-period.mjs';
import {gradeBand,zeroWhy} from './grade-policy.mjs';
import {effectiveOkr,externalOkrBlocker} from './external-okr.mjs';
import {monthlyCollaborationResult} from './monthly-collaboration.mjs';
import {qualitySelfReviewRequired,qualitySelfReviewComplete} from './quality-self-review.mjs';
import {activeZero,adjustApplies,adjustTotals,clampTotal,pendingSuggestions,pendingSuggestionText} from './score-adjust.mjs';
import {QUARTER_FROM,quarterOf,isQuarter} from './assess-kind.mjs';
import {isHrbpOf} from './hrbp-of.mjs';
import {TALENT_ITEMS,profitResult,qualityItems,talentProblem,weightedScore} from './quarter-items.mjs';
export const QUARTER_ITEMS=[
 {key:'okr',name:'工作任务',weight:60,by:'HRBP录入，或上级按考核表评分'},
 {key:'quality',name:'价值观',weight:10,by:'直属上级和HRBP'},
 {key:'collaboration',name:'跨部门',weight:10,by:'两位指定评分人'},
 {key:'profit',name:'公司季度利润',weight:10,by:'任一HRBP录入目标和实际，自动算分'},
 {key:'talent',name:'人才建设',weight:10,by:'直属上级和HRBP'}];
export const QUARTER_BANDS='季度考核只看总分：90分及以上优秀，85分及以上良好，75分及以上合格，70分及以上待改进，70分以下不合格';
export function quarterList(now=new Date()){const out=[],last=quarterOf(currentMonth(now));let [y,n]=[Number(QUARTER_FROM.slice(0,4)),Number(QUARTER_FROM.slice(6))];for(let q=QUARTER_FROM;q<=last;q=y+'-Q'+n){out.unshift(q);if(++n>4){n=1;y++;}}return out.length?out:[QUARTER_FROM];}
// 公司季度利润全体相同，任何一名HRBP录入即可。
export const canSetProfit=u=>!!u.roles?.some(r=>['admin','hrbp'].includes(r));
const score=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10;
const text=(v,max,label)=>{const t=typeof v==='string'?v.trim():'';ensure(t,'请填写'+label);ensure(t.length<=max,label+'最多'+max+'字');return t;};
export const quarterProfit=(s,q)=>s.quarterSettings?.[q]?.profit||null;
// 只填了目标、还没有实际达成时没有得分。
export const profitReady=(s,q)=>score(quarterProfit(s,q)?.score);
export function quarterPreview(s,a,rule){
 const w=rule?.weights||template.referenceWeights,managerOnly=rule?.qualityScorer==='manager_only',mw=managerOnly?100:w.managerQuality,hw=managerOnly?0:w.hrQuality,missing=[];
 if(!rule)missing.push('尚未绑定经批准的评分规则');
 const value=effectiveOkr(a),raw=value.score,okr=raw===null?null:(value.exact??raw)/10,blocked=externalOkrBlocker(a);if(blocked)missing.push(blocked);
 if(a.monthlySubmission?.status!=='submitted'&&a.status==='active')missing.push('员工尚未提交综合素质自评');
 if(qualitySelfReviewRequired(a)&&!qualitySelfReviewComplete(a))missing.push('价值观缺员工自评分或自评原因');
 const values=qualityItems(a),manager=weightedScore(a.qualityEvaluations?.manager?.values,values),hr=weightedScore(a.qualityEvaluations?.hrbp?.values,values);
 if(mw>0&&manager===null)missing.push('价值观缺上级评分');if(hw>0&&hr===null)missing.push('价值观缺HRBP评分');
 const mix=(m,h)=>(mw>0&&m===null)||(hw>0&&h===null)?null:(m||0)*mw/100+(h||0)*hw/100,quality=mix(manager,hr);
 const cross=monthlyCollaborationResult(a,s.pilotWorkspace),collaboration=cross.score;
 if(cross.reviewerIds.length!==cross.expected)missing.push('请HRBP指定两位跨部门评分人');else if(collaboration===null)missing.push('跨部门五项评分未齐（'+cross.completed+'/'+cross.expected+'人完成）');
 const managerTalent=weightedScore(a.talentEvaluations?.manager?.values,TALENT_ITEMS),hrTalent=weightedScore(a.talentEvaluations?.hrbp?.values,TALENT_ITEMS),talent=mix(managerTalent,hrTalent);
 if(mw>0&&managerTalent===null)missing.push('人才建设缺上级评分');if(hw>0&&hrTalent===null)missing.push('人才建设缺HRBP评分');
 const own=quarterProfit(s,a.quarter),profit=score(own?.score)?own.score:null;if(profit===null)missing.push(own?.target?'公司季度利润的实际达成未录入':'公司季度利润未录入');
 const items={okr,quality,collaboration,profit,talent},done=QUARTER_ITEMS.every(i=>items[i.key]!==null),base=done?QUARTER_ITEMS.reduce((n,i)=>n+items[i.key]*i.weight/10,0):null;
 const adjust=adjustApplies(s,a)?adjustTotals(a.scoreAdjust?.items):null;if(adjust&&a.status==='active'&&pendingSuggestions(a).length)missing.push(pendingSuggestionText(pendingSuggestions(a).length));
 const total=base===null?null:clampTotal(base+(adjust?.plus||0)-(adjust?.minus||0)),zero=activeZero(s,a),red=a.redline||zero,finalScore=zero||(a.redline&&total!==null)?0:total,grade=finalScore===null?null:red?'不合格':gradeBand(finalScore);
 if(zero)missing.splice(0,missing.length,...missing.filter(x=>/加减分建议|评分规则/.test(x)));
 const r=v=>v===null?null:round(v);
 return {templateId:'okr-form-v1',kind:'quarter',quarter:a.quarter,assessmentScope:a.assessmentScope,workItemsEnabled:false,hrbpOkr:raw,ruleApproved:!!rule,ruleName:rule?.name||'原表参考口径（待确认）',weights:{...Object.fromEntries(QUARTER_ITEMS.map(i=>[i.key,i.weight])),managerQuality:mw,hrQuality:hw},taskScores:[],crossScores:[],collaborationMode:'monthly',monthlyCollaboration:cross,
  okr:r(okr),collaboration:r(collaboration),managerQuality:r(manager),hrQuality:r(hr),work:null,quality:quality===null?null:round(quality*10),profit,profitNote:own?.note||'',...(own?.target?{profitDetail:{target:own.target,actual:own.actual,rate:own.rate}}:{}),talent:r(talent),managerTalent:r(managerTalent),hrTalent:r(hrTalent),exact:exactScores({okr,collaboration,managerQuality:manager,hrQuality:hr,quality:quality===null?null:quality*10,talent,managerTalent,hrTalent}),bonus:0,...(adjust?{adjust}:{}),referenceTotal:base===null?null:round(base),finalScore:rule?finalScore:null,grade:rule?grade:null,
  gradeReason:grade===null?'评分尚未齐全，不将缺评分按0分判定。':red?zeroWhy(red)+'，等级为不合格。':`季度考核只看总分，总分 ${finalScore} 分，等级为${grade}。`,gateStatus:red?'redline':'quarter',gradingPolicy:'quarter-total-v1',blockers:[...new Set(missing)],ready:!!rule&&finalScore!==null&&!missing.length};
}
// 直属上级或HRBP评人才建设三项。
export function scoreTalent(a,u,b,at){
 ensure(isQuarter(a),'只有季度考核需要评人才建设',409);const kind=b?.kind;ensure(['manager','hrbp'].includes(kind),'评价身份无效');
 ensure(kind==='manager'?a.managerId===u.id:isHrbpOf(u,a),'不是该模块的评分人',403);ensure(a.employeeId!==u.id||(kind==='hrbp'&&a.hrbpSelfReviewAuthorized===true),'不能给自己评人才建设',403);
 const problem=talentProblem(b.values,b.comment);ensure(!problem,problem);const values=Object.fromEntries(TALENT_ITEMS.map(i=>[i.key,b.values[i.key]])),comment=text(b.comment,3000,'人才建设的评分说明'),old=a.talentEvaluations?.[kind];
 if(old&&JSON.stringify(old.values)===JSON.stringify(values)&&old.comment===comment)return;if(old)(a.talentHistory||=[]).push({evaluations:{[kind]:structuredClone(old)}});(a.talentEvaluations||={})[kind]={values,comment,actorId:u.id,actorName:u.name,at};
}
export function quarterMutate(s,u,action,b,at){
 if(action!=='setQuarterProfit')return null;
 ensure(!s.pilotWorkspace,'独立测试中没有季度考核',403);ensure(canSetProfit(u),'仅HRBP或管理员可以录入公司季度利润',403);
 ensure(quarterList(new Date(at)).includes(b.quarter),'季度无效');const q=b.quarter,old=s.quarterSettings?.[q]||{};
 const amount=(v,label)=>{ensure(typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<1e13&&Math.abs(v*100-Math.round(v*100))<0.01,label+'须为金额，最多两位小数');return v;},target=amount(b.target,'利润目标'),actual=b.actual===null||b.actual===undefined?null:amount(b.actual,'实际达成'),note=typeof b.note==='string'?b.note.trim():'';
 ensure(target>0,'利润目标须大于0');ensure(note.length<=2000,'说明最多2000字');ensure(!s.assessments.some(a=>isQuarter(a)&&a.quarter===q&&profitUsed(a)),'本季度已有发布的结果，不能再改利润目标和实际达成',409);
 ensure((b.expected??null)===(old.profit?.at??null),'公司利润刚被更新，请刷新核对',409);
 s.quarterSettings||={};s.quarterSettings[q]={...old,profit:{target,actual,...profitResult(target,actual),note,actorId:u.id,actorName:u.name,at},profitHistory:[...(old.profitHistory||[]),...(old.profit?[old.profit]:[])]};return {target:q};
}
// 已发布且总分用到了公司利润的考核单；判0分的结果与利润无关，不影响继续录入。
const profitUsed=a=>a.status!=='active'&&!(a.scoreAdjust?.items||[]).some(i=>i.zero);
// HRBP和管理员维护公司利润；其他人在考评表中按结果查看。
export function quarterView(s,u,now=new Date()){
 if(s.pilotWorkspace||!canSetProfit(u))return null;const quarters=quarterList(now);
 return {quarters:quarters.map(q=>{const list=s.assessments.filter(a=>isQuarter(a)&&a.quarter===q);return {quarter:q,profit:quarterProfit(s,q),people:list.length,published:list.filter(a=>a.status!=='active').length,locked:list.some(profitUsed)};}),pending:quarters.filter(q=>!profitReady(s,q)&&s.assessments.some(a=>isQuarter(a)&&a.quarter===q&&a.status==='active')).length};
}
// 清空评分并留在历史中；kind 为空时上级和HRBP的一起清空。
export function clearTalent(a,u,reason,at,kind=null){
 const kinds=['manager','hrbp'].filter(k=>(!kind||k===kind)&&a.talentEvaluations?.[k]);if(!kinds.length)return false;
 (a.talentHistory||=[]).push({evaluations:Object.fromEntries(kinds.map(k=>[k,a.talentEvaluations[k]])),clearedBy:u.id,clearReason:reason,clearedAt:at});for(const k of kinds)delete a.talentEvaluations[k];return true;
}
