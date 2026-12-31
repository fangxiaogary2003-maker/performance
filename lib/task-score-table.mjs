import {round2} from './rounding.mjs';
import {isHrbpOf} from './hrbp-of.mjs';
// 工作任务得分的第四个入口：HRBP 粘贴飞书多维表格链接，系统只读取本人负责员工的行，核对后导入。
// 表格有两种：每人一行总分 → 按“直接录入分数”导入；每行一项任务（OKR）、一项指标（KPI）或一个产线考核项目且列齐全 → 按“工作任务考核表”导入。
// 这里只整理数据；写入仍走 importHrbpOkr / importWorkSheets，权限和校验与 Excel 导入完全一致。
import {ensure} from './errors.mjs';
import {okrEntryProblem,okrScoreProblem} from './hrbp-okr-import.mjs';
import {WORK_SHEET_HEADERS,WORK_SHEET_FROM,EXTRA_LIMIT,extraSkipped,extraPrivate,headerType,matchHeaders,sheetColumns,PLAN_NEED} from './work-sheet.mjs';

export const EMPLOYEE_HEADERS=['员工','姓名','员工姓名','被考核人','考核对象','责任人','负责人'];
export const SCORE_HEADERS=['工作任务得分','工作任务评分','工作任务考核得分','OKR得分','OKR总分','OKR分数','最终得分','总得分','总分','得分','分数'];
export const MONTH_HEADERS=['考核月份','考核周期','月份','OKR周期','周期'];
const ID_HEADERS=['员工ID','员工编号','工号'],COMMENT_HEADERS=['评分说明','评语','上级评语','说明','备注'];
export const SCORE_SCALES=[['100','百分制（0—100分）'],['10','10分制（自动×10）'],['1','百分比小数（0.885 = 88.5分）']];

// 只从链接里取出编号，不访问链接本身。
export function parseBaseLink(value){
 const bad='请粘贴多维表格的完整链接（在飞书打开要导入的数据表，复制浏览器地址）';
 let url;try{url=new URL(String(value||'').trim());}catch{ensure(false,bad);}
 ensure(url.protocol==='https:'&&/(^|\.)(feishu\.cn|larkoffice\.com)$/.test(url.hostname),bad);
 const m=url.pathname.match(/^\/(base|wiki)\/([A-Za-z0-9]{10,64})\/?$/);ensure(m,bad);
 const tableId=url.searchParams.get('table')||'',viewId=url.searchParams.get('view')||'';
 ensure(!/^blk[A-Za-z0-9]+$/.test(tableId),'这是飞书看板链接，没有数据表编号。请在“考评表维护”查看员工的看板关联状态，无需在这里导入看板。');
 ensure(/^tbl[A-Za-z0-9]{5,40}$/.test(tableId),'链接里没有数据表编号，请先点开要导入的数据表（不是仪表盘），再复制浏览器地址');
 ensure(!viewId||/^vew[A-Za-z0-9]{5,40}$/.test(viewId),'链接里的视图无效，请重新复制浏览器地址');
 return {kind:m[1],token:m[2],tableId,viewId:viewId||undefined};
}
const clean=h=>String(h||'').replace(/\s/g,'').replace(/[（(].*?[)）]/g,'');
const pick=(fields,names)=>{for(const n of names){const f=fields.find(f=>clean(f.name).toLowerCase()===n.toLowerCase());if(f)return f;}return null;};
// KPI指标表、产线员工考核表：列名写法相近即可，顺序不限。
function looseSheet(fields,type){const {col}=matchHeaders(fields.map(f=>String(f.name||'').trim()),type);return sheetColumns(type).map(c=>[clean(c.label),c.key in col?fields[col[c.key]]:null,c.key]);}
// 决定读哪些列。考核表：标准14列之外的列也读取，排在最后；每人一行总分的表只读需要的列。
export function tableColumns(fields){
 const employee=pick(fields,EMPLOYEE_HEADERS),id=pick(fields,ID_HEADERS),month=pick(fields,MONTH_HEADERS),score=pick(fields,SCORE_HEADERS),comment=pick(fields,COMMENT_HEADERS);
 ensure(employee||id,'没有找到员工列，请把列名改为“员工”或“姓名”');
 const rest=fields.filter(f=>![employee,id,month].includes(f)),type=headerType(rest.map(f=>f.name))||'okr',loose=type!=='okr',need=PLAN_NEED[type].map(([,l])=>l);
 const sheet=loose?looseSheet(rest,type):WORK_SHEET_HEADERS.map(h=>[clean(h),pick(fields,[clean(h)])]);
 const missing=loose?PLAN_NEED[type].filter(([k])=>!sheet.find(([,f,key])=>key===k&&f)).map(([,l])=>l):sheet.filter(([h,f])=>!f&&need.includes(h)).map(([h])=>h);
 const looksSheet=type==='production'||sheet.slice(0,2).every(([,f])=>f);
 if(looksSheet&&!missing.length){
  const used=new Set([employee,id,month,...sheet.map(([,f])=>f)].filter(Boolean).map(f=>f.id)),left=fields.filter(f=>!used.has(f.id)),extra=left.filter(f=>!extraSkipped(f.name));
  return {mode:'sheet',type,employee,id,month,sheet:sheet.filter(([,f])=>f),extra:extra.slice(0,EXTRA_LIMIT),extraLeft:[...extra.slice(EXTRA_LIMIT),...left.filter(f=>extraPrivate(f.name))].map(f=>f.name)};
 }
 // 部门看板的百分制列是单项加权分。即使视图只剩一行，也不能用作整月总分。
 if(!score&&pick(fields,['百分制绩效分','百分制分数'])&&pick(fields,['上级时效评分'])&&pick(fields,['上级质量评分'])){
  ensure(false,'这是任务明细表，单项分数不能用作月度总分。请刷新“考评表维护”，查看该员工是否已关联飞书绩效总分看板。已关联的会自动同步，无需改列名或重复导入。');
 }
 ensure(score||!looksSheet,'这张表像是工作任务考核表，但缺少列：'+missing.join('、'));
 ensure(score,'没有找到得分列，请把列名改为“工作任务得分”');
 return {mode:'score',employee,id,month,score,comment};
}
export const columnIds=c=>[...new Set([c.employee,c.id,c.month,c.score,c.comment,...(c.sheet||[]).map(([,f])=>f),...(c.extra||[])].filter(Boolean).map(f=>f.id))];

