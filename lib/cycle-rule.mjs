import {FORM_TYPE,FORM_TEMPLATE,validateFormRule} from './form-engine.mjs';
import {ruleAvailable} from './scheme-management.mjs';
// 每个考核周期自动沿用现有评分规则，不需要按月份设置方案：
// 先用最近月份正在用的规则，再用最近批准的规则；从来没有过规则时，用系统统一标准。
const usableRule=r=>r?.type===FORM_TYPE&&r.collaborationMode==='monthly'&&!r.removedAt;
// 2026年12月起，月度、转正考核总分的占比：工作任务50%、跨部门评分20%、综合素质30%。之前月份和已发布的结果不变。
// 规则里工作任务、跨部门是“工作事项”内的比例，所以按占比换算保存；上级和HRBP的比例沿用原规则。
export const MONTHLY_SHARE={from:'2026-12',okr:50,collaboration:20,quality:30};
export function monthlyWeights(w){const work=MONTHLY_SHARE.okr+MONTHLY_SHARE.collaboration,okr=MONTHLY_SHARE.okr/work*100;return {...w,work,quality:MONTHLY_SHARE.quality,okr,collaboration:100-okr};}
const shareOk=w=>{const x=monthlyWeights(w);return ['work','quality','okr','collaboration'].every(k=>Math.abs(w[k]-x[k])<0.001);};
export function currentRule(s,month=MONTHLY_SHARE.from){
 const early=month<MONTHLY_SHARE.from,usable=r=>usableRule(r)&&!(early&&r.shareFrom);
 const bound=s.cycles.filter(c=>c.ruleId).sort((x,y)=>y.month.localeCompare(x.month)).map(c=>s.rules.find(r=>r.id===c.ruleId)).filter(usable);
 return bound.find(ruleAvailable)||s.rules.filter(r=>usable(r)&&ruleAvailable(r)).sort((x,y)=>String(y.approvedAt).localeCompare(String(x.approvedAt)))[0]||bound[0]||null;
}
// “绩效管理说明”显示现行规则：最近月份的规则，还没有换成新占比的按新占比写。
export function guideRule(cycles=[],rules=[]){
 const r=[...cycles].filter(c=>c.ruleId).sort((x,y)=>y.month.localeCompare(x.month)).map(c=>rules.find(r=>r.id===c.ruleId)).find(usableRule);
 return {...(r||{}),weights:monthlyWeights(r?.weights||FORM_TEMPLATE.referenceWeights)};
}
function bindCurrentRule(s,c){
 if(c.ruleId)return false;
 let r=currentRule(s,c.month);
 if(!r){r=validateFormRule({confirmed:true,name:'统一评分规则',approvalReference:'系统统一评分标准，见“绩效管理说明”',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false},{id:'system'});r.version=1;r.familyId=r.id;s.rules.push(r);}
 c.ruleId=r.id;return true;
}
// 12月起仍用旧占比的月份换成新占比：生成一份新规则，原规则保留。已有发布结果的月份不换，同一个月只用一种占比。
function syncShares(s,at){
 let changed=false;
 for(const c of s.cycles){
  if(c.month<MONTHLY_SHARE.from||!c.ruleId)continue;const old=s.rules.find(r=>r.id===c.ruleId),forms=s.assessments.filter(a=>a.cycleId===c.id);
  if(!usableRule(old)||shareOk(old.weights)||!forms.length||forms.some(a=>a.status!=='active'))continue;
  let r=s.rules.find(r=>r.shareFrom===MONTHLY_SHARE.from&&r.basedOn===old.id&&shareOk(r.weights)&&ruleAvailable(r));
  if(!r){const {retiredAt,...rest}=structuredClone(old),family=old.familyId||old.id;r={...rest,id:crypto.randomUUID(),familyId:family,version:Math.max(...s.rules.filter(x=>(x.familyId||x.id)===family).map(x=>x.version||1))+1,basedOn:old.id,shareFrom:MONTHLY_SHARE.from,approvedAt:at,weights:monthlyWeights(old.weights)};s.rules.push(r);}
  c.ruleId=r.id;changed=true;(s.audit||=[]).push({id:crypto.randomUUID(),at,actorId:'system',actorName:'系统',action:'更新月度考核占比（工作任务50%、跨部门20%、综合素质30%）',target:c.id});
 }
 return changed;
}
// 发起考核后、系统启动时调用，给还没有评分规则的周期补上。只处理仍有进行中考核单、并且使用现行考评表的月份，不改动任何评分。
export function bindMissingRules(s,at=new Date().toISOString()){
 let changed=false;
 for(const c of s.cycles){
  if(c.ruleId)continue;const forms=s.assessments.filter(a=>a.cycleId===c.id);
  if(!forms.some(a=>a.status==='active')||!forms.every(a=>a.collaborationMode==='monthly'))continue;
  bindCurrentRule(s,c);changed=true;(s.audit||=[]).push({id:crypto.randomUUID(),at,actorId:'system',actorName:'系统',action:'自动沿用评分规则',target:c.id});
 }
 if(!s.pilotWorkspace&&syncShares(s,at))changed=true;
 return changed;
}
