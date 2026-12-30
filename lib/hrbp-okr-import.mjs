import {isHrbpOf} from './hrbp-of.mjs';
// HRBP bulk import of OKR (工作任务) scores: template rows, table parsing (pasted text, CSV or a first-sheet .xlsx),
// matching to the HRBP's own forms, and the server-side apply that re-checks every row with the single-entry rules.
import {CANDIDATE_OKR} from './external-okr.mjs';
import {ensure} from './errors.mjs';
import {moduleEnabled} from './module-policy.mjs';
import {isHrbpOkr} from './assessment-scope.mjs';
import {assessmentWorkflowReason} from './assessment-eligibility.mjs';

export const OKR_IMPORT_HEADERS=['员工ID','姓名','部门','当前OKR得分','OKR得分（0—100）','评分说明（选填）'];

// Why this form cannot take an OKR score from this user right now (null = it can).
export function okrEntryProblem(u,a,s,{candidate=false}={}){
 if(!a)return '考核单不存在';
 if(a.status!=='active')return '考核已发布或归档';
 if(!moduleEnabled(a,'okr'))return '本月OKR考评已关闭';
 if(!isHrbpOkr(a))return '本单未启用HRBP直接录入OKR';
 if(!isHrbpOf(u,a))return '不是你负责的员工';
 if(s){const issue=assessmentWorkflowReason(s,a);if(issue)return issue;}
 if(a.externalOkr)return '本单OKR已接入多维表格，请由管理员核对确认来源分数';
 if(!candidate&&a.hrbpOkrEvaluation?.source===CANDIDATE_OKR)return '本单OKR已由候选打分录入，请在候选打分中修改';
 if(a.workSheet)return '已有工作任务考核表，按考核表计分';
 if(moduleEnabled(a,'quality')&&a.reassessmentHistory?.length&&a.monthlySubmission?.status!=='submitted')return '退回重评中，请等待员工补充后重新提交';
 return null;
}
export const okrScoreProblem=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100?null:'OKR分数须为0—100分';

// Forms this HRBP may score in the month, for the template and for matching.
export function okrImportForms(s,u,cycleId){
 const person=id=>s.people.find(p=>p.id===id);
 return s.assessments.filter(a=>a.cycleId===cycleId&&isHrbpOf(u,a)&&!okrEntryProblem(u,a,s)).map(a=>({id:a.id,employeeId:a.employeeId,name:a.employeeName,department:person(a.employeeId)?.departmentPath||a.departmentPath||a.department||'',score:a.hrbpOkrEvaluation?.score??null,comment:a.hrbpOkrEvaluation?.comment||''}))
  .sort((x,y)=>x.department.localeCompare(y.department,'zh-CN')||x.name.localeCompare(y.name,'zh-CN'));
}
export const okrTemplateRows=forms=>[OKR_IMPORT_HEADERS,...forms.map(f=>[f.employeeId,f.name,f.department,f.score??'','',''])];

// Split pasted text (tabs from Excel/飞书表格) or CSV into rows of cells.
export function parseTableText(text){
 const src=String(text||'').replace(/^﻿/,'').replace(/\r\n?/g,'\n');
 const tab=src.includes('\t');const rows=[];let row=[],cell='',q=false;
 for(let i=0;i<src.length;i++){const ch=src[i];
  if(q){if(ch==='"'){if(src[i+1]==='"'){cell+='"';i++;}else q=false;}else cell+=ch;continue;}
  if(ch==='"'&&cell==='')q=true;else if(ch===(tab?'\t':',')){row.push(cell);cell='';}else if(ch==='\n'){row.push(cell);rows.push(row);row=[];cell='';}else cell+=ch;}
 if(cell!==''||row.length){row.push(cell);rows.push(row);}
 return rows.map(r=>r.map(c=>c.trim())).filter(r=>r.some(Boolean));
}

