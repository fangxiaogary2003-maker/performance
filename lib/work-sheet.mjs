import {isHrbpOf} from './hrbp-of.mjs';
// 工作任务考核表（2026年12月起）：每人每月一张，由员工本人、直属上级或负责的HRBP录入，直属上级逐项评时效分、质量分。
// 与“HRBP直接录入分数”二选一；有考核表时，工作任务得分 = 各项（上级时效分 + 上级质量分）÷ 2 × 权重 之和。
import {ensure} from './errors.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {assessmentWorkflowReason} from './assessment-eligibility.mjs';
import {pilotSelfManagerAuthorized} from './pilot-self-review.mjs';
export const WORK_SHEET_FROM='2026-12';
export const WORK_SHEET_RULE='评分大于9分或小于7.5分时，必须填写说明。';
// 时效、质量评分标准（均为10分制），录入、评分页面和导入模板共用。
export const SCORE_LEVELS=[
 {from:9,range:'9—10',name:'优秀',timeliness:'远超时间承诺，并主动同步进展',quality:'全面超越交付标准，主动发现潜在问题并优化'},
 {from:7.5,range:'7.5—8.9',name:'达标',timeliness:'按承诺时间交付',quality:'完全达到交付标准'},
 {from:6,range:'6—7.4',name:'预警',timeliness:'轻微延后，风险可控',quality:'基本达标，有个别短板'},
 {from:4,range:'4—5.9',name:'待改进',timeliness:'明显延后，已影响下游',quality:'明显未达标，需返工'},
 {from:0,range:'低于4',name:'不合格',timeliness:'严重延后或未交付',quality:'无法交付或严重错误'}];
