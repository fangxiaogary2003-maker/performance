import {isHrbpOf} from './hrbp-of.mjs';
// 历史绩效导入: HRBPs (their own people) and admins import employees' past monthly scores from before the system,
// so 绩效报告 can show them next to system results. Imported scores are stored apart from assessment forms
// (s.historyScores, one entry per person × month) and never change forms, scoring, publishing or archives.
// A month that already has a system form for the person is not importable: the system result wins.
import {ensure} from './errors.mjs';
import {personDepartments} from './department-path.mjs';
import {assessmentMonthNow} from './assessment-period.mjs';
import {staffCategory} from './employment-type.mjs';
import {evaluateProductionGrade} from './grade-policy.mjs';

export const HISTORY_HEADERS=['员工ID','姓名','部门','考核月份（YYYY-MM）','总分','工作任务得分','综合素质得分','跨部门得分','等级','备注'];
export const HISTORY_ITEMS=[['total','总分'],['work','工作任务得分'],['quality','综合素质得分'],['collaboration','跨部门得分']];
export const HISTORY_MAX_ROWS=2000;
// 产线员工导入：只有总分；等级按产线标准自动判定（98 优秀，95 良好，90 合格，<90 不合格），报告中归入产线员工。
export const PRODUCTION_HEADERS=['员工ID','姓名','部门','考核月份（YYYY-MM）','总分','备注'];
export const productionGrade=total=>typeof total==='number'&&Number.isFinite(total)?evaluateProductionGrade({total}).grade:'';
const TOTAL_MAX=150,ITEM_MAX=100;
const isAdmin=u=>!!u?.roles?.includes('admin');
const deptText=p=>{const chain=personDepartments(p||{}).map(d=>d.name).filter(Boolean);return chain.length?chain.join(' > '):(p?.dept||'');};

export const historyImporter=(s,u)=>!s.pilotWorkspace&&(isAdmin(u)||!!u?.roles?.includes('hrbp'));
// People this user may import for: admins everyone; an HRBP the people whose current HRBP they are (not themselves).
export function historyPeople(s,u){
 if(!historyImporter(s,u))return [];
 return s.people.filter(p=>isAdmin(u)||(isHrbpOf(u,p)&&p.id!==u.id)).map(p=>({id:p.id,name:p.name,department:deptText(p),active:p.active!==false,category:staffCategory(p)}))
  .sort((a,b)=>Number(b.active)-Number(a.active)||a.department.localeCompare(b.department,'zh-CN')||a.name.localeCompare(b.name,'zh-CN'));
}
export const canManageHistory=(s,u,e)=>!!e&&historyImporter(s,u)&&(isAdmin(u)||e.importedBy===u.id||s.people.find(p=>p.id===e.employeeId)?.hrbpId===u.id);

export const monthProblem=(month,today)=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')?'考核月份须为 YYYY-MM，例如 2026-05':month<'2000-01'?'考核月份过早':today&&month>today.slice(0,7)?'不能导入未来月份':null;
// A published / archived system result always wins. A form still in progress blocks the current assessment month, but an earlier
// month the system never completed (e.g. 2026-10, used for system testing) may be imported; the report then shows the import.
export function systemFormProblem(s,personId,month,now){
 const ids=new Set(s.cycles.filter(c=>c.month===month&&!c.regular).map(c=>c.id)),forms=s.assessments.filter(a=>a.employeeId===personId&&ids.has(a.cycleId));
 if(forms.some(a=>a.status==='published'||a.status==='archived'))return '该月系统考核已发布，以系统结果为准';
 if(forms.length&&month>=assessmentMonthNow(now?new Date(now):new Date()))return '该月系统考核正在进行，不能导入';
 return null;
}
export function scoresProblem(sc){
 if(!sc||typeof sc!=='object')return '请填写总分';
 if(!(typeof sc.total==='number'&&Number.isFinite(sc.total)&&sc.total>=0&&sc.total<=TOTAL_MAX))return '总分须为 0—'+TOTAL_MAX+' 的数字';
 for(const [k,label] of HISTORY_ITEMS.slice(1)){const v=sc[k];if(v!==null&&v!==undefined&&!(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=ITEM_MAX))return label+'须为 0—'+ITEM_MAX+' 的数字';}
 return null;
}
export const historyTemplateRows=people=>[HISTORY_HEADERS,...people.filter(p=>p.active).map(p=>[p.id,p.name,p.department,'','','','','','',''])];
// 产线模板列出已标记为产线员工的在职人员；未标记的可自行补行填写姓名或员工ID。
export const productionTemplateRows=people=>[PRODUCTION_HEADERS,...people.filter(p=>p.active&&p.category==='production').map(p=>[p.id,p.name,p.department,'','',''])];

