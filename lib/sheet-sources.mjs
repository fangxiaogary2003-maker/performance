import {tasksOnly} from './module-policy.mjs';
import {rowsType} from './work-sheet.mjs';
// 考评表维护：引用已有的工作任务考核表。来源只限当前登录人本来就能查看的考核单。
// 上周期取该员工最近一次有考核表的考核；同岗位按人员管理里的岗位名称完全一致匹配。
export function sheetSources(s,a){
 const cycle=x=>s.cycles.find(c=>c.id===x.cycleId),month=cycle(a)?.month||'',now=x=>(s.people.find(p=>p.id===x.employeeId)?.position||x.position||'').trim(),then=x=>(x.position||'').trim()||now(x),position=now(a);
 const usable=s.assessments.filter(x=>x.id!==a.id&&!x.reviewOnly&&x.workSheet?.rows?.length&&cycle(x)&&(rowsType(x.workSheet.rows)==='production')===tasksOnly(a)),before=usable.filter(x=>cycle(x).month<month),other=x=>x.employeeId!==a.employeeId;
 const latest=list=>{const by=new Map();for(const x of list){const y=by.get(x.employeeId);if(!y||cycle(x).month>cycle(y).month)by.set(x.employeeId,x);}return [...by.values()];};
 const show=list=>list.map(x=>({id:x.id,name:x.employeeName,department:x.department||'',cycle:cycle(x),sheet:x.workSheet})).sort((x,y)=>x.name.localeCompare(y.name,'zh-CN'));
 return {position,own:show(latest(before.filter(x=>!other(x)))),peers:position?show(usable.filter(x=>other(x)&&cycle(x).month===month&&now(x)===position)):[],past:position?show(latest(before.filter(x=>other(x)&&then(x)===position))):[]};
}
// 只引用任务或指标本身；完成情况、自评、上级评分、数据来源和附加列不带入。
export const copyPlan=sheet=>sheet.rows.map(({type,title,weight,goal,standard,due,criteria})=>({...(type==='kpi'?{type,goal,criteria}:type==='production'?{type,goal}:{}),title,weight,standard,...(type==='production'?{}:{due})}));