export const SCORE_GUIDES=[{key:'timeliness',title:'时效评分标准',basis:'参照“交付时效要求”评分'},{key:'quality',title:'质量评分标准',basis:'依据“交付标准要求”打分'}];
export const SCORE_NOTE_HINT='写说明或评语时，请引用“交付标准要求”中的具体条目。';
export const scoreLevel=v=>typeof v==='number'&&v>=0&&v<=10?SCORE_LEVELS.find(l=>v>=l.from).name:'';
export const scoreGuideRows=()=>[['时效分、质量分均为10分制，请填0—10分（不是百分制）'],[],['分数','等级',...SCORE_GUIDES.map(g=>g.title+'（'+g.basis+'）')],...SCORE_LEVELS.map(l=>[l.range,l.name,...SCORE_GUIDES.map(g=>l[g.key])]),[],[WORK_SHEET_RULE+SCORE_NOTE_HINT],['每人各项任务的权重合计必须为100%']];
export const WORK_SHEET_HEADERS=['任务事项','权重（%）','交付标准要求','交付时效要求','任务完成情况（员工总结）','任务实际完成时间','自评时效分','自评质量分','自评说明','上级时效评分','上级质量评分','加权得分','上级评语','数据来源（选填）'];
const COLUMN_KEYS=['title','weight','standard','due','result','finishedAt','selfTimeliness','selfQuality','selfNote','managerTimeliness','managerQuality','weighted','managerComment','source'];
// 在线录入、明细、评分、导入和导出都用这14列，顺序一致。
export const WORK_SHEET_COLUMNS=WORK_SHEET_HEADERS.map((label,i)=>({key:COLUMN_KEYS[i],label}));
const num=v=>typeof v==='number'&&Number.isFinite(v);
const score=v=>num(v)&&v>=0&&v<=10;
const round=(v,n=2)=>Math.round((v+Number.EPSILON)*10**n)/10**n;
export const noteRequired=(...values)=>values.some(v=>score(v)&&(v>9||v<7.5));
export const rowAverage=r=>score(r?.managerTimeliness)&&score(r?.managerQuality)?(r.managerTimeliness+r.managerQuality)/2:null;
export const rowWeighted=r=>{const v=rowAverage(r);return v===null||!num(r.weight)?null:v*r.weight/100;};
const rowScored=r=>rowAverage(r)!==null&&(!noteRequired(r.managerTimeliness,r.managerQuality)||!!r.managerComment?.trim());
export const sheetActive=a=>!!a?.workSheet&&!a.externalOkr&&moduleEnabled(a,'okr');
// 员工负责的部分：完成情况、实际完成时间、自评。HRBP可以先只设任务、权重、标准和时效，由员工补齐后上级再评分。
export const rowFilled=r=>!!r?.result?.trim()&&!!r?.finishedAt?.trim()&&score(r.selfTimeliness)&&score(r.selfQuality)&&(!noteRequired(r.selfTimeliness,r.selfQuality)||!!r.selfNote?.trim());
export const sheetFilled=sheet=>!!sheet?.rows?.length&&sheet.rows.every(rowFilled);
export const sheetReady=a=>sheetActive(a)&&sheetFilled(a.workSheet);
export const sheetWaiting=a=>a?.status==='active'&&sheetActive(a)&&!sheetFilled(a.workSheet);
// HRBP或直属上级录入的考核表，任务、权重、标准、时效由他们维护，员工只填自己的部分。
export const planLocked=sheet=>['hrbp','manager'].includes(sheet?.kind);
export const ENTERED_BY={employee:'员工录入',manager:'上级录入',hrbp:'HRBP录入'};
const SELF_KEYS=['result','finishedAt','selfTimeliness','selfQuality','selfNote'];
const selfEmpty=r=>SELF_KEYS.every(k=>r?.[k]==null||r[k]==='');
// 重新导入时表里没有填员工部分的任务，按任务事项保留员工已填的内容。
export function keepFilled(old,rows){const left=[...(old||[])];return rows.map(r=>{const i=left.findIndex(o=>o.title.trim()===String(r.title||'').trim());if(i<0)return r;const [o]=left.splice(i,1);return selfEmpty(r)&&!selfEmpty(o)?{...r,...Object.fromEntries(SELF_KEYS.map(k=>[k,o[k]]))}:r;});}
// —— 14列之外的附加列（来自多维表格或Excel）：每行存 extra:[[列名,内容]]，显示和导出时排在最后。——
export const EXTRA_LIMIT=30;
const plain=h=>String(h||'').replace(/\s/g,'').replace(/[（(].*?[)）]/g,'');
// 人员、月份列用来对应员工；薪酬、证件等敏感列不带入考核表。
export const extraSkipped=h=>!String(h||'').trim()||/^(序号|员工|姓名|员工姓名|员工ID|员工编号|工号|部门|被考核人|考核对象|考核月份|考核周期|月份)$/i.test(plain(h))||extraPrivate(h);
export const extraPrivate=h=>/薪|工资|奖金金额|身份证|银行|手机号/.test(String(h||''));
// 有内容的附加列，按原表顺序。
export function extraHeaders(rows){const all=[],used=new Set();for(const r of rows||[])for(const [k,v] of r?.extra||[]){if(!all.includes(k))all.push(k);if(v!=='')used.add(k);}return all.filter(k=>used.has(k));}
export const extraValue=(r,name)=>(r?.extra||[]).find(([k])=>k===name)?.[1]??'';
// 发布前员工看不到上级评分，附加列里与评分有关的也一并隐藏。
const extraHidden=k=>/上级|主管|领导|经理|评分|得分|评语|评价|等级/.test(k)&&!/自评/.test(k);
function normalizeExtras(rows){
 for(const r of rows){if(r?.extra==null)continue;ensure(Array.isArray(r.extra)&&r.extra.length<=EXTRA_LIMIT&&r.extra.every(x=>Array.isArray(x)&&x.length===2&&x.every(v=>typeof v==='string')),'附加列格式无效');ensure(r.extra.every(([k,v])=>k.trim()&&k.length<=100&&v.length<=2000),'附加列名称最多100字，内容最多2000字');}
 const names=extraHeaders(rows);ensure(names.length<=EXTRA_LIMIT,'附加列最多'+EXTRA_LIMIT+'列');return rows.map(r=>names.map(k=>[k,extraValue(r,k)]));
}
// 工作任务得分，10分制（保留四位，避免先取整再换算百分制造成误差）；上级没有评完时为 null。
export function workSheetScore(sheet){return sheet?.rows?.length&&sheet.rows.every(rowScored)?round(sheet.rows.reduce((n,r)=>n+rowWeighted(r),0),4):null;}
export const sheetHasManagerScores=sheet=>!!sheet?.rows?.some(r=>r.managerTimeliness!=null||r.managerQuality!=null);
// 等直属上级评工作任务：员工已提交月度考核（或本月没有综合素质）后开始。
export const managerSheetPending=a=>a?.status==='active'&&sheetReady(a)&&workSheetScore(a.workSheet)===null&&(a.monthlySubmission?.status==='submitted'||!moduleEnabled(a,'quality'));

