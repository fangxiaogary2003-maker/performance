import {ensure} from './errors.mjs';
import {setupGate,gateText} from './form-setup-state.mjs';
import {tasksOnly} from './module-policy.mjs';
import {workSheetProblem} from './work-sheet.mjs';
// 工作任务考核表：员工写完成情况（工作总结）时，可以给每一项任务或指标上传附件。
// 文件本身存在附件目录，考核表的每一行只记 files:[{id,name,size,at}]；上传、删除立即生效，不改考核表版本，正在填写的内容不受影响。
export const FILES_PER_ROW=10,FILE_BYTES=10*1024*1024,FILES_BYTES=100*1024*1024;
export const FILE_RULE='每项最多10个，单个不超过10MB';
// 可执行程序和脚本不收，其余格式不限。
const BLOCKED=/\.(exe|msi|bat|cmd|com|scr|pif|ps1|vbs|vbe|js|jse|wsf|wsh|hta|jar|lnk|reg|dll|sh|apk)$/i;
export const sizeText=n=>n>=1024*1024?Math.round(n/1024/1024*10)/10+' MB':Math.max(1,Math.round(n/1024))+' KB';
// 单个文件是否可以上传，页面和服务器用同一套检查。
export const fileProblem=(name,size)=>!String(name||'').trim()?'文件没有名称':BLOCKED.test(String(name).trim())?'不能上传程序或脚本文件':!(size>0)?'文件是空的':size>FILE_BYTES?'文件超过10MB':'';
// 与填写完成情况、自评的时间一致：HRBP确认考评表之后，到提交考核（或上级评分）之前；退回后可以再改。
export function attachProblem(s,u,a){
 if(!a)return '考核单不存在';if(a.employeeId!==u.id)return '仅员工本人可以上传或删除附件';if(tasksOnly(a))return '产线员工不用填写工作总结，无需上传附件';
 const problem=workSheetProblem(s,u,a,'employee');if(problem)return problem;if(!a.workSheet)return '还没有工作任务考核表';const gate=setupGate(s,a);return gate?gateText(gate,a):null;
}
const rowOf=(a,rowId)=>{const r=a.workSheet.rows.find(r=>r.id===rowId);ensure(r,'任务刚被更新，请刷新后再操作',409);return r;};
const allowed=(s,u,a)=>{const problem=attachProblem(s,u,a);ensure(!problem,problem,/^仅员工/.test(problem||'')?403:409);};
export function checkAttach(s,u,a,rowId,name,size){
 allowed(s,u,a);const r=rowOf(a,rowId),bad=fileProblem(name,size);ensure(!bad,bad);ensure((r.files||[]).length<FILES_PER_ROW,'每项任务最多上传'+FILES_PER_ROW+'个附件',409);
 ensure(a.workSheet.rows.flatMap(r=>r.files||[]).reduce((n,f)=>n+f.size,size)<=FILES_BYTES,'这张考核表的附件合计不能超过100MB',409);return r;
}
export function addSheetFile(s,u,a,rowId,file){const r=checkAttach(s,u,a,rowId,file.name,file.size);(r.files||=[]).push(file);}
export function removeSheetFile(s,u,b){
 const a=s.assessments.find(a=>a.id===b.id);allowed(s,u,a);const r=rowOf(a,b.rowId),f=(r.files||[]).find(f=>f.id===b.fileId);ensure(f,'附件已删除',404);
 r.files=r.files.filter(x=>x!==f);if(!r.files.length)delete r.files;return {target:a.id,name:f.name};
}
export function findSheetFile(s,id){for(const a of s.assessments)for(const r of a.workSheet?.rows||[]){const file=r.files?.find(f=>f.id===id);if(file)return {a,file};}return null;}
