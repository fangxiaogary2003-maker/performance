import {isHrbpOf} from './hrbp-of.mjs';
// 历史绩效导入: HRBPs (their own people) and admins import employees' past monthly scores from before the system,
// so 绩效报告 can show them next to system results. Imported scores are stored apart from assessment forms
// (s.historyScores, one entry per person × month) and never change forms, scoring, publishing or archives.
// A month that already has a system form for the person is not importable: the system result wins.
import {ensure} from './errors.mjs';
import {personDepartments} from './department-path.mjs';
import {assessmentMonthNow} from './assessment-period.mjs';
import {staffCategory,personType,PERSON_TYPES} from './employment-type.mjs';
import {KIND_LABELS,assessPlan,isRegular,quarterOf,quarterLabel,quarterMonths} from './assess-kind.mjs';
import {evaluateGrade,evaluateProbationGrade,evaluateProductionGrade,gradeBand} from './grade-policy.mjs';
import {MONTHLY_SHARE} from './cycle-rule.mjs';

export const HISTORY_HEADERS=['员工ID','姓名','部门','员工类型','考核周期','考核月份（YYYY-MM，季度填 YYYY-Q3）','总分','工作任务得分','综合素质/价值观得分','跨部门得分','公司季度利润得分','人才建设得分','等级','备注'];
export const HISTORY_ITEMS=[['total','总分'],['work','工作任务得分'],['quality','综合素质得分'],['collaboration','跨部门得分']];
// 只有季度考核才有的项目。
export const HISTORY_QUARTER_ITEMS=[['profit','公司季度利润得分'],['talent','人才建设得分']];
const ALL_ITEMS=[...HISTORY_ITEMS,...HISTORY_QUARTER_ITEMS];
export const HISTORY_MAX_ROWS=2000;
// 产线员工导入：只有总分；等级按产线标准自动判定（98 优秀，95 良好，90 合格，<90 不合格），报告中归入产线员工。
export const PRODUCTION_HEADERS=['员工ID','姓名','部门','考核周期','考核月份（YYYY-MM）','总分','备注'];
export const productionGrade=total=>typeof total==='number'&&Number.isFinite(total)?evaluateProductionGrade({total}).grade:'';
// —— 员工类型、考核周期、考核项目（与系统内考核一致）——
// 产线员工的月度、转正考核只考核工作任务，只有总分；季度考核有五项；其余为工作任务、综合素质、跨部门三项。
const totalOnly=(type,kind)=>type==='production'&&kind!=='quarter';
export const historyItems=(type,kind)=>totalOnly(type,kind)?[]:kind==='quarter'?[...HISTORY_ITEMS.slice(1).map(([k,l])=>[k,k==='quality'?'价值观得分':l]),...HISTORY_QUARTER_ITEMS]:HISTORY_ITEMS.slice(1);
export const historyType=(e,p)=>Object.hasOwn(PERSON_TYPES,e?.type||'')?e.type:e?.category==='production'?'production':personType(p);
export const historyKind=e=>Object.hasOwn(KIND_LABELS,e?.kind||'')?e.kind:'monthly';
// 同一员工同一个月只有月度或季度一条；转正考核单独记录。
export const historyKey=(personId,month,kind)=>personId+'|'+month+(kind==='regular'?'|regular':'');
export const historyPeriod=e=>historyKind(e)==='quarter'?quarterLabel(quarterOf(e.month)):e.month.slice(0,4)+'年'+Number(e.month.slice(5))+'月';
// 等级按员工类型和考核周期判定：季度只看总分；产线、试用期各按自己的标准；正式员工有分项时执行双门槛。
export function historyGrade({type,kind,scores,month}){
 const n=v=>typeof v==='number'&&Number.isFinite(v),{total,work,quality,collaboration}=scores||{};if(!n(total))return '';
 if(kind==='quarter')return gradeBand(total);if(type==='production')return productionGrade(total);if(type==='probation')return evaluateProbationGrade({total}).grade;
 // 只有一项时按这一项检查双门槛；两项都没有时只看总分。
 if(!n(work)&&!n(quality))return gradeBand(total);if(!n(work)||!n(quality)){const only=n(work)?work:quality;return evaluateGrade({total,work:only,quality:only}).grade;}
 const c=n(collaboration)?(month>=MONTHLY_SHARE.from?MONTHLY_SHARE.collaboration:21)/70:0;return evaluateGrade({total,work:work*(1-c)+(c?collaboration*c:0),quality}).grade;
}
const typeProblem=(type,kind)=>kind==='regular'&&type==='regular'?'转正考核只用于试用期员工、产线员工，请核对员工类型':null;
// 填了本考核周期没有的项目时提示，避免导错周期。
function itemsProblem(type,kind,sc){
 const has=k=>sc[k]!==null&&sc[k]!==undefined;
 if(totalOnly(type,kind))return ['quality','collaboration','profit','talent'].some(has)||(has('work')&&sc.work!==sc.total)?'产线员工只考核工作任务，请只填总分':null;
 return kind!=='quarter'&&(has('profit')||has('talent'))?KIND_LABELS[kind]+'没有公司季度利润、人才建设得分，请核对考核周期':null;
}
const pickScores=(type,kind,sc)=>{const none=totalOnly(type,kind),v=k=>none?null:sc?.[k]??null;return {total:sc?.total,work:v('work'),quality:v('quality'),collaboration:v('collaboration'),...(kind==='quarter'?{profit:v('profit'),talent:v('talent')}:{})};};
const parseType=t=>/产线/.test(t)?'production':/试用/.test(t)?'probation':/正式/.test(t)?'regular':null;
const parseKind=t=>/季/.test(t)?'quarter':/转正/.test(t)?'regular':/月/.test(t)?'monthly':null;
const TOTAL_MAX=150,ITEM_MAX=100;
const isAdmin=u=>!!u?.roles?.includes('admin');
const deptText=p=>{const chain=personDepartments(p||{}).map(d=>d.name).filter(Boolean);return chain.length?chain.join(' > '):(p?.dept||'');};