const monthOf=(s,a)=>s.cycles.find(c=>c.id===a?.cycleId)?.month||'';
export const workSheetMonth=(s,a)=>a?.collaborationMode==='monthly'&&a.assessmentScope==='hrbp_okr'&&monthOf(s,a)>=WORK_SHEET_FROM;
// 谁可以保存考核表：null 表示可以。kind: employee | manager | hrbp。
export function workSheetProblem(s,u,a,kind){
 if(!a)return '考核单不存在';
 if(!workSheetMonth(s,a))return '工作任务考核表从2026年12月的考核开始使用';
 if(kind==='manager'){if(a.managerId!==u.id||a.employeeId===u.id)return '仅直属上级可以录入下属的工作任务';}
 else if(kind==='employee'?a.employeeId!==u.id:!isHrbpOf(u,a)||a.employeeId===u.id)return kind==='employee'?'仅员工本人可以导入自己的考核表':'不是你负责的员工';
 if(a.status!=='active')return '考核已发布或归档，不能修改考核表';
 const issue=assessmentWorkflowReason(s,a);if(issue)return issue;
 if(!moduleEnabled(a,'okr'))return '本月工作任务考核已关闭';
 if(a.externalOkr)return '本月工作任务得分已由多维表格同步，无需导入考核表';
 if(kind!=='hrbp'&&(a.hrbpOkrEvaluation||a.directScore))return '工作任务得分由HRBP直接录入，无需填写考核表；如需改用考核表，请联系HRBP';
 if(kind==='manager'){
  if(a.workSheet?.linkId)return '任务由飞书多维表格联动，请在多维表格中修改';
  if(sheetHasManagerScores(a.workSheet))return '已有上级评分，任务不能再改；如需修改，请联系HRBP';
  if(sheetFilled(a.workSheet)&&(a.monthlySubmission?.status==='submitted'||!moduleEnabled(a,'quality')))return '员工已填写完成，任务不能再改；如需修改，请联系HRBP';
 }
 if(kind==='employee'){
  if(a.workSheet&&sheetFilled(a.workSheet)&&a.monthlySubmission?.status==='submitted')return '本月考核已提交，考核表不能再改；如需修改，请联系上级或HRBP退回';
  if(sheetHasManagerScores(a.workSheet))return '直属上级已评分，考核表不能再改；如需修改，请联系上级或HRBP退回';
 }
 return null;
}
const text=(v,max,label,required=true)=>{const t=v==null?'':String(v).trim();ensure(!required||t,label+'必填');ensure(t.length<=max,label+'最多'+max+'字');return t;};
// plan：HRBP设置考评表时，员工负责的部分可以先留空。
// 逐行校验。withManager：HRBP导入时可以一并带上级评分；员工导入时一律忽略上级评分。
export function normalizeSheetRow(r,{withManager=false,plan=false}={}){
 ensure(r&&typeof r==='object'&&!Array.isArray(r),'任务格式无效');
 const out={title:text(r.title,300,'任务事项'),weight:r.weight};
 ensure(num(r.weight)&&r.weight>0&&r.weight<=100,'权重须为大于0、不超过100的数字');
 out.standard=text(r.standard,3000,'交付标准要求');out.due=text(r.due,300,'交付时效要求');out.result=text(r.result,5000,'任务完成情况',!plan);out.finishedAt=text(r.finishedAt,200,'任务实际完成时间',!plan);
 for(const [k,label] of [['selfTimeliness','自评时效分'],['selfQuality','自评质量分']]){if(plan&&r[k]==null){out[k]=null;continue;}ensure(score(r[k]),label+'须为0—10分（10分制）');out[k]=r[k];}
 out.selfNote=text(r.selfNote,3000,'自评说明',false);ensure(out.selfNote||!noteRequired(out.selfTimeliness,out.selfQuality),'自评分大于9分或小于7.5分，必须填写自评说明');
 out.source=text(r.source,2000,'数据来源',false);
 if(withManager&&(r.managerTimeliness!=null||r.managerQuality!=null)){ensure(rowFilled(out),'填写上级评分前，请先填齐任务完成情况、实际完成时间和自评分');Object.assign(out,normalizeManagerScore(r));}
 return out;
}
export function normalizeManagerScore(r){
 const out={};
 for(const [k,label] of [['managerTimeliness','上级时效评分'],['managerQuality','上级质量评分']]){ensure(score(r?.[k]),label+'须为0—10分（10分制）');out[k]=r[k];}
 out.managerComment=text(r.managerComment,3000,'上级评语',false);ensure(out.managerComment||!noteRequired(out.managerTimeliness,out.managerQuality),'上级评分大于9分或小于7.5分，必须填写上级评语');
 return out;
}
// 权重合计检查：录入时实时提示，保存和导入时必须为100%。
export function weightTotal(rows){
 const total=round((rows||[]).reduce((n,r)=>n+(num(r?.weight)?r.weight:0),0),4),gap=round(100-total,4),ok=Math.abs(gap)<0.001;
 return {total,ok,message:ok?'权重合计100%':'各项权重合计须为100%，目前是'+round(total)+'%，'+(gap>0?'还差':'超出')+round(Math.abs(gap))+'%'};
}
export function normalizeSheet(rows,opts){
 ensure(Array.isArray(rows)&&rows.length>0&&rows.length<=100,'请填写1—100项工作任务');
 const out=rows.map((r,i)=>{try{return normalizeSheetRow(r,opts);}catch(e){e.message='第'+(i+1)+'项：'+e.message;throw e;}});
 const total=weightTotal(out);ensure(total.ok,total.message);
 const scored=out.filter(r=>r.managerTimeliness!=null).length;ensure(!scored||scored===out.length,'上级评分要么全部填写，要么全部留空，由上级在系统里评分');
 const extras=normalizeExtras(rows);return extras[0].length?out.map((r,i)=>({...r,extra:extras[i]})):out;
}
const keepHistory=(a,reason,u,at)=>{if(a.workSheet)(a.workSheetHistory||=[]).push({...structuredClone(a.workSheet),reason,replacedBy:u.id,replacedAt:at});};
function store(s,u,a,kind,rows,at){
 const problem=workSheetProblem(s,u,a,kind);ensure(!problem,problem,/^(仅员工|仅直属上级|不是你)/.test(problem||'')?403:409);
 const old=a.workSheet,fill=kind==='employee'&&planLocked(old);
 ensure(Array.isArray(rows)&&rows.every(r=>r&&typeof r==='object'&&!Array.isArray(r)),'任务格式无效');
 // 上级只录入任务部分；员工已填的内容按任务保留。
 if(kind==='manager'){const by=new Map((old?.rows||[]).map(r=>[r.id,r])),rest=new Map(by),next=rows.map(({id,title,weight,standard,due,source,extra})=>{const o=rest.get(id);if(o)rest.delete(id);return {title,weight,standard,due,source,extra,...(o?Object.fromEntries(SELF_KEYS.map(k=>[k,o[k]])):{})};});rows=keepFilled([...rest.values()],next);}
 if(fill){const by=new Map((Array.isArray(rows)?rows:[]).map(r=>[r?.id,r]));ensure(by.size===old.rows.length&&old.rows.every(r=>by.has(r.id)),'任务已由HRBP或上级设置，请刷新后填写完成情况和自评',409);rows=old.rows.map(r=>({...by.get(r.id),title:r.title,weight:r.weight,standard:r.standard,due:r.due,extra:r.extra}));}
 const clean=normalizeSheet(rows,{withManager:kind==='hrbp',plan:kind!=='employee'});keepHistory(a,fill?'员工填写':kind==='manager'?'上级修改任务':'重新导入考核表',u,at);delete a.directScore;
 if(a.hrbpOkrEvaluation){(a.hrbpOkrHistory||=[]).push({...structuredClone(a.hrbpOkrEvaluation),clearedBy:u.id,clearReason:'改用工作任务考核表',clearedAt:at});delete a.hrbpOkrEvaluation;}
 a.workSheetVersion=(a.workSheetVersion||0)+1;
 a.workSheet={version:a.workSheetVersion,...(fill?{kind:old.kind,importedBy:old.importedBy,importedByName:old.importedByName,at:old.at,filledBy:u.id,filledByName:u.name,filledAt:at,...(old.from?{from:old.from}:{}),...(old.linkId?{linkId:old.linkId}:{})}:{kind,importedBy:u.id,importedByName:u.name,at}),rows:clean.map((r,i)=>({id:'w'+a.workSheetVersion+'-'+(i+1),...r}))};
 // HRBP只改任务文字、没有动上级评分时，仍记为原评分人。
 const marks=sheet=>JSON.stringify(sheet?.rows.map(r=>[r.managerTimeliness,r.managerQuality,r.managerComment||'']));
 if(sheetHasManagerScores(a.workSheet))Object.assign(a.workSheet,old?.scoredBy&&marks(old)===marks(a.workSheet)?{scoredBy:old.scoredBy,scoredByName:old.scoredByName,scoredKind:old.scoredKind,scoredAt:old.scoredAt}:{scoredBy:u.id,scoredByName:u.name,scoredKind:'hrbp',scoredAt:at});
}
// 退回、改派上级或撤回评分时：只清空上级评分，员工填写保留，原评分进历史。
export function clearSheetScores(a,reason,u,at){
 if(!sheetHasManagerScores(a?.workSheet))return false;
 keepHistory(a,reason,u,at);
 const {scoredBy,scoredByName,scoredKind,scoredAt,...sheet}=a.workSheet;a.workSheetVersion=(a.workSheetVersion||0)+1;
 a.workSheet={...sheet,version:a.workSheetVersion,rows:sheet.rows.map(({managerTimeliness,managerQuality,managerComment,...r})=>r)};return true;
}
const versionOk=(a,v)=>ensure(v===(a?.workSheet?.version||0),'考核表刚被更新，请刷新核对后再保存',409);
export function scoreSheet(s,u,a,rows,version,at){
 ensure(a?.managerId===u.id&&(a.employeeId!==u.id||pilotSelfManagerAuthorized(a,s.pilotWorkspace)),'仅直属上级可以评分',403);ensure(a.status==='active'&&sheetActive(a),'没有需要评分的工作任务考核表',409);ensure(sheetFilled(a.workSheet),'请等待员工填写任务完成情况和自评分',409);
 ensure(!moduleEnabled(a,'quality')||a.monthlySubmission?.status==='submitted','请等待员工提交整月绩效',409);versionOk(a,version);
 const byId=new Map((Array.isArray(rows)?rows:[]).map(r=>[r?.id,r]));ensure(byId.size===a.workSheet.rows.length&&a.workSheet.rows.every(r=>byId.has(r.id)),'评分任务与考核表不一致，请刷新',409);
 const next=a.workSheet.rows.map((r,i)=>{const e=byId.get(r.id);try{return {...r,...normalizeManagerScore({managerTimeliness:e.timeliness,managerQuality:e.quality,managerComment:e.comment})};}catch(err){err.message='工作任务第'+(i+1)+'项：'+err.message;throw err;}});
 if(JSON.stringify(next)===JSON.stringify(a.workSheet.rows)&&a.workSheet.scoredBy===u.id)return;
 if(sheetHasManagerScores(a.workSheet))keepHistory(a,'上级修改评分',u,at);
 a.workSheet={...a.workSheet,rows:next,scoredBy:u.id,scoredByName:u.name,scoredKind:'manager',scoredAt:at};
}
export function workSheetMutate(s,u,action,b,at){
 const find=id=>{const a=s.assessments.find(a=>a.id===id);ensure(a,'考核单不存在',404);return a;};
 if(action==='saveWorkSheet'){const a=find(b.id);ensure(['employee','manager','hrbp'].includes(b.kind),'填写身份无效');versionOk(a,b.version);store(s,u,a,b.kind,b.rows,at);return {target:a.id,changed:[a]};}
 if(action==='importWorkSheets'){
  ensure(Array.isArray(b.items)&&b.items.length>0&&b.items.length<=300,'请导入1—300人的考核表');ensure(new Set(b.items.map(i=>i?.id)).size===b.items.length,'同一员工重复导入');
  const next=b.items.map(i=>{const a=find(i.id);try{versionOk(a,i.version);const copy=structuredClone(a);store(s,u,copy,'hrbp',keepFilled(a.workSheet?.rows,Array.isArray(i.rows)?i.rows:[]),at);if(b.from==='bitable')copy.workSheet.from='bitable';return [a,copy];}catch(e){e.message=a.employeeName+'：'+e.message;throw e;}});
  for(const [a,copy] of next){for(const k of Object.keys(a))if(!(k in copy))delete a[k];Object.assign(a,copy);}
  return {target:next.map(([a])=>a.id).join(','),changed:next.map(([a])=>a)};
 }
 if(action==='removeWorkSheet'){
  const a=find(b.id),problem=workSheetProblem(s,u,a,'hrbp');ensure(!problem,problem,problem==='不是你负责的员工'?403:409);ensure(a.workSheet,'没有考核表',409);versionOk(a,b.version);
  keepHistory(a,'HRBP移除考核表',u,at);delete a.workSheet;return {target:a.id,changed:[]};
 }
 if(action==='scoreWorkSheet'){const a=find(b.id),issue=assessmentWorkflowReason(s,a);ensure(!issue,issue,409);scoreSheet(s,u,a,b.rows,b.version,at);return {target:a.id,changed:[]};}
 return null;
}
// 员工本人在结果发布前看不到上级评分。
export const maskSheetForEmployee=(a,sheet)=>!sheet||a.status!=='active'?sheet:{...sheet,scoredBy:undefined,scoredByName:undefined,scoredAt:undefined,scoredKind:undefined,rows:sheet.rows.map(({managerTimeliness,managerQuality,managerComment,...r})=>r.extra&&sheet.kind!=='employee'?{...r,extra:r.extra.filter(([k])=>!extraHidden(k))}:r)};

