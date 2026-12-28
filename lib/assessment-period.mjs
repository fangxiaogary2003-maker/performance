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
 for(const month of [assessmentMonthNow(now),currentMonth(now)])if(!s.cycles.some(c=>c.month===month&&!c.regular)){open({month,remindersEnabled:month===currentMonth(now)});changed=true;}
 return changed;
}
// Months shown in pickers, newest first: up to the month being assessed now (a month's own cycle appears once its fill-in month starts).
// A cycle opened in a link or already selected stays visible so the page never loses its selection.
export function visibleCycles(cycles,workMonth,selectedId){const shown=(cycles||[]).filter(c=>c.regular||!workMonth||c.month<=workMonth||c.id===selectedId);return [...(shown.length?shown:(cycles||[]))].sort((a,b)=>Number(!!a.regular)-Number(!!b.regular)||b.month.localeCompare(a.month));}
// 考核期名称：季度末月份同时包含季度考核；转正考核是单独的批次。
export function cycleLabel(c){if(!c)return '未选择月份';const [y,m]=[c.month.slice(0,4),Number(c.month.slice(5))];if(c.regular)return `转正考核（${y}年${m}月发起）`;return periodLabel(c.month)+(c.month>='2026-12'&&m%3===0?` · 含第${'一二三四'[m/3-1]}季度考核`:'');}
export const cycleShort=c=>!c?'':c.regular?c.month+' 转正考核':c.month;