export const historyImporter=(s,u)=>!s.pilotWorkspace&&(isAdmin(u)||!!u?.roles?.includes('hrbp'));
// People this user may import for: admins everyone; an HRBP the people whose current HRBP they are (not themselves).
export function historyPeople(s,u){
 if(!historyImporter(s,u))return [];
 return s.people.filter(p=>isAdmin(u)||(isHrbpOf(u,p)&&p.id!==u.id)).map(p=>({id:p.id,name:p.name,department:deptText(p),active:p.active!==false,category:staffCategory(p),type:personType(p),plan:assessPlan(p)}))
  .sort((a,b)=>Number(b.active)-Number(a.active)||a.department.localeCompare(b.department,'zh-CN')||a.name.localeCompare(b.name,'zh-CN'));
}
export const canManageHistory=(s,u,e)=>!!e&&historyImporter(s,u)&&(isAdmin(u)||isHrbpOf(u,s.people.find(p=>p.id===e.employeeId)));

export const monthProblem=(month,today)=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')?'考核月份须为 YYYY-MM，例如 2026-05':month<'2000-01'?'考核月份过早':today&&month>today.slice(0,7)?'不能导入未来月份':null;
// A published / archived system result always wins. A form still in progress blocks the current assessment month, but an earlier
// month the system never completed (e.g. 2026-10, used for system testing) may be imported; the report then shows the import.
export function systemFormProblem(s,personId,month,now,kind='monthly'){
 const regular=kind==='regular',ids=new Set(s.cycles.filter(c=>c.month===month&&!!c.regular===regular).map(c=>c.id)),forms=s.assessments.filter(a=>a.employeeId===personId&&ids.has(a.cycleId)&&isRegular(a)===regular);
 if(forms.some(a=>a.status==='published'||a.status==='archived'))return '该月系统考核已发布，以系统结果为准';
 if(forms.length&&month>=assessmentMonthNow(now?new Date(now):new Date()))return '该月系统考核正在进行，不能导入';
 return null;
}
export function scoresProblem(sc){
 if(!sc||typeof sc!=='object')return '请填写总分';
 if(!(typeof sc.total==='number'&&Number.isFinite(sc.total)&&sc.total>=0&&sc.total<=TOTAL_MAX))return '总分须为 0—'+TOTAL_MAX+' 的数字';
 for(const [k,label] of ALL_ITEMS.slice(1)){const v=sc[k];if(v!==null&&v!==undefined&&!(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=ITEM_MAX))return label+'须为 0—'+ITEM_MAX+' 的数字';}
 return null;
}
export const historyTemplateRows=people=>[HISTORY_HEADERS,...people.filter(p=>p.active).map(p=>[p.id,p.name,p.department,PERSON_TYPES[p.type||'regular'],KIND_LABELS[p.plan==='quarter'?'quarter':'monthly'],'','','','','','','','',''])];
// 模板附带的填写说明。
export const historyGuideRows=()=>[['考核周期','员工类型','要填的得分','等级留空时自动判定'],
 ['月度考核','正式员工','总分、工作任务、综合素质、跨部门','90优秀，85良好，75合格，70待改进，70以下不合格；分项低于75分时执行双门槛'],
 ['月度考核','试用期员工','总分、工作任务、综合素质、跨部门','80达到转正分数线，75基本符合需改进，75以下试用期不合格'],
 ['月度考核','产线员工','只填总分','98优秀，95良好，90合格，90以下不合格'],
 ['季度考核','各类员工','总分、工作任务、价值观、跨部门、公司季度利润、人才建设','只看总分：90优秀，85良好，75合格，70待改进，70以下不合格'],
 ['转正考核','试用期员工、产线员工','与月度考核相同','与该员工类型的月度考核相同'],
 ['说明','','总分0—150必填；分项为0—100，选填；没有配置跨部门的留空','员工类型留空时按人员管理中的类型；考核周期留空时按月度考核'],
 ['说明','','季度考核的考核月份填 2026-Q3，或该季度内任一月份','同一员工同一个月只能有月度或季度一条，转正考核单独记录']];
