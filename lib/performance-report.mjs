import {canReadFull,canReadAllResults} from './data-access.mjs';
import {resultScores,RESULT_ITEMS} from './result-history.mjs';
import {personDepartments} from './department-path.mjs';
import {assessmentWorkflowEnabled} from './assessment-eligibility.mjs';
import {personDepartments as chainOf} from './department-path.mjs';
// Performance reports for result viewers (CEO / HR head), admins and HRBPs (their own scope).
// The server sends one record per in-scope form (person × month) with its department chain; the page filters by
// department level, employees, month range and items, then summarises with buildReport() below.
// Scores come from frozen calculation snapshots of published / archived forms; in-progress forms only count as progress.
const round=v=>v===null||!Number.isFinite(v)?null:Math.round(v*10)/10;
const avg=list=>{const xs=list.filter(v=>typeof v==='number'&&Number.isFinite(v));return xs.length?round(xs.reduce((a,b)=>a+b,0)/xs.length):null;};
const median=list=>{const xs=list.filter(v=>typeof v==='number').sort((a,b)=>a-b);if(!xs.length)return null;const m=xs.length>>1;return round(xs.length%2?xs[m]:(xs[m-1]+xs[m])/2);};
export const SCORE_BANDS=[['≥90',90,Infinity],['80—89',80,90],['70—79',70,80],['60—69',60,70],['<60',-Infinity,60]];
export const REPORT_ITEMS=[['total','总分'],['work','工作任务得分'],['quality','综合素质得分'],['collaboration','跨部门得分']];
export const DEPT_LEVELS=[[0,'公司级'],[1,'一级部门'],[2,'二级部门'],[3,'三级部门']];
export const reportViewer=(s,u)=>canReadAllResults(u)||!!u.roles?.includes('hrbp');
const NO_DEPT='未设置部门';
function departmentChain(s,a){
 const p=s.people.find(p=>p.id===a.employeeId),path=a.departmentPath||a.hrbpAssignmentSnapshot?.departmentPath;
 const chain=personDepartments(path?{departmentPath:path,dept:a.department}:(p||{dept:a.department})).map(d=>d.name).filter(Boolean);
 return chain.length?chain:[a.department||NO_DEPT];
}
export function performanceReports(s,u){
 if(!reportViewer(s,u))return null;
 const all=canReadAllResults(u),inScope=a=>all||canReadFull(s,u,a);
 const cycles=[...s.cycles].sort((a,b)=>a.month.localeCompare(b.month));
 // An imported score replaces an unfinished (still active) system form of the same person and month.
 const imported=new Set((s.historyScores||[]).map(e=>e.employeeId+'|'+e.month));
 const out=cycles.map(c=>({cycleId:c.id,month:c.month,due:c.due||'',
  excluded:(s.rosterExclusions||[]).filter(x=>x.cycleId===c.id&&(all||(x.assessment&&canReadFull(s,u,x.assessment)))).length,
  records:s.assessments.filter(a=>a.cycleId===c.id&&inScope(a)&&(a.status!=='active'||assessmentWorkflowEnabled(s,a))&&!(a.status==='active'&&imported.has(a.employeeId+'|'+c.month))).map(a=>{const done=a.status!=='active';
   return {id:a.id,employeeId:a.employeeId,name:a.employeeName,path:departmentChain(s,a),status:a.status,grade:done?(a.grade||a.calculationSnapshot?.grade||''):'',scores:done?resultScores(a):null};})}));
 // 历史绩效导入: past scores imported by HRBPs / admins, status 'imported'. A person-month with a published system result is skipped.
 const hasForm=new Set(s.assessments.filter(a=>a.status!=='active').map(a=>a.employeeId+'|'+(s.cycles.find(c=>c.id===a.cycleId)?.month||'')));
 for(const e of s.historyScores||[]){
  const p=s.people.find(p=>p.id===e.employeeId);if(!all&&p?.hrbpId!==u.id)continue;if(hasForm.has(e.employeeId+'|'+e.month))continue;
  let c=out.find(c=>c.month===e.month);if(!c){c={cycleId:'history-'+e.month,month:e.month,due:'',excluded:0,records:[],history:true};out.push(c);}
  const chain=chainOf({departmentPath:e.departmentPath||p?.departmentPath,dept:e.dept||p?.dept}).map(d=>d.name).filter(Boolean);
  c.records.push({id:'history:'+e.id,employeeId:e.employeeId,name:e.name||p?.name||'',path:chain.length?chain:[e.dept||NO_DEPT],status:'imported',grade:e.grade||'',scores:{total:e.scores.total,work:e.scores.work??null,quality:e.scores.quality??null,collaboration:e.scores.collaboration??null},note:e.note||''});
 }
 return {scope:all?'company':'hrbp',cycles:out.sort((a,b)=>a.month.localeCompare(b.month))};
}
// ---- Filtering and summarising (pure; used by the report page) ----
export const deptKey=(path,level)=>level<=0?'':path.slice(0,level).join(' > ');
// Departments available at a level, from the records in the chosen months.
export function departmentOptions(records,level){
 if(level<=0)return [];const set=new Set();for(const r of records)if(r.path.length>=level)set.add(deptKey(r.path,level));
 return [...set].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));
}
function itemAverages(rows){return Object.fromEntries(RESULT_ITEMS.map(k=>[k,avg(rows.map(r=>r.scores?.[k]))]));}
function gradeCounts(rows){const c={};for(const r of rows)if(r.grade)c[r.grade]=(c[r.grade]||0)+1;return c;}
function summary(records){
 const done=records.filter(r=>r.status!=='active'),totals=done.map(r=>r.scores?.total).filter(v=>typeof v==='number');
 return {forms:records.length,people:new Set(records.map(r=>r.employeeId)).size,published:done.length,inProgress:records.length-done.length,
  total:{avg:avg(totals),median:median(totals),max:totals.length?Math.max(...totals):null,min:totals.length?Math.min(...totals):null,scored:totals.length},
  items:itemAverages(done),grades:gradeCounts(done),bands:SCORE_BANDS.map(([label,lo,hi])=>({label,count:totals.filter(v=>v>=lo&&v<hi).length}))};
}
// filters: {from,to (months, inclusive), level (0-3), dept (key at that level), employees (ids; empty = all)}
export function buildReport(rep,{from='',to='',level=0,dept='',employees=[]}={}){
 const cycles=(rep?.cycles||[]).filter(c=>(!from||c.month>=from)&&(!to||c.month<=to));
 const pick=new Set(employees),inDept=r=>level<=0||!dept||deptKey(r.path,level)===dept,keep=r=>inDept(r)&&(!pick.size||pick.has(r.employeeId));
 const tag=(c,r)=>({...r,month:c.month,department:r.path.join(' > ')});
 const records=cycles.flatMap(c=>c.records.filter(keep).map(r=>tag(c,r)));
 // Same-length period just before the range, for comparison.
 const all=rep?.cycles||[],first=all.findIndex(c=>c===cycles[0]),prevCycles=first>0?all.slice(Math.max(0,first-cycles.length),first):[];
 const prevRecords=prevCycles.flatMap(c=>c.records.filter(keep).map(r=>tag(c,r)));
 // Compare the next level down inside the chosen department (company → 一级部门 …).
 const sub=level+1,groups=new Map();for(const r of records){const name=r.path.length>=sub?r.path[sub-1]:(r.path.at(-1)||NO_DEPT)+'（本级）';if(!groups.has(name))groups.set(name,[]);groups.get(name).push(r);}
 const departments=[...groups].map(([name,list])=>({name,...summary(list),people:list.slice().sort((x,y)=>(y.scores?.total??-1)-(x.scores?.total??-1)||x.name.localeCompare(y.name,'zh-CN')||x.month.localeCompare(y.month))})).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true}));
 const ranked=records.filter(r=>r.status!=='active'&&typeof r.scores?.total==='number').sort((a,b)=>b.scores.total-a.scores.total);
 const excluded=level<=0&&!pick.size?cycles.reduce((n,c)=>n+(c.excluded||0),0):null;
 return {months:cycles.map(c=>c.month),prevMonths:prevCycles.map(c=>c.month),due:cycles.length===1?cycles[0].due:'',excluded,...summary(records),prev:prevRecords.length?summary(prevRecords):null,
  trend:cycles.map(c=>({month:c.month,...summary(records.filter(r=>r.month===c.month)).items,published:records.filter(r=>r.month===c.month&&r.status!=='active').length})),
  departments,subLevel:sub,records:records.sort((a,b)=>a.department.localeCompare(b.department,'zh-CN')||a.name.localeCompare(b.name,'zh-CN')||a.month.localeCompare(b.month)),
  top:ranked.slice(0,5),attention:ranked.filter(r=>r.scores.total<70).slice(-5).reverse()};
}