// Find the columns by header text; without a header row, fall back to the template's column order.
function columns(header){
 const find=re=>header.findIndex(h=>re.test(String(h||'')));
 const id=find(/员工ID|员工编号|工号|^ID$/i),name=find(/姓名|员工$/),score=find(/OKR得分（|OKR得分\(|^OKR得分$|^得分$|OKR分数|^分数$/),comment=find(/说明|备注|评语/);
 return {id,name,score:score>=0?score:find(/OKR(?!.*当前)/),comment};
}
// Match parsed rows to the HRBP's forms. Each result: {line,name,input,form?,score?,comment,problem?,previous?}
export function matchOkrRows(table,forms){
 if(!table.length)return [];
 let start=0,col=columns(table[0]);
 if(col.score>=0&&(col.id>=0||col.name>=0))start=1;else col={id:0,name:1,score:4,comment:5};
 const byId=new Map(forms.map(f=>[String(f.employeeId),f])),byName=new Map();for(const f of forms)byName.set(f.name,[...(byName.get(f.name)||[]),f]);
 const seen=new Set(),out=[];
 for(let i=start;i<table.length;i++){const r=table[i],idv=col.id>=0?String(r[col.id]||'').trim():'',name=col.name>=0?String(r[col.name]||'').trim():'',raw=String(r[col.score]??'').trim(),comment=col.comment>=0?String(r[col.comment]||'').trim():'';
  const item={line:i+1,name:name||idv,input:raw,comment};
  if(!raw){item.skip=true;item.problem='未填写分数，跳过';out.push(item);continue;}
  let form=idv?byId.get(idv):null;if(!form&&name){const same=byName.get(name)||[];if(same.length>1){item.problem='有同名员工，请填写员工ID';out.push(item);continue;}form=same[0];}
  if(!form){item.problem='不在你本月可录入的名单中';out.push(item);continue;}
  item.name=form.name;item.department=form.department;item.id=form.id;
  const n=Number(raw.replace(/分$/,''));
  if(!/^\d+(\.\d+)?分?$/.test(raw)||okrScoreProblem(n)){item.problem='分数须为0—100的数字';out.push(item);continue;}
  if(comment.length>3000){item.problem='评分说明最多3000字';out.push(item);continue;}
  if(seen.has(form.id)){item.problem='与前面的行重复';out.push(item);continue;}
  seen.add(form.id);item.score=Math.round(n*100)/100;item.previous=form.score;out.push(item);
 }
 return out;
}

// Server side: apply all rows or none. Each row is re-checked against the live state.
export function importHrbpOkr(s,u,b,at){
 const c=s.cycles.find(c=>c.id===b.cycleId);ensure(c,'考核月份不存在',404);
 ensure(Array.isArray(b.items)&&b.items.length>0&&b.items.length<=1000,'请导入 1—1000 条OKR得分');
 const ids=new Set(),plan=[];
 for(const [i,it] of b.items.entries()){
  const a=s.assessments.find(a=>a.id===it?.id&&a.cycleId===c.id),who=a?.employeeName||('第'+(i+1)+'条');
  ensure(!ids.has(it?.id),who+'：重复导入',400);ids.add(it.id);
  const problem=okrEntryProblem(u,a,s);ensure(!problem,who+'：'+problem,problem==='不是你负责的员工'?403:409);
  const sp=okrScoreProblem(it.score);ensure(!sp,who+'：'+sp);
  ensure(it.comment==null||(typeof it.comment==='string'&&it.comment.length<=3000),who+'：评分说明最多3000字');
  plan.push([a,it]);
 }
 for(const [a,it] of plan){if(a.hrbpOkrEvaluation)(a.hrbpOkrHistory||=[]).push(structuredClone(a.hrbpOkrEvaluation));a.hrbpOkrEvaluation={score:it.score,comment:(it.comment||'').trim(),actorId:u.id,at,source:b.from==='bitable'?'bitable':'import'};}
 return plan.length;
}