const beijing=ms=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
export function cellText(v,type){
 if(v===null||v===undefined)return '';
 if(typeof v==='number')return /date|time/i.test(type||'')&&v>1e11?beijing(v):String(v);
 if(typeof v==='string')return v.trim().replace(/^(\d{4}[-/]\d{1,2}[-/]\d{1,2})[ T]00:00(:00)?$/,'$1');
 if(typeof v==='boolean')return v?'是':'否';
 if(Array.isArray(v))return v.map(x=>cellText(x,type)).filter(Boolean).join(v.every(x=>x&&typeof x==='object'&&'text' in x)?'':'、');
 return cellText(v.text??v.name??v.value??'',type);
}
const openIds=v=>(Array.isArray(v)?v:[v]).map(x=>x&&typeof x==='object'?x.id??x.open_id:null).filter(x=>/^ou_/.test(x||''));
// 返回 2026-12；看不出年份返回 null；没有填写返回 ''。
export function monthText(text){
 if(!text)return '';
 const m=text.match(/^(\d{4})\s*(?:年|-|\/|\.)?\s*(1[0-2]|0?[1-9])(?!\d)/);return m?m[1]+'-'+m[2].padStart(2,'0'):null;
}

// 把读到的记录整理成本人可见的预览。不是本人负责的员工只计数，不返回姓名和分数。
export function taskTablePreview(s,u,cycleId,snapshot){
 const c=s.cycles.find(c=>c.id===cycleId);ensure(c,'考核月份不存在',404);
 const mine=s.assessments.filter(a=>a.cycleId===c.id&&isHrbpOf(u,a)&&!a.reviewOnly);ensure(mine.length,'本月没有你负责的员工',403);
 const cols=tableColumns(snapshot.fields),get=(r,f)=>f?cellText(r.fields[f.id],f.type):'';
 ensure(cols.mode!=='sheet'||c.month>=WORK_SHEET_FROM,'工作任务考核表从2026年12月的考核开始使用，此前月份请用每人一行总分的表格');
 const person=id=>s.people.find(p=>p.id===id),byOpen=new Map(),byName=new Map();
 for(const p of s.people)if(p.feishuOpenId)byOpen.set(p.feishuOpenId,[...(byOpen.get(p.feishuOpenId)||[]),p.id]);
 for(const a of mine)byName.set(a.employeeName,[...(byName.get(a.employeeName)||[]),a]);
 // 飞书人员列按身份匹配；其次员工ID；最后才按姓名。
 function find(r){
  const raw=cols.employee?r.fields[cols.employee.id]:null,opens=openIds(raw),id=get(r,cols.id),name=get(r,cols.employee);
  if(opens.length>1)return {hit:mine.filter(a=>opens.some(o=>byOpen.get(o)?.includes(a.employeeId)))[0],problem:'一行有多名员工，请拆成每人一行'};
  if(opens.length===1&&byOpen.has(opens[0])){const ids=byOpen.get(opens[0]);return {hit:mine.find(a=>ids.includes(a.employeeId))};}
  if(id){const hit=mine.find(a=>a.employeeId===id);return {hit,problem:hit&&name&&name!==hit.employeeName?'员工ID与姓名不一致（该ID是'+hit.employeeName+'）':null};}
  // 人员列里的飞书身份没有对应账号时，不能仅凭同名就算到另一个已绑定身份的员工头上。
  const same=(byName.get(name)||[]).filter(a=>!opens.length||!person(a.employeeId)?.feishuOpenId);return {hit:same[0],problem:same.length>1?'有同名员工，请使用飞书人员列或员工ID列':null};
 }
 let others=0,otherMonth=0,badMonth=0;const rows=[],seen=new Set();
 for(const r of snapshot.records){
  const {hit:a,problem}=find(r);if(!a){others++;continue;}
  if(cols.month){const m=monthText(get(r,cols.month));if(m!==c.month){if(m)otherMonth++;else badMonth++;continue;}}
  seen.add(a.id);rows.push({a,problem,r});
 }
 const base={mode:cols.mode,month:c.month,hasMonth:!!cols.month,others,otherMonth,badMonth,
  missing:mine.filter(a=>!seen.has(a.id)&&a.status==='active').map(a=>a.employeeName).sort((x,y)=>x.localeCompare(y,'zh-CN'))};
 if(cols.mode==='sheet'){
  const bad=rows.find(x=>x.problem);ensure(!bad,bad?.a.employeeName+'：'+bad?.problem);
  // 14列始终写全（表里没有的留空），附加列才不会被当成标准列。
  const by=new Map(cols.sheet),all=sheetColumns(cols.type).map(c=>c.label).map(h=>[h,by.get(clean(h))]),extra=cols.extra.map(f=>f.name.trim());
  return {...base,extra,extraLeft:cols.extraLeft,table:[['员工ID','姓名',...all.map(([h])=>h),...extra],...rows.map(({a,r})=>[a.employeeId,a.employeeName,...all.map(([,f])=>get(r,f)),...cols.extra.map(f=>get(r,f))])]};
 }
 const count=new Map();for(const {a} of rows)count.set(a.id,(count.get(a.id)||0)+1);
 return {...base,rows:rows.map(({a,problem,r},i)=>({line:i+1,id:a.id,name:a.employeeName,department:person(a.employeeId)?.departmentPath||a.departmentPath||a.department||'',previous:a.hrbpOkrEvaluation?.score??null,raw:get(r,cols.score),comment:get(r,cols.comment),
  problem:problem||okrEntryProblem(u,a,s)||(count.get(a.id)>1?'表里有 '+count.get(a.id)+' 行，请用每人每月一行总分的表或视图':null)}))};
}
const number=raw=>{const t=String(raw??'').trim(),m=t.match(/^(-?\d+(?:\.\d+)?)\s*(分|[%％])?$/);return m?{n:Number(m[1]),percent:/[%％]/.test(m[2]||'')}:null;};
// 全部分数都不超过10时，看不出是百分制还是10分制，必须由HRBP选择。
export const scaleUnclear=rows=>{const v=(rows||[]).map(r=>number(r.raw)).filter(x=>x&&!x.percent);return v.length>0&&v.every(x=>x.n<=10);};
export function scoreRows(rows,scale='100'){
 return (rows||[]).map(r=>{
  if(r.problem)return r;
  if(!r.raw)return {...r,skip:true,problem:'未填写分数，跳过'};
  const x=number(r.raw);if(!x)return {...r,problem:'分数不是数字'};
  const score=round2(x.percent?x.n:x.n*100/Number(scale));
  if(okrScoreProblem(score))return {...r,problem:'换算后不在0—100分'};
  return r.comment.length>3000?{...r,problem:'评分说明最多3000字'}:{...r,score};
 });
}
