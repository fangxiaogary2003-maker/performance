import template from './form-template.json' with {type:'json'};
import {isQuarter,isRegular,formKind,KIND_LABELS} from './assess-kind.mjs';
import {moduleEnabled,availableModules,noCross,tasksOnly,formWeights,isIndependentModules,allModulesDisabled} from './module-policy.mjs';
import {QUARTER_ITEMS} from './quarter-review.mjs';
import {TALENT_ITEMS,PROFIT_RULE,qualityItems,qualityName,crossItems,weightText} from './quarter-items.mjs';
import {workInputsDisabled} from './assessment-scope.mjs';
import {periodDescription} from './assessment-period.mjs';
// 考核期的说法：季度、转正考核里不再写“本月”。
export const periodWord=a=>isQuarter(a)?'本季度':isRegular(a)?'本次':'本月';
const listed=(items,standards)=>items.map(i=>({name:i.name,weight:weightText(i),...(standards?{standard:i.standard}:{})}));
// “我的绩效”里的考核维度：按本人这一期的考核类型（月度、季度、转正）列出各维度、占比、评分人和标准。不出现跨部门评分人是谁。
export function dimensionGuide(a,rule=null){
 if(!a||a.collaborationMode!=='monthly')return null;
 const quarter=isQuarter(a),independent=isIndependentModules(a),off=key=>availableModules(a).includes(key)&&!moduleEnabled(a,key);
 const w=formWeights(a,rule?.weights||template.referenceWeights),share=quarter?Object.fromEntries(QUARTER_ITEMS.map(i=>[i.key,i.weight])):{okr:w.work*w.okr/100,collaboration:w.work*w.collaboration/100,quality:w.quality};
 const kpi=a.workSheet?.rows?.[0]?.type==='kpi',gated=!!a.setupGate;
 const all=[
  {key:'okr',name:'工作任务',by:a.externalOkr?'多维表格同步，管理员确认':a.hrbpSelf?'直属上级按考核表评分':'直属上级按考核表评分，或由HRBP录入得分',note:tasksOnly(a)?'每个考核项目按10分制评分，再按权重合计。你不用自评。':kpi?'按每项KPI指标的评分标准打分，再按指标权重合计。':'每项任务按时效、质量打分，再按任务权重合计。任务内容和标准见下方工作任务考核表。'},
  {key:'quality',name:qualityName(a),by:a.hrbpSelf?'直属上级':'直属上级和HRBP',note:(gated?'共六项，HRBP确认考评表后，你先自评。':'共六项，你先自评，评分标准在下方自评表里逐项列出。')+(a.selfScoring?'上级已授权你直接打分，自评分就是考评分，由上级确认或修改。':'自评分仅供参考。'),items:listed(qualityItems(a),gated)},
  {key:'collaboration',name:'跨部门评分',by:'HRBP指定的跨部门同事',note:'你不用填写。对照标准，可以提前了解协作方面的要求。',items:listed(crossItems(a),true)},
  ...(quarter?[{key:'profit',name:'公司季度利润',by:'HRBP统一录入，自动算分',note:PROFIT_RULE},{key:'talent',name:'人才建设',by:a.hrbpSelf?'直属上级':'直属上级和HRBP',note:'你不用填写。',items:listed(TALENT_ITEMS,true)}]:[])];
 const items=all.filter(i=>quarter||(i.key==='okr'||availableModules(a).includes(i.key))&&!(i.key==='collaboration'&&noCross(a))&&!(i.key==='okr'&&!availableModules(a).includes('okr'))).map(i=>({...i,share:independent?null:Math.round(share[i.key]*100)/100,closed:off(i.key)}));
 return {kind:formKind(a),kindLabel:KIND_LABELS[formKind(a)],independent,items,
  basis:independent?'本期保留的维度分别给分，不合成总分。':'总分为100分，各维度按下面的占比计入。'+(quarter?'':tasksOnly(a)?'产线员工只考核工作任务。':noCross(a)?'本期不配置跨部门评分。':'')};
}
// “我的绩效”顶部的考核期说明，只讲本人这一期要做什么。
export function ownPeriodText(c,a,workMonth=''){
 if(!c)return '';
 if(c.regular)return '转正考核：按整个试用期的表现填写，HRBP确认后发布结果。';
 if(isQuarter(a))return '季度考核：本月不再做月度考核，请按整个季度的表现填写。';
 if(allModulesDisabled(a))return c.month+' 考核：本月考评项目已全部关闭，无需填写。';
 if(tasksOnly(a))return c.month+' 考核：只考核工作任务，由直属上级填写完成情况并评分，你不用填写自评。';
 if(a&&!moduleEnabled(a,'quality'))return c.month+' 考核：本月无需填写核心素质自评，保留项目由相应评分人处理。';
 if(a?.setupGate&&c.month>workMonth)return Number(c.month.slice(5))+'月考核：月初先填报本月的工作任务，直属上级和HRBP可以同步查看；完成情况和自评在HRBP确认后填写。';
 if(workInputsDisabled(a))return c.month+' 考核：填写综合素质自评分，按分数要求补充事项说明；跨部门评分由HRBP安排。';
 return periodDescription(c.month);
}