const num=raw=>{const t=String(raw??'').trim().replace(/分$/,'');return t===''?null:/^\d+(\.\d+)?$/.test(t)?Math.round(Number(t)*100)/100:NaN;};
// Excel may turn 2026-05 into a date serial (46143) or 2026/5/1; accept those and 2026.05 / 2026年5月.
export function normalizeMonth(raw){
 const t=String(raw??'').trim();if(!t)return '';
 if(/^\d{5}(\.\d+)?$/.test(t)){const d=new Date(Date.UTC(1899,11,30)+Math.floor(Number(t))*86400000);return d.toISOString().slice(0,7);}
 const m=t.match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})/);return m?m[1]+'-'+m[2].padStart(2,'0'):t;
}
function columns(header){
 const find=re=>header.findIndex(h=>re.test(String(h||'').trim()));
 return {id:find(/员工ID|员工编号|工号|^ID$/i),name:find(/姓名|^员工$/),dept:find(/部门/),month:find(/月份|考核月|^月$/),total:find(/^总分|最终得分|^得分$|^绩效得分/),
  work:find(/工作任务|OKR/i),quality:find(/综合素质/),collaboration:find(/跨部门/),grade:find(/等级|评级/),note:find(/备注|说明/)};
}
// Match parsed rows to people. Each result: {line,name,department?,personId?,month,scores?,grade,note,previous?,problem?,skip?}
// removed: line numbers the user deleted from the preview; they are left out and the rest is re-checked (e.g. duplicates).
export function matchHistoryRows(table,people,{s,today,removed=[],kind=''}={}){
 if(!table.length)return [];
 const production=kind==='production';let start=0,col=columns(table[0]);
 if(col.total>=0&&col.month>=0&&(col.id>=0||col.name>=0))start=1;else col=production?{id:0,name:1,dept:2,month:3,total:4,work:-1,quality:-1,collaboration:-1,grade:-1,note:5}:{id:0,name:1,dept:2,month:3,total:4,work:5,quality:6,collaboration:7,grade:8,note:9};
 if(production)Object.assign(col,{work:-1,quality:-1,collaboration:-1,grade:-1});
 const cell=(r,i)=>i>=0?String(r[i]??'').trim():'';
 const byId=new Map(people.map(p=>[String(p.id),p])),byName=new Map();for(const p of people)byName.set(p.name,[...(byName.get(p.name)||[]),p]);
 const existing=new Map((s?.historyScores||[]).map(e=>[e.employeeId+'|'+e.month,e]));
 const seen=new Set(),out=[];
 for(let i=start;i<table.length;i++){
  if(removed.includes(i+1))continue;
  const r=table[i],idv=cell(r,col.id),name=cell(r,col.name),dept=cell(r,col.dept),month=normalizeMonth(cell(r,col.month)),rawTotal=cell(r,col.total);
  const item={line:i+1,name:name||idv,month,input:rawTotal,grade:cell(r,col.grade).slice(0,20),note:cell(r,col.note)};
  if(!rawTotal&&!month){item.skip=true;item.problem='未填写月份和总分，跳过';out.push(item);continue;}
  let p=idv?byId.get(idv):null;
  if(!p&&name){let same=byName.get(name)||[];if(same.length>1&&dept)same=same.filter(x=>x.department===dept||x.department.endsWith(dept));if(same.length>1){item.problem='有同名员工，请填写员工ID';out.push(item);continue;}p=same[0];}
  if(!p){item.problem='不在你可导入的人员范围内';out.push(item);continue;}
  item.name=p.name;item.department=p.department;item.personId=p.id;
  const mp=monthProblem(month,today);if(mp){item.problem=mp;out.push(item);continue;}
  const scores={total:num(rawTotal),work:num(cell(r,col.work)),quality:num(cell(r,col.quality)),collaboration:num(cell(r,col.collaboration))};
  if(Object.values(scores).some(Number.isNaN)){item.problem='分数须为数字';out.push(item);continue;}
  const sp=scoresProblem(scores);if(sp){item.problem=sp;out.push(item);continue;}
  if(item.note.length>500){item.problem='备注最多500字';out.push(item);continue;}
  if(s){const fp=systemFormProblem(s,p.id,month,today);if(fp){item.problem=fp;out.push(item);continue;}}
  const key=p.id+'|'+month;if(seen.has(key)){item.problem='与前面的行重复（同一员工同一月份）';out.push(item);continue;}
  seen.add(key);item.scores=scores;if(production){item.category='production';item.grade=productionGrade(scores.total);}item.previous=existing.get(key)?.scores?.total??null;out.push(item);
 }
 return out;
}