// 产线模板列出已标记为产线员工的在职人员；未标记的可自行补行填写姓名或员工ID。
export const productionTemplateRows=people=>[PRODUCTION_HEADERS,...people.filter(p=>p.active&&p.category==='production').map(p=>[p.id,p.name,p.department,KIND_LABELS.monthly,'','',''])];

const num=raw=>{const t=String(raw??'').trim().replace(/分$/,'');return t===''?null:/^\d+(\.\d+)?$/.test(t)?Math.round(Number(t)*100)/100:NaN;};
// Excel may turn 2026-05 into a date serial (46143) or 2026/5/1; accept those and 2026.05 / 2026年5月.
export function normalizeMonth(raw){
 const t=String(raw??'').trim();if(!t)return '';
 if(/^\d{5}(\.\d+)?$/.test(t)){const d=new Date(Date.UTC(1899,11,30)+Math.floor(Number(t))*86400000);return d.toISOString().slice(0,7);}
 const m=t.match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})/);return m?m[1]+'-'+m[2].padStart(2,'0'):t;
}
const QUARTER_TEXT=/^(\d{4})\s*[-/.年]?\s*(?:Q\s*([1-4])|第?\s*([1-4一二三四])\s*季度?)\s*$/i;
// 考核月份：季度考核统一记在季度最后一个月。返回 {kind,month} 或 {problem}。
function periodOf(rawMonth,kind){
 const text=String(rawMonth??'').trim(),q=text.match(QUARTER_TEXT),qn=q&&(q[2]||q[3]);
 if(!q&&/季|Q/i.test(text))return {kind:'quarter',month:'',problem:'季度须写成 2026-Q3 这样的格式'};
 // Excel 会把 2026.10 存成 2026.1，分不清是1月还是10月。
 if(/^\d{4}\.1$/.test(text))return {kind:kind||'monthly',month:'',problem:'“'+text+'”分不清是1月还是10月，请写成 '+text.slice(0,4)+'-01 或 '+text.slice(0,4)+'-10'};
 if(q){if(kind&&kind!=='quarter')return {kind,month:'',problem:KIND_LABELS[kind]+'的考核月份须为 YYYY-MM，例如 2026-05'};return {kind:'quarter',month:quarterMonths(q[1]+'-Q'+('一二三四'.indexOf(qn)+1||qn)).at(-1)};}
 const month=normalizeMonth(rawMonth);return {kind:kind||'monthly',month:kind==='quarter'&&!monthProblem(month)?quarterMonths(quarterOf(month)).at(-1):month};
}
function columns(header){
 const find=re=>header.findIndex(h=>re.test(String(h||'').trim()));
 return {id:find(/员工ID|员工编号|工号|^ID$/i),name:find(/姓名|^员工$/),dept:find(/^(?!.*跨).*部门/),type:find(/(员工|人员)(类型|类别)/),kind:find(/考核(周期|类型|类别)/),month:find(/月份|考核月|^月$/),total:find(/^总分|最终得分|^得分$|^绩效得分/),
  work:find(/工作任务|OKR/i),quality:find(/综合素质|价值观/),collaboration:find(/跨部门/),profit:find(/利润/),talent:find(/人才/),grade:find(/等级|评级/),note:find(/备注|说明/)};
}
// Match parsed rows to people. Each result: {line,name,department?,personId?,month,scores?,grade,note,previous?,problem?,skip?}
// removed: line numbers the user deleted from the preview; they are left out and the rest is re-checked (e.g. duplicates).
export function matchHistoryRows(table,people,{s,today,removed=[],kind=''}={}){
 if(!table.length)return [];
 const production=kind==='production';let start=0,col=columns(table[0]);
 if(col.total>=0&&col.month>=0&&(col.id>=0||col.name>=0))start=1;else col=production?{id:0,name:1,dept:2,month:3,total:4,note:5}:{id:0,name:1,dept:2,month:3,total:4,work:5,quality:6,collaboration:7,grade:8,note:9};
 if(production)Object.assign(col,{type:-1,work:-1,quality:-1,collaboration:-1,profit:-1,talent:-1,grade:-1});
 const cell=(r,i)=>i>=0?String(r[i]??'').trim():'';
 const byId=new Map(people.map(p=>[String(p.id),p])),byName=new Map();for(const p of people)byName.set(p.name,[...(byName.get(p.name)||[]),p]);
 const existing=new Map((s?.historyScores||[]).map(e=>[historyKey(e.employeeId,e.month,e.kind),e]));
 const seen=new Set(),out=[];
 for(let i=start;i<table.length;i++){
  if(removed.includes(i+1))continue;
  const r=table[i],idv=cell(r,col.id),name=cell(r,col.name),dept=cell(r,col.dept),typeText=cell(r,col.type),kindText=cell(r,col.kind),period=periodOf(cell(r,col.month),parseKind(kindText)),{kind:cycleKind,month}=period,rawTotal=cell(r,col.total);
  const item={line:i+1,name:name||idv,month,input:rawTotal,grade:cell(r,col.grade).slice(0,20),note:cell(r,col.note)};
  if(!rawTotal&&!cell(r,col.month)){item.skip=true;item.problem='未填写月份和总分，跳过';out.push(item);continue;}
  let p=idv?byId.get(idv):null;
  if(!p&&name){let same=byName.get(name)||[];if(same.length>1&&dept)same=same.filter(x=>x.department===dept||x.department.endsWith(dept));if(same.length>1){item.problem='有同名员工，请填写员工ID';out.push(item);continue;}p=same[0];}
  if(!p){item.problem='不在你可导入的人员范围内';out.push(item);continue;}
  item.name=p.name;item.department=p.department;item.personId=p.id;
  const type=production?'production':typeText?parseType(typeText):cycleKind==='regular'&&p.type==='regular'?'probation':p.type||'regular';
  const tp=typeText&&!type?'员工类型须为正式员工、试用期员工或产线员工':kindText&&!parseKind(kindText)?'考核周期须为月度考核、季度考核或转正考核':typeProblem(type,cycleKind);
  Object.assign(item,{type:type||'regular',kind:cycleKind});if(tp){item.problem=tp;out.push(item);continue;}
  const mp=period.problem||monthProblem(month,today);if(mp){item.problem=mp;out.push(item);continue;}
  const raw=Object.fromEntries(ALL_ITEMS.map(([k])=>[k,num(k==='total'?rawTotal:cell(r,col[k]))])),scores=raw;
  if(Object.values(scores).some(Number.isNaN)){item.problem='分数须为数字';out.push(item);continue;}
  const sp=scoresProblem(scores)||itemsProblem(type,cycleKind,scores);if(sp){item.problem=sp;out.push(item);continue;}
  if(item.note.length>500){item.problem='备注最多500字';out.push(item);continue;}
  if(s){const fp=systemFormProblem(s,p.id,month,today,cycleKind);if(fp){item.problem=fp;out.push(item);continue;}}
  const key=historyKey(p.id,month,cycleKind);if(seen.has(key)){item.problem='与前面的行重复（同一员工同一月份）';out.push(item);continue;}
  seen.add(key);item.scores=pickScores(type,cycleKind,scores);if(type==='production')item.category='production';Object.assign(item,gradeOf(type,cycleKind,item.scores,month,item.grade));item.previous=existing.get(key)?.scores?.total??null;out.push(item);
 }
 return out;
}