// —— Excel 导入 / 导出 ——
const isTitle=h=>/任务事项|工作事项|任务名称/.test(h);
const COLUMNS=[['personId',/员工\s*ID|员工编号|工号/i],['personName',/^姓名$|员工姓名/],['managerTimeliness',/上级.*时效/],['managerQuality',/上级.*质量/],['selfTimeliness',/自评.*时效|时效.*自评/],['selfQuality',/自评.*质量|质量.*自评/],['selfNote',/自评说明/],['managerComment',/上级(评语|说明|评价)/],['weighted',/加权/],['title',/任务事项|工作事项|任务名称/],['weight',/权重/],['standard',/交付.*标准|交付物标准/],['due',/时效要求|交付时间|交付日期/],['result',/完成情况|员工总结/],['finishedAt',/实际完成/],['source',/数据来源/]];
export const personTemplateHeaders=['员工ID','姓名','部门'];
export const workSheetTemplate=(forms=null)=>forms?[[...personTemplateHeaders,...WORK_SHEET_HEADERS],...forms.map(f=>[f.employeeId,f.name,f.department,...Array(WORK_SHEET_HEADERS.length).fill('')])]:[WORK_SHEET_HEADERS];
export const workSheetTable=(sheet,extras=extraHeaders(sheet?.rows))=>[[...WORK_SHEET_HEADERS,...extras],...(sheet?.rows||[]).map(r=>[r.title,r.weight,r.standard,r.due,r.result||'未填',r.finishedAt||'未填',r.selfTimeliness??'未填',r.selfQuality??'未填',r.selfNote||'',r.managerTimeliness??'未评',r.managerQuality??'未评',rowWeighted(r)===null?'未评':round(rowWeighted(r)),r.managerComment||'',r.source||'',...extras.map(k=>extraValue(r,k))])];
const cellNumber=v=>{const t=String(v??'').trim();if(!t)return null;const m=t.match(/^(\d+(?:\.\d+)?)\s*(?:分|[%％])?$/);return m?round(Number(m[1]),6):NaN;};
// Excel 里的日期单元格读出来是数字，换回日期。
const cellDate=v=>{const t=String(v??'').trim();if(!/^\d{5}(\.\d+)?$/.test(t))return t;const n=Number(t);return n>=36526&&n<73051?new Date(Math.round((n-25569)*86400000)).toISOString().slice(0,10):t;};
export function parseWorkSheetTable(table,{plan=false}={}){
 const at=(table||[]).slice(0,10).findIndex(r=>r.some(h=>isTitle(String(h||'')))&&r.some(h=>/权重/.test(String(h||''))));
 ensure(at>=0,'没有找到表头，请使用导入模板（表头需包含“任务事项”“权重”等列）');
 // 先认与模板完全一致的列名，再认写法相近的；剩下的作为附加列排在最后。
 const col={},heads=table[at].map(h=>String(h||'').trim()),taken=new Set(),claim=(k,i)=>{col[k]=i;taken.add(i);};
 for(const [i,h] of heads.entries()){const hit=WORK_SHEET_COLUMNS.find(c=>!(c.key in col)&&plain(c.label)===plain(h));if(hit)claim(hit.key,i);}
 for(const [i,h] of heads.entries()){if(taken.has(i))continue;const hit=COLUMNS.find(([k,re])=>!(k in col)&&re.test(h.replace(/\s/g,'')));if(hit)claim(hit[0],i);}
 const extras=[];for(const [i,h] of heads.entries())if(!taken.has(i)&&!extraSkipped(h)&&extras.length<EXTRA_LIMIT&&!extras.some(([k])=>k===h.slice(0,100)))extras.push([h.slice(0,100),i]);
 const need=[['standard','交付标准要求'],['due','交付时效要求'],['result','任务完成情况'],['finishedAt','任务实际完成时间'],['selfTimeliness','自评时效分'],['selfQuality','自评质量分'],['selfNote','自评说明']].filter(([k])=>!(k in col)&&(!plan||['standard','due'].includes(k)));
 ensure(!need.length,'缺少列：'+need.map(([,l])=>l).join('、'));
 const cell=(r,k)=>k in col?String(r[col[k]]??'').trim():'',out=[];let who={personId:'',personName:''};
 for(let i=at+1;i<table.length;i++){const r=table[i],id=cell(r,'personId'),name=cell(r,'personName');
  if(id||name)who={personId:id,personName:name};
  const title=cell(r,'title');if(/^(合计|总计|小计)/.test(title))continue;
  const row={title,weight:cellNumber(cell(r,'weight')),standard:cell(r,'standard'),due:cellDate(cell(r,'due')),result:cell(r,'result'),finishedAt:cellDate(cell(r,'finishedAt')),selfTimeliness:cellNumber(cell(r,'selfTimeliness')),selfQuality:cellNumber(cell(r,'selfQuality')),selfNote:cell(r,'selfNote'),managerTimeliness:cellNumber(cell(r,'managerTimeliness')),managerQuality:cellNumber(cell(r,'managerQuality')),managerComment:cell(r,'managerComment'),source:cell(r,'source')};
  if(!Object.values(row).some(v=>v!==null&&v!==''))continue;
  if(extras.length)row.extra=extras.map(([k,c])=>[k,(/日期|时间/.test(k)?cellDate(r[c]):String(r[c]??'').trim()).slice(0,2000)]);
  out.push({line:i+1,...who,row});
 }
 return out;
}
// 百分比格式的权重在 Excel 里是 0.3 这样的小数：整张表都不超过1且合计为1时换成百分数。
export function fixPercentWeights(rows){const w=rows.map(r=>r.weight);return w.length&&w.every(v=>num(v)&&v<=1)&&Math.abs(w.reduce((n,v)=>n+v,0)-1)<0.001?rows.map(r=>({...r,weight:round(r.weight*100,4)})):rows;}
export function sheetProblems(rows,opts){
 const list=[];rows.forEach((r,i)=>{try{normalizeSheetRow(r,opts);}catch(e){list.push('第'+(i+1)+'项：'+e.message);}});
 // 其他内容还没填齐时，权重合计也一并检查。
 if(list.length){const t=weightTotal(rows);if(!t.ok&&rows.every(r=>num(r.weight)))list.unshift(t.message);}
 else try{normalizeSheet(rows,opts);}catch(e){list.push(e.message);}
 return list;
}
// HRBP 可以导入考核表的员工。
export function workSheetForms(s,u,cycleId){
 return s.assessments.filter(a=>a.cycleId===cycleId&&!a.reviewOnly&&!workSheetProblem(s,u,a,'hrbp')).map(a=>({id:a.id,version:a.workSheet?.version||0,employeeId:a.employeeId,name:a.employeeName,department:s.people.find(p=>p.id===a.employeeId)?.departmentPath||a.departmentPath||a.department||'',hasSheet:!!a.workSheet,scored:sheetHasManagerScores(a.workSheet),direct:a.hrbpOkrEvaluation?.score??null}))
  .sort((x,y)=>x.department.localeCompare(y.department,'zh-CN')||x.name.localeCompare(y.name,'zh-CN'));
}
// 多人表格按员工分组：每组 {name, form?, rows, problems}。
export function matchWorkSheets(parsed,forms){
 const groups=new Map();
 for(const p of parsed){const key=p.personId||p.personName||'';if(!groups.has(key))groups.set(key,{personId:p.personId,name:p.personName,lines:[],rows:[]});const g=groups.get(key);g.lines.push(p.line);g.rows.push(p.row);}
 const used=new Set();
 return [...groups.values()].map(g=>{
  const rows=fixPercentWeights(g.rows);if(!g.personId&&!g.name)return {...g,rows,name:'（未填写员工）',problems:['第'+g.lines.join('、')+'行没有填写员工姓名或员工ID']};
  const same=forms.filter(f=>f.name===g.name);let form=g.personId?forms.find(f=>f.employeeId===g.personId):same.length===1?same[0]:null;
  const problems=!form?[!g.personId&&same.length>1?'有同名员工，请填写员工ID':'不在你本月可导入的名单中']:g.name&&form.name!==g.name?['员工ID与姓名不一致（该ID是'+form.name+'）']:used.has(form.id)?['与前面的员工重复，请合并成一段']:sheetProblems(rows,{withManager:true,plan:true});
  if(form)used.add(form.id);return {...g,name:form?.name||g.name||g.personId,form,rows,problems};
 });
}
