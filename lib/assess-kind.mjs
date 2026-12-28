// 考核类别：月度、季度、转正。三类使用同一张考评表和同一套流程，只有评分项权重和分档不同。
// 同一员工同一个月只有月度或季度其中一种；季度考核放在季度最后一个月，替代当月的月度考核。
// 转正考核由HRBP随时发起，放在单独的“转正考核”批次里，不占用月度考核。
export const KIND_LABELS={monthly:'月度考核',quarter:'季度考核',regular:'转正考核'};
export const KIND_SCOPE={monthly:'整月',quarter:'整个季度的',regular:'试用期内的'};
export const KIND_FROM='2026-12',QUARTER_FROM='2026-Q4';
export const isQuarter=a=>a?.kind==='quarter';
export const isRegular=a=>a?.kind==='regular';
export const formKind=a=>isQuarter(a)?'quarter':isRegular(a)?'regular':'monthly';
// 每个人的考核周期类别，由HRBP设置；managerLevel 为 v0.34.0 的旧标记。
export const PLANS={monthly:'月度考核',both:'月度 + 季度考核',quarter:'仅季度考核'};
export const PLAN_NOTE='季度考核在每季度最后一个月进行，并替代当月的月度考核。';
export const assessPlan=p=>Object.hasOwn(PLANS,p?.assessPlan||'')?p.assessPlan:p?.managerLevel===true?'both':'monthly';
export const quarterOf=month=>month.slice(0,4)+'-Q'+Math.ceil(Number(month.slice(5,7))/3);
export const quarterLabel=q=>q.slice(0,4)+'年第'+'一二三四'[Number(q.slice(6))-1]+'季度';
export const quarterMonths=q=>{const e=Number(q.slice(6))*3;return [e-2,e-1,e].map(m=>q.slice(0,4)+'-'+String(m).padStart(2,'0'));};
export const quarterCycleMonth=month=>typeof month==='string'&&month>=KIND_FROM&&Number(month.slice(5,7))%3===0;
// 该员工这个月应做哪种考核；null 表示仅季度考核的人员在非季度末月份不考核。
export function plannedKind(p,month){
 const plan=assessPlan(p);if(plan==='monthly'||month<KIND_FROM)return 'monthly';
 return quarterCycleMonth(month)?'quarter':plan==='both'?'monthly':null;
}
export const monthCycle=(s,month)=>s.cycles.find(c=>c.month===month&&!c.regular);
const zhMonth=m=>m.slice(0,4)+'年'+Number(m.slice(5))+'月';
// 考核单对应的考核期名称，用于标题、通知、导出。
export const formPeriod=(a,month='')=>isQuarter(a)?quarterLabel(a.quarter):isRegular(a)?'转正考核':month;
export const formTitle=(a,month='')=>isQuarter(a)?quarterLabel(a.quarter)+'考核':isRegular(a)?'转正考核（'+zhMonth(month)+'发起）':zhMonth(month)+'月度考核';