// 表里没有填等级时按标准判定；产线员工一律自动判定。填了的保留原等级，与标准不一致时在预览中提示。
function gradeOf(type,kind,scores,month,given=''){const auto=historyGrade({type,kind,scores,month}),own=totalOnly(type,kind)?'':given;return {grade:own||auto,gradeAuto:!own,...(own&&own!==auto?{gradeHint:auto}:{})};}

// 单条在线录入: check one entry typed in the form (string inputs) with the same rules as a file row.
// Returns {item} ready for importHistoryScores, or {problem}.
export function prepareSingleEntry(entry,people,{s,today}={}){
 const p=people.find(p=>p.id===entry?.personId);if(!p)return {problem:'请选择员工'};
 const {kind,month,problem}=periodOf(entry.month,historyKind(entry)),type=historyType(entry,{staffCategory:p.type==='production'?'production':'staff',employmentType:p.type});
 const tp=typeProblem(type,kind);if(tp||problem)return {problem:tp||problem};const mp=monthProblem(month,today);if(mp)return {problem:mp};
 const shown=new Set(historyItems(type,kind).map(([k])=>k)),scores=pickScores(type,kind,Object.fromEntries(ALL_ITEMS.map(([k])=>[k,k==='total'||shown.has(k)?num(entry[k]):null])));
 if(scores.total===null)return {problem:'请填写总分'};if(Object.values(scores).some(Number.isNaN))return {problem:'分数须为数字'};
 const sp=scoresProblem(scores);if(sp)return {problem:sp};
 const own=String(entry.grade||'').trim(),{grade,gradeAuto,gradeHint}=gradeOf(type,kind,scores,month,own),note=String(entry.note||'').trim();if(grade.length>20)return {problem:'等级最多20字'};if(note.length>500)return {problem:'备注最多500字'};
 if(s){const fp=systemFormProblem(s,p.id,month,today,kind);if(fp)return {problem:fp};}
 const previous=(s?.historyScores||[]).find(e=>historyKey(e.employeeId,e.month,e.kind)===historyKey(p.id,month,kind))?.scores?.total??null;
 return {item:{personId:p.id,month,type,kind,scores,grade:gradeAuto?'':grade,note},grade,gradeHint,person:p,previous};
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
  ensure(it.type===undefined||Object.hasOwn(PERSON_TYPES,it.type),who+'：员工类型无效');ensure(it.kind===undefined||Object.hasOwn(KIND_LABELS,it.kind),who+'：考核周期无效');
  const type=historyType(it,p),kind=historyKind(it),tp=typeProblem(type,kind);ensure(!tp,who+'：'+tp);
  ensure(kind!=='quarter'||Number(it.month.slice(5))%3===0,who+'：季度考核须记在季度最后一个月');
  const scores=pickScores(type,kind,it.scores),sp=scoresProblem(scores)||(totalOnly(type,kind)?null:itemsProblem(type,kind,it.scores));ensure(!sp,who+'：'+sp);
  const fp=systemFormProblem(s,p.id,it.month,at,kind);ensure(!fp,who+'：'+fp,409);
  ensure(it.grade==null||(typeof it.grade==='string'&&it.grade.length<=20),who+'：等级最多20字');
  ensure(it.note==null||(typeof it.note==='string'&&it.note.length<=500),who+'：备注最多500字');
  const key=historyKey(p.id,it.month,kind);ensure(!keys.has(key),who+'：重复导入',400);keys.add(key);
  plan.push([p,{...it,...gradeOf(type,kind,scores,it.month,(it.grade||'').trim())},scores,type,kind]);
 }
 s.historyScores||=[];const batchId=crypto.randomUUID();let replaced=0;
 for(const [p,it,scores,type,kind] of plan){
  const entry={...(type==='production'?{category:'production'}:{}),type,kind,...(it.gradeAuto?{gradeAuto:true}:{}),id:crypto.randomUUID(),employeeId:p.id,name:p.name,department:deptText(p),departmentPath:p.departmentPath||'',dept:p.dept||'',month:it.month,scores,grade:(it.grade||'').trim(),note:(it.note||'').trim(),importedBy:u.id,importedByName:u.name,importedAt:at,batchId};
  const old=s.historyScores.findIndex(e=>historyKey(e.employeeId,e.month,e.kind)===historyKey(p.id,it.month,kind));
  if(old>=0){const prev=s.historyScores[old];entry.replacedVersions=[...(prev.replacedVersions||[]),{scores:prev.scores,grade:prev.grade,note:prev.note,category:prev.category,type:prev.type,kind:prev.kind,importedBy:prev.importedBy,importedByName:prev.importedByName,importedAt:prev.importedAt}].slice(-10);s.historyScores[old]=entry;replaced++;}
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
 return {people:historyPeople(s,u),records:(s.historyScores||[]).filter(e=>canManageHistory(s,u,e)).map(e=>({...e,type:historyType(e,s.people.find(p=>p.id===e.employeeId)),kind:historyKind(e),replacedVersions:undefined,replacedCount:e.replacedVersions?.length||0}))
  .sort((a,b)=>b.month.localeCompare(a.month)||a.department.localeCompare(b.department,'zh-CN')||a.name.localeCompare(b.name,'zh-CN'))};
}
