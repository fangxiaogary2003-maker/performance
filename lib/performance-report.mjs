import {canReadFull,canReadAllResults} from './data-access.mjs';
import {resultScores,RESULT_ITEMS} from './result-history.mjs';
import {personDepartments} from './department-path.mjs';
// Per-cycle performance reports for result viewers (CEO / HR head), admins and HRBPs (their own scope).
// Scores come from frozen calculation snapshots of published / archived forms; in-progress forms only count as progress.
const round=v=>v===null||!Number.isFinite(v)?null:Math.round(v*10)/10;
const avg=list=>{const xs=list.filter(v=>typeof v==='number'&&Number.isFinite(v));return xs.length?round(xs.reduce((a,b)=>a+b,0)/xs.length):null;};
const median=list=>{const xs=list.filter(v=>typeof v==='number').sort((a,b)=>a-b);if(!xs.length)return null;const m=xs.length>>1;return round(xs.length%2?xs[m]:(xs[m-1]+xs[m])/2);};
export const SCORE_BANDS=[['≥90',90,Infinity],['80—89',80,90],['70—79',70,80],['60—69',60,70],['<60',-Infinity,60]];
export const reportViewer=(s,u)=>canReadAllResults(u)||!!u.roles?.includes('hrbp');
function topDepartment(s,a){
 const p=s.people.find(p=>p.id===a.employeeId),path=a.departmentPath||a.hrbpAssignmentSnapshot?.departmentPath;
 const chain=personDepartments(path?{departmentPath:path,dept:a.department}:(p||{dept:a.department}));
 return chain[0]?.name||a.department||'未设置部门';
}
function itemAverages(rows){return Object.fromEntries(RESULT_ITEMS.map(k=>[k,avg(rows.map(r=>r.scores[k]))]));}
function gradeCounts(rows){const c={};for(const r of rows)if(r.grade)c[r.grade]=(c[r.grade]||0)+1;return c;}
export function performanceReports(s,u){
 if(!reportViewer(s,u))return null;
 const all=canReadAllResults(u),inScope=a=>all||canReadFull(s,u,a);
 const cycles=[...s.cycles].sort((a,b)=>a.month.localeCompare(b.month));
 return {scope:all?'company':'hrbp',cycles:cycles.map(c=>{
  const forms=s.assessments.filter(a=>a.cycleId===c.id&&inScope(a));
  const excluded=(s.rosterExclusions||[]).filter(x=>x.cycleId===c.id&&(all||(x.assessment&&canReadFull(s,u,x.assessment)))).length;
  const rows=forms.filter(a=>a.status!=='active').map(a=>({id:a.id,name:a.employeeName,department:topDepartment(s,a),grade:a.grade||a.calculationSnapshot?.grade||'',scores:resultScores(a)}));
  const totals=rows.map(r=>r.scores.total).filter(v=>v!==null);
  const depts=new Map();for(const a of forms){const d=topDepartment(s,a);if(!depts.has(d))depts.set(d,{name:d,forms:0,published:0,rows:[],people:[]});const e=depts.get(d);e.forms++;if(a.status!=='active')e.published++;
   const done=a.status!=='active';e.people.push({id:a.id,name:a.employeeName,department:a.department||'',status:a.status,grade:done?(a.grade||a.calculationSnapshot?.grade||''):'',scores:done?resultScores(a):null});}
  for(const r of rows)depts.get(r.department)?.rows.push(r);
  const ranked=rows.filter(r=>r.scores.total!==null).sort((a,b)=>b.scores.total-a.scores.total);
  return {cycleId:c.id,month:c.month,due:c.due||'',forms:forms.length,published:rows.length,inProgress:forms.length-rows.length,excluded,
   total:{avg:avg(totals),median:median(totals),max:totals.length?Math.max(...totals):null,min:totals.length?Math.min(...totals):null,scored:totals.length},
   items:itemAverages(rows),grades:gradeCounts(rows),
   bands:SCORE_BANDS.map(([label,lo,hi])=>({label,count:totals.filter(v=>v>=lo&&v<hi).length})),
   departments:[...depts.values()].map(d=>({name:d.name,forms:d.forms,published:d.published,items:itemAverages(d.rows),grades:gradeCounts(d.rows),people:d.people.sort((x,y)=>(y.scores?.total??-1)-(x.scores?.total??-1)||x.name.localeCompare(y.name,'zh-CN'))})).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN')),
   top:ranked.slice(0,5).map(r=>({name:r.name,department:r.department,total:r.scores.total,grade:r.grade})),
   attention:ranked.filter(r=>r.scores.total<70).slice(-5).reverse().map(r=>({name:r.name,department:r.department,total:r.scores.total,grade:r.grade}))};
 })};
}
