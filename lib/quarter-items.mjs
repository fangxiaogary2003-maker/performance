// 季度考核表各板块的评价维度、标准和占总分的比例（与公司季度考核表一致）。月度、转正考核沿用统一模板。
import template from './form-template.json' with {type:'json'};
import {isQuarter} from './assess-kind.mjs';
import {round2} from './rounding.mjs';
// share 为占总分的百分比；每个板块占总分10%，板块内权重 = share × 10。
const QUALITY_SHARE={q1:2,q2:2,q3:1.5,q4:1.5,q5:1.5,q6:1.5};
const CROSS={c1:{},c2:{standard:'沟通到位、准确满足需求(9-10);偶有小瑕疵可快速修正(7.5-8.9);多次催促才同步(6-7.4);态度差、错误频发(<6)'},c3:{name:'问题解决能力'},c4:{name:'协作配合度'},c5:{name:'专业赋能价值'}};
const QUALITY_ITEMS=template.quality.map(i=>({...i,share:QUALITY_SHARE[i.key],weight:QUALITY_SHARE[i.key]*10}));
const CROSS_ITEMS=template.collaboration.map(i=>({...i,...CROSS[i.key],share:2}));
export const TALENT_ITEMS=[
 {key:'t1',name:'团队工作有效分解 & 人员能力匹配',share:4,weight:40,standard:'职责分工清晰、无漏项、人岗匹配度高(9-10);分工基本合理、偶有调整(7-8);出现职责真空或明显错配(4-6);长期职责混乱、业务受损(0-3)'},
 {key:'t2',name:'骨干培养 & 梯队建设',share:3,weight:30,standard:'有清晰梯队图、带教后备落地、骨干留存率≥90%(9-10);有带教计划并推进、留存率80-89%(7-8);只有名单无培养动作(4-6);梯队断层、骨干流失(0-3)'},
 {key:'t3',name:'低绩效闭环处理',share:3,weight:30,standard:'主动识别、PIP 100%启动、90天闭环、退出合规(9-10);有识别有辅导，闭环率70-89%(7-8);识别不及时或处置拖延(4-6);怕得罪人不处理，问题长期积压(0-3)'}];
export const qualityItems=a=>isQuarter(a)?QUALITY_ITEMS:template.quality;
export const crossItems=a=>isQuarter(a)?CROSS_ITEMS:template.collaboration;
export const weightText=i=>i.share!=null?'占总分 '+i.share+'%':'权重 '+i.weight+'%';
export const qualityName=a=>isQuarter(a)?'价值观':'综合素质';
const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10;
export const weightedScore=(values,items)=>items.every(i=>valid(values?.[i.key]))?items.reduce((n,i)=>n+values[i.key]*i.weight/100,0):null;
// 公司利润：得分 = MIN(10, 完成率 × 10)，完成率不足60%为0分。
export const PROFIT_RULE='得分 = MIN(10, 完成率 × 10)；完成率 < 60% 直接 0 分。按季度目标计算完成率。';
const money=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<1e13;
export function profitResult(target,actual){
 if(!money(target)||target<=0||!money(actual))return {rate:null,score:null};
 const rate=actual/target,low=Math.round(actual*100)*100<Math.round(target*100)*60;
 // 按分比较，正好60%不会因为浮点误差变成0分；差一点不到60%时多显示几位，避免看上去是60%。
 return {rate:low&&round2(rate*100)>=60?Math.floor(rate*1e6)/1e4:round2(rate*100),score:low?0:round2(Math.min(10,rate*10))};
}
export const yuan=v=>typeof v==='number'?v.toLocaleString('zh-CN',{maximumFractionDigits:2}):'—';
// 人才建设：直属上级和HRBP各评三项。
export const talentDone=(a,kind='manager')=>weightedScore(a?.talentEvaluations?.[kind]?.values,TALENT_ITEMS)!==null;
export const talentPending=(a,kind='manager')=>isQuarter(a)&&a.status==='active'&&a.monthlySubmission?.status==='submitted'&&!talentDone(a,kind);
export function talentProblem(values,comment){
 const bad=TALENT_ITEMS.filter(i=>!valid(values?.[i.key]));
 return bad.length?'人才建设请填写0—10分：'+bad.map(i=>i.name).join('、')+'。还没评完可以先保存草稿':!String(comment||'').trim()?'请填写人才建设的评分说明':'';
}
// 单项综合得分：上级和HRBP按比例合成；任一方未评时不显示。
export function combinedItem(manager,hr,w){
 const mw=w?.managerQuality??60,hw=w?.hrQuality??40;if((mw>0&&!valid(manager))||(hw>0&&!valid(hr)))return null;
 return Math.round(Number(((mw>0?manager*mw:0)+(hw>0?hr*hw:0)).toFixed(6)))/100;
}
