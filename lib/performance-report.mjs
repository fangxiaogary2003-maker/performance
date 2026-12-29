import {isHrbpOf} from './hrbp-of.mjs';
import {isRegular} from './assess-kind.mjs';
import {canReadFull,canReadAllResults,managedPeople} from './data-access.mjs';
import {resultScores,RESULT_ITEMS} from './result-history.mjs';
import {personDepartments} from './department-path.mjs';
import {assessmentWorkflowEnabled} from './assessment-eligibility.mjs';
import {staffCategory,employmentType} from './employment-type.mjs';
import {historyType,historyKind} from './history-import.mjs';
import {personDepartments as chainOf} from './department-path.mjs';
// Performance reports for result viewers (CEO / HR head), admins, HRBPs (their own scope) and managers (the people they manage).
// The server sends one record per in-scope form (person × month) with its department chain; the page filters by
// department level, employees, month range and items, then summarises with buildReport() below.
// Scores come from frozen calculation snapshots of published / archived forms; in-progress forms only count as progress.
const round=v=>v===null||!Number.isFinite(v)?null:Math.round(v*10)/10;
const avg=list=>{const xs=list.filter(v=>typeof v==='number'&&Number.isFinite(v));return xs.length?round(xs.reduce((a,b)=>a+b,0)/xs.length):null;};
const median=list=>{const xs=list.filter(v=>typeof v==='number').sort((a,b)=>a-b);if(!xs.length)return null;const m=xs.length>>1;return round(xs.length%2?xs[m]:(xs[m-1]+xs[m])/2);};
export const SCORE_BANDS=[['≥90',90,Infinity],['80—89',80,90],['70—79',70,80],['60—69',60,70],['<60',-Infinity,60]];
export const REPORT_ITEMS=[['total','总分'],['work','工作任务得分'],['quality','综合素质得分'],['collaboration','跨部门得分']];
export const DEPT_LEVELS=[[0,'公司级'],[1,'一级部门'],[2,'二级部门'],[3,'三级部门']];
const managesForm=(u,a)=>a.managerId===u.id&&a.employeeId!==u.id;
export const reportViewer=(s,u)=>canReadAllResults(u)||!!u.roles?.includes('hrbp')||s.assessments.some(a=>managesForm(u,a))||managedPeople(s,u).size>0;
const NO_DEPT='未设置部门';
function departmentChain(s,a){
 const p=s.people.find(p=>p.id===a.employeeId),path=a.departmentPath||a.hrbpAssignmentSnapshot?.departmentPath;
 const chain=personDepartments(path?{departmentPath:path,dept:a.department}:(p||{dept:a.department})).map(d=>d.name).filter(Boolean);
 return chain.length?chain:[a.department||NO_DEPT];
}
export function performanceReports(s,u){
 if(!reportViewer(s,u))return null;
 const all=canReadAllResults(u),hrbp=!!u.roles?.includes('hrbp'),team=all?new Set():managedPeople(s,u),inScope=a=>all||team.has(a.employeeId)||(hrbp?canReadFull(s,u,a):managesForm(u,a));
 // 转正考核考的是整个试用期，不计入按月的绩效报告，在“已完成”和发布页查看。
 const cycles=s.cycles.filter(c=>!c.regular).sort((a,b)=>a.month.localeCompare(b.month));
 // An imported score replaces an unfinished (still active) system form of the same person and month.
 const imported=new Set((s.historyScores||[]).filter(e=>historyKind(e)!=='regular').map(e=>e.employeeId+'|'+e.month));
 const out=cycles.map(c=>({cycleId:c.id,month:c.month,due:c.due||'',
  excluded:(s.rosterExclusions||[]).filter(x=>x.cycleId===c.id&&(all||(x.assessment&&inScope(x.assessment)))).length,
  records:s.assessments.filter(a=>a.cycleId===c.id&&inScope(a)&&(a.status!=='active'||assessmentWorkflowEnabled(s,a))&&!(a.status==='active'&&imported.has(a.employeeId+'|'+c.month))).map(a=>{const done=a.status!=='active';
   return {id:a.id,employeeId:a.employeeId,name:a.employeeName,path:departmentChain(s,a),category:(done&&a.calculationSnapshot?.staffCategory)||staffCategory(s.people.find(p=>p.id===a.employeeId)),status:a.status,etype:(done&&a.calculationSnapshot?.employmentType)||employmentType(s.people.find(p=>p.id===a.employeeId)),...(a.kind?{kind:a.kind}:{}),grade:done?(a.grade||a.calculationSnapshot?.grade||''):'',scores:done?resultScores(a):null};})}));
 // 历史绩效导入: past scores imported by HRBPs / admins, status 'imported'. A person-month with a published system result is skipped.
 const hasForm=new Set(s.assessments.filter(a=>a.status!=='active'&&!isRegular(a)).map(a=>a.employeeId+'|'+(s.cycles.find(c=>c.id===a.cycleId)?.month||'')));
 // 导入的转正考核与系统内的转正考核一样，不计入按月统计，单独列出。
 const regulars=[],regularForms=new Set(s.assessments.filter(a=>a.status!=='active'&&isRegular(a)).map(a=>a.employeeId+'|'+(s.cycles.find(c=>c.id===a.cycleId)?.month||'')));
 for(const e of s.historyScores||[]){
  const p=s.people.find(p=>p.id===e.employeeId);if(!all&&!team.has(e.employeeId)&&!isHrbpOf(u,p))continue;const type=historyType(e,p),kind=historyKind(e),regular=kind==='regular';if((regular?regularForms:hasForm).has(e.employeeId+'|'+e.month))continue;
  let c=regular?{records:regulars}:out.find(c=>c.month===e.month);if(!c){c={cycleId:'history-'+e.month,month:e.month,due:'',excluded:0,records:[],history:true};out.push(c);}
  const chain=chainOf({departmentPath:e.departmentPath||p?.departmentPath,dept:e.dept||p?.dept}).map(d=>d.name).filter(Boolean);
  c.records.push({...(regular?{month:e.month}:{}),id:'history:'+e.id,employeeId:e.employeeId,name:e.name||p?.name||'',path:chain.length?chain:[e.dept||NO_DEPT],category:type==='production'?'production':'staff',etype:type==='probation'?'probation':'regular',...(kind!=='monthly'?{kind}:{}),status:'imported',grade:e.grade||'',scores:{total:e.scores.total,work:e.scores.work??null,quality:e.scores.quality??null,collaboration:e.scores.collaboration??null,...(kind==='quarter'?{profit:e.scores.profit??null,talent:e.scores.talent??null}:{})},note:all||hrbp?e.note||'':''});
 }
 return {scope:all?'company':hrbp?'hrbp':'team',cycles:out.sort((a,b)=>a.month.localeCompare(b.month)),regulars:regulars.sort((a,b)=>a.month.localeCompare(b.month)||a.name.localeCompare(b.name,'zh-CN'))};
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
// 职员与产线员工分开统计：category 为 'staff' / 'production'，为空时不区分。
export const REPORT_POPULATIONS=[['staff','职员'],['production','产线员工']];
export function reportFor(rep,category){if(!rep||!category)return rep;return {...rep,regulars:(rep.regulars||[]).filter(r=>(r.category||'staff')===category),cycles:rep.cycles.map(c=>({...c,records:c.records.filter(r=>(r.category||'staff')===category)}))};}
// 需关注：职员任何一项（总分、工作任务、综合素质、跨部门，百分制）低于 75 分；产线员工总分低于 90 分。
export const ATTENTION_ITEM_BELOW=75;
export function attentionOf(r,{attentionBelow,itemBelow}={}){
 if(typeof itemBelow==='number')return REPORT_ITEMS.filter(([k])=>typeof r.scores?.[k]==='number'&&r.scores[k]<itemBelow).map(([k,label])=>({key:k,label,score:r.scores[k]}));
 return typeof attentionBelow==='number'&&r.scores?.total<attentionBelow?[{key:'total',label:'总分',score:r.scores.total}]:[];
}
export function buildReport(rep,{from='',to='',level=0,dept='',employees=[],attentionBelow=null,attentionItemBelow=ATTENTION_ITEM_BELOW}={}){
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
  top:ranked.slice(0,5),attention:ranked.map(r=>({...r,low:attentionOf(r,typeof attentionBelow==='number'?{attentionBelow}:{itemBelow:attentionItemBelow})})).filter(r=>r.low.length)
   .sort((a,b)=>Math.min(...a.low.map(x=>x.score))-Math.min(...b.low.map(x=>x.score))||a.name.localeCompare(b.name,'zh-CN'))};
}

