import {canReadFull} from './data-access.mjs';
import {isQuarter} from './assess-kind.mjs';
import {moduleEnabled,hasModuleExemptions,availableModules} from './module-policy.mjs';
// Published / archived results for the results query page, read from the frozen calculation snapshot.
// Employees get their own results; managers, HRBPs, viewers and admins get what canReadFull allows.
// Every item is on a 100-point scale: work task (OKR) score, quality, cross-department collaboration and the total.
const round=v=>typeof v==='number'&&Number.isFinite(v)?Math.round(v*100)/100:null;
const scaled=v=>typeof v==='number'&&Number.isFinite(v)?v*10:null;
export const RESULT_ITEMS=['total','work','quality','collaboration'];
export function resultScores(a){
 const p=a.calculationSnapshot||{},ms=p.moduleScores||null,off=key=>availableModules(a).includes(key)&&!moduleEnabled(a,key);
 const work=off('okr')?null:round(ms?.okr??p.hrbpOkr??scaled(p.okr));
 const quality=off('quality')?null:round(ms?.quality??p.quality);
 const collaboration=off('collaboration')?null:round(ms&&'collaboration' in ms?ms.collaboration:scaled(p.collaboration));
 const total=hasModuleExemptions(a)||a.assessmentScope==='ratings_only'?null:round(a.finalScore);
 return {total,work,quality,collaboration,...(isQuarter(a)?{profit:round(scaled(p.profit)),talent:round(scaled(p.talent))}:{})};
}
export function resultHistory(s,u){
 const month=id=>s.cycles.find(c=>c.id===id)?.month||null;
 return s.assessments.filter(a=>['published','archived'].includes(a.status)&&(a.employeeId===u.id||canReadFull(s,u,a))).map(a=>({
  id:a.id,employeeId:a.employeeId,name:a.employeeName,department:a.department||'',position:a.position||'',month:month(a.cycleId),status:a.status,...(a.kind?{kind:a.kind,quarter:a.quarter}:{}),
  scope:a.assessmentScope||'full',grade:a.grade||a.calculationSnapshot?.grade||'',publishedAt:a.publishedAt||null,unread:a.employeeId===u.id&&a.status==='published'&&a.resultViewedAt===null,scores:resultScores(a),sheet:a.formVersion==='okr-form-v1'
 })).filter(r=>r.month).sort((x,y)=>x.month.localeCompare(y.month)||x.name.localeCompare(y.name,'zh-CN'));
}