// 单条在线录入: check one entry typed in the form (string inputs) with the same rules as a file row.
// Returns {item} ready for importHistoryScores, or {problem}.
export function prepareSingleEntry(entry,people,{s,today}={}){
 const p=people.find(p=>p.id===entry?.personId);if(!p)return {problem:'请选择员工'};
 const month=normalizeMonth(entry.month);const mp=monthProblem(month,today);if(mp)return {problem:mp};
 const production=entry.category==='production';
 const scores=production?{total:num(entry.total),work:null,quality:null,collaboration:null}:{total:num(entry.total),work:num(entry.work),quality:num(entry.quality),collaboration:num(entry.collaboration)};
 if(scores.total===null)return {problem:'请填写总分'};if(Object.values(scores).some(Number.isNaN))return {problem:'分数须为数字'};
 const sp=scoresProblem(scores);if(sp)return {problem:sp};
 const grade=production?productionGrade(scores.total):String(entry.grade||'').trim(),note=String(entry.note||'').trim();if(grade.length>20)return {problem:'等级最多20字'};if(note.length>500)return {problem:'备注最多500字'};
 if(s){const fp=systemFormProblem(s,p.id,month,today);if(fp)return {problem:fp};}
 const previous=(s?.historyScores||[]).find(e=>e.employeeId===p.id&&e.month===month)?.scores?.total??null;
 return {item:{personId:p.id,month,scores,grade,note,...(production?{category:'production'}:{})},person:p,previous};
}
// Server side: apply all rows or none; every row is re-checked against the live state.
export function importHistoryScores(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不导入历史绩效',403);
 ensure(historyImporter(s,u),'仅HRBP或管理员可以导入历史绩效',403);
 ensure(Array.isArray(b.items)&&b.items.length>0&&b.items.length<=HISTORY_MAX_ROWS,'请导入 1—'+HISTORY_MAX_ROWS+' 条历史得分');
 const allowed=new Set(historyPeople(s,u).map(p=>p.id)),keys=new Set(),plan=[];
 for(const [i,it] of b.items.entries()){
  const p=s.people.find(p=>p.id===it?.personId),who=(p?.name||('第'+(i+1)+'条'))+(it?.month?' '+it.month:'');
  ensure(p,who+'：人员不存在',404);ensure(allowed.has(p.id),who+'：不是你负责的员工',403);
  const mp=monthProblem(it.month,at);ensure(!mp,who+'：'+mp);
  const production=it.category==='production';
  const scores=production?{total:it.scores?.total,work:null,quality:null,collaboration:null}:{total:it.scores?.total,work:it.scores?.work??null,quality:it.scores?.quality??null,collaboration:it.scores?.collaboration??null};
  const sp=scoresProblem(scores);ensure(!sp,who+'：'+sp);
  const fp=systemFormProblem(s,p.id,it.month,at);ensure(!fp,who+'：'+fp,409);
  ensure(it.grade==null||(typeof it.grade==='string'&&it.grade.length<=20),who+'：等级最多20字');
  ensure(it.note==null||(typeof it.note==='string'&&it.note.length<=500),who+'：备注最多500字');
  const key=p.id+'|'+it.month;ensure(!keys.has(key),who+'：重复导入',400);keys.add(key);
  plan.push([p,{...it,grade:production?productionGrade(scores.total):it.grade},scores,production]);
 }
 s.historyScores||=[];const batchId=crypto.randomUUID();let replaced=0;
 for(const [p,it,scores,production] of plan){
  const entry={...(production?{category:'production'}:{}),id:crypto.randomUUID(),employeeId:p.id,name:p.name,department:deptText(p),departmentPath:p.departmentPath||'',dept:p.dept||'',month:it.month,scores,grade:(it.grade||'').trim(),note:(it.note||'').trim(),importedBy:u.id,importedByName:u.name,importedAt:at,batchId};
  const old=s.historyScores.findIndex(e=>e.employeeId===p.id&&e.month===it.month);
  if(old>=0){const prev=s.historyScores[old];entry.replacedVersions=[...(prev.replacedVersions||[]),{scores:prev.scores,grade:prev.grade,note:prev.note,category:prev.category,importedBy:prev.importedBy,importedByName:prev.importedByName,importedAt:prev.importedAt}].slice(-10);s.historyScores[old]=entry;replaced++;}
  else s.historyScores.push(entry);
 }
 return {count:plan.length,replaced,batchId};
}
export function deleteHistoryScores(s,u,b){
 ensure(Array.isArray(b.ids)&&b.ids.length>0&&b.ids.length<=HISTORY_MAX_ROWS,'请选择要删除的历史得分');
 const list=s.historyScores||[];
 for(const id of b.ids){const e=list.find(e=>e.id===id);ensure(e,'记录不存在，请刷新后核对',404);ensure(canManageHistory(s,u,e),(e.name||'')+'：无权删除这条记录',403);}
 const drop=new Set(b.ids);s.historyScores=list.filter(e=>!drop.has(e.id));return b.ids.length;
}
export function historyMutate(s,u,action,b,at){
 if(action==='importHistoryScores'){const r=importHistoryScores(s,u,b,at);return {target:r.batchId,summary:{count:r.count,replaced:r.replaced}};}
 if(action==='deleteHistoryScores'){const n=deleteHistoryScores(s,u,b);return {target:b.ids.join(','),summary:{count:n}};}
 return null;
}
// Page data: the people the user may import for and the imported records they can manage.
export function historyView(s,u){
 if(!historyImporter(s,u))return null;
 return {people:historyPeople(s,u),records:(s.historyScores||[]).filter(e=>canManageHistory(s,u,e)).map(e=>({...e,replacedVersions:undefined,replacedCount:e.replacedVersions?.length||0}))
  .sort((a,b)=>b.month.localeCompare(a.month)||a.department.localeCompare(b.department,'zh-CN')||a.name.localeCompare(b.name,'zh-CN'))};
}