// ---- Report areas (pure): employees, monthly averages, single items ----
// All take buildReport(...).records (already filtered by month range / department) and use finished results only.
const finished=records=>records.filter(r=>r.status!=='active'&&r.scores);
const val=(r,k)=>typeof r.scores?.[k]==='number'&&Number.isFinite(r.scores[k])?r.scores[k]:null;
// One row per employee: averages of each item over the chosen months.
export function personSummaries(records){
 const m=new Map();
 for(const r of finished(records)){if(!m.has(r.employeeId))m.set(r.employeeId,{employeeId:r.employeeId,name:r.name,department:r.department,rows:[]});const p=m.get(r.employeeId);p.rows.push(r);if(r.month>=(p.latest||''))p.department=r.department,p.latest=r.month;}
 return [...m.values()].map(p=>{const totals=p.rows.map(r=>val(r,'total')).filter(v=>v!==null);
  return {employeeId:p.employeeId,name:p.name,department:p.department,months:p.rows.length,avg:Object.fromEntries(RESULT_ITEMS.map(k=>[k,avg(p.rows.map(r=>val(r,k)))])),
   best:totals.length?Math.max(...totals):null,worst:totals.length?Math.min(...totals):null,grades:gradeCounts(p.rows)};});
}
// Rank (1 = highest) of every person by an item's average; ties share a rank.
export function rankBy(people,item='total'){
 const scored=people.filter(p=>p.avg[item]!==null).sort((a,b)=>b.avg[item]-a.avg[item]),rank=new Map();
 scored.forEach((p,i)=>rank.set(p.employeeId,i&&scored[i-1].avg[item]===p.avg[item]?rank.get(scored[i-1].employeeId):i+1));
 return {rank,count:scored.length};
}
// One employee: each month with the department average (same department path, same month) and the overall average.
export function personReport(records,employeeId){
 const done=finished(records),mine=records.filter(r=>r.employeeId===employeeId).sort((a,b)=>a.month.localeCompare(b.month));
 if(!mine.length)return null;
 // Department of the latest finished result (an in-progress form may carry a newer path); rank and averages use it.
 const people=personSummaries(records),me=people.find(p=>p.employeeId===employeeId)||null,dept=me?.department||mine.at(-1).department;
 const deptPeople=people.filter(p=>p.department===dept),overall=rankBy(people),inDept=rankBy(deptPeople);
 const months=mine.map(r=>{const same=done.filter(x=>x.month===r.month);
  return {...r,deptAvg:avg(same.filter(x=>x.department===r.department).map(x=>val(x,'total'))),allAvg:avg(same.map(x=>val(x,'total')))};});
 return {employeeId,name:mine.at(-1).name,department:dept,months,summary:me,
  deptAvg:Object.fromEntries(RESULT_ITEMS.map(k=>[k,avg(done.filter(r=>r.department===dept).map(r=>val(r,k)))])),
  allAvg:Object.fromEntries(RESULT_ITEMS.map(k=>[k,avg(done.map(r=>val(r,k)))])),
  rank:me?{overall:overall.rank.get(employeeId)??null,overallOf:overall.count,dept:inDept.rank.get(employeeId)??null,deptOf:inDept.count}:null};
}
// Per month: count, average / median / highest / lowest total and the item averages.
export function monthStats(records){
 const months=[...new Set(records.map(r=>r.month))].sort();
 return months.map(month=>{const rows=finished(records.filter(r=>r.month===month)),totals=rows.map(r=>val(r,'total')).filter(v=>v!==null);
  return {month,people:new Set(records.filter(r=>r.month===month).map(r=>r.employeeId)).size,finished:rows.length,
   avg:avg(totals),median:median(totals),max:totals.length?Math.max(...totals):null,min:totals.length?Math.min(...totals):null,
   items:Object.fromEntries(RESULT_ITEMS.map(k=>[k,avg(rows.map(r=>val(r,k)))]))};});
}
// One item: distribution in 10-point bins, department averages and the per-employee ranking.
export function itemStats(records,item='total',level=1){
 const rows=finished(records).filter(r=>val(r,item)!==null),values=rows.map(r=>val(r,item));
 const bins=[];for(let lo=0;lo<100;lo+=10)bins.push({label:lo===90?'90+':lo+'—'+(lo+9),lo,hi:lo===90?Infinity:lo+10,count:0});
 for(const v of values){const b=bins.find(b=>v>=b.lo&&v<b.hi)||bins[0];b.count++;}
 const first=bins.findIndex(b=>b.count),last=bins.length-1-[...bins].reverse().findIndex(b=>b.count);
 const groups=new Map();for(const r of rows){const name=r.path?.length>=level?r.path[level-1]:(r.path?.at(-1)||NO_DEPT)+'（本级）';if(!groups.has(name))groups.set(name,[]);groups.get(name).push(val(r,item));}
 const people=personSummaries(records).filter(p=>p.avg[item]!==null),{rank}=rankBy(people,item);
 return {item,count:values.length,avg:avg(values),median:median(values),max:values.length?Math.max(...values):null,min:values.length?Math.min(...values):null,
  bins:first<0?[]:bins.slice(first,last+1).map(({label,count})=>({label,count})),
  departments:[...groups].map(([name,vs])=>({name,avg:avg(vs),count:vs.length})).sort((a,b)=>(b.avg??-1)-(a.avg??-1)),
  ranking:people.map(p=>({...p,value:p.avg[item],rank:rank.get(p.employeeId)})).sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name,'zh-CN'))};
}
// Departments (one level below the chosen scope) × months: average total of finished results.
export function deptMonthMatrix(records,level=0){
 const sub=level+1,months=[...new Set(records.map(r=>r.month))].sort(),rows=new Map();
 for(const r of finished(records)){const v=val(r,'total');if(v===null)continue;const name=r.path?.length>=sub?r.path[sub-1]:(r.path?.at(-1)||NO_DEPT)+'（本级）';
  if(!rows.has(name))rows.set(name,{name,by:{},all:[]});const row=rows.get(name);(row.by[r.month]||=[]).push(v);row.all.push(v);}
 return {months,rows:[...rows.values()].map(r=>({name:r.name,cells:Object.fromEntries(months.map(m=>[m,avg(r.by[m]||[])])),avg:avg(r.all),count:r.all.length})).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true}))};
}
