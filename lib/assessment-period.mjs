import {AppError} from './errors.mjs';
export function shiftMonth(month,offset){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('月份无效');
 const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+offset);return d.toISOString().slice(0,7);
}
export const currentMonth=(now=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit'}).format(now);
export const assessmentMonthNow=(now=new Date())=>shiftMonth(currentMonth(now),-1);
export function defaultCycleId(cycles,now=new Date()){
 const preferred=assessmentMonthNow(now);if((cycles||[]).some(c=>!c.regular))cycles=cycles.filter(c=>!c.regular);return cycles.find(c=>c.month===preferred)?.id||[...cycles].filter(c=>c.month<=preferred).sort((a,b)=>b.month.localeCompare(a.month))[0]?.id||[...cycles].sort((a,b)=>b.month.localeCompare(a.month))[0]?.id||'';
}
export function periodLabel(month){if(!month)return '未选择月份';const next=shiftMonth(month,1);return `${month.replace('-','年')}月工作（${next.slice(0,4)!==month.slice(0,4)?next.slice(0,4)+'年':''}${Number(next.slice(5))}月填报）`;}
export function periodDescription(month){if(!month)return '';return `填写 ${month.replace('-','年')}月实际完成的工作；填报及评分在 ${shiftMonth(month,1).replace('-','年')}月进行。`;}
export function ensureCurrentPeriods(s,admin,open,now=new Date()){
 if(!admin)return false;let changed=false;
 // 部分HRBP已提前发起的月份也要补齐其余人员。
 for(const month of [assessmentMonthNow(now),currentMonth(now)])if(!s.cycles.some(c=>c.month===month&&!c.regular&&!c.partial)){open({month,remindersEnabled:month===currentMonth(now)});changed=true;}
 return changed;
}
// Months shown in pickers, newest first: up to the month being assessed now (a month's own cycle appears once its fill-in month starts).
// A cycle opened in a link or already selected stays visible so the page never loses its selection.
// also：考评表已经设置好、或本人现在就可以录入工作任务的后续月份，提前可选。
export const canEnterTasks=a=>!!a?.workSheetAccess&&((!!a.workSheetAccess.kind&&a.workSheetAccess.problem===null)||a.workSheetAccess.managerProblem===null);
export const plannedCycleIds=data=>[...new Set((data?.assessments||[]).filter(a=>!a.reviewOnly&&a.status==='active'&&(a.workSheet||a.hrbpOkrEvaluation||a.externalOkr||a.directScore||a.noCross||canEnterTasks(a))).map(a=>a.cycleId))];
export function visibleCycles(cycles,workMonth,selectedId,also=[]){const shown=(cycles||[]).filter(c=>c.regular||!workMonth||c.month<=workMonth||c.id===selectedId||also.includes(c.id));return [...(shown.length?shown:(cycles||[]))].sort((a,b)=>Number(!!a.regular)-Number(!!b.regular)||b.month.localeCompare(a.month));}
// 考核期名称：季度末月份同时包含季度考核；转正考核是单独的批次。
export function cycleLabel(c){if(!c)return '未选择月份';const [y,m]=[c.month.slice(0,4),Number(c.month.slice(5))];if(c.regular)return `转正考核（${y}年${m}月发起）`;return periodLabel(c.month)+(c.month>='2026-12'&&m%3===0?` · 含第${'一二三四'[m/3-1]}季度考核`:'');}
export const cycleShort=c=>!c?'':c.regular?c.month+' 转正考核':c.month;

// 考核截止日：次月第5个工作日。
export function fifthWorkday(m,calendar={}){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(m))throw new AppError('月份无效',400);let d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);let count=0;for(let i=0;i<70;i++){const key=d.toISOString().slice(0,10),over=calendar[key];if(over===true||(over!==false&&d.getUTCDay()!==0&&d.getUTCDay()!==6))count++;if(count===5)return key;d.setUTCDate(d.getUTCDate()+1);}throw new AppError('日历配置异常');}
