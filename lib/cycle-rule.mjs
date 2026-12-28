import {FORM_TYPE,FORM_TEMPLATE,validateFormRule} from './form-engine.mjs';
import {ruleAvailable} from './scheme-management.mjs';
// 每个考核周期自动沿用现有评分规则，不需要按月份设置方案：
// 先用最近月份正在用的规则，再用最近批准的规则；从来没有过规则时，用系统统一标准。
const usable=r=>r?.type===FORM_TYPE&&r.collaborationMode==='monthly'&&!r.removedAt;
export function currentRule(s){
 const bound=s.cycles.filter(c=>c.ruleId).sort((x,y)=>y.month.localeCompare(x.month)).map(c=>s.rules.find(r=>r.id===c.ruleId)).filter(usable);
 return bound.find(ruleAvailable)||s.rules.filter(r=>usable(r)&&ruleAvailable(r)).sort((x,y)=>String(y.approvedAt).localeCompare(String(x.approvedAt)))[0]||bound[0]||null;
}
function bindCurrentRule(s,c){
 if(c.ruleId)return false;
 let r=currentRule(s);
 if(!r){r=validateFormRule({confirmed:true,name:'统一评分规则',approvalReference:'系统统一评分标准，见“绩效管理说明”',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false},{id:'system'});r.version=1;r.familyId=r.id;s.rules.push(r);}
 c.ruleId=r.id;return true;
}
// 发起考核后、系统启动时调用，给还没有评分规则的周期补上。只处理仍有进行中考核单、并且使用现行考评表的月份，不改动任何评分。
export function bindMissingRules(s,at=new Date().toISOString()){
 let changed=false;
 for(const c of s.cycles){
  if(c.ruleId)continue;const forms=s.assessments.filter(a=>a.cycleId===c.id);
  if(!forms.some(a=>a.status==='active')||!forms.every(a=>a.collaborationMode==='monthly'))continue;
  bindCurrentRule(s,c);changed=true;(s.audit||=[]).push({id:crypto.randomUUID(),at,actorId:'system',actorName:'系统',action:'自动沿用评分规则',target:c.id});
 }
 return changed;
}
