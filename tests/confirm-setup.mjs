import {keyOf,setupProblem} from '../lib/form-setup-state.mjs';
// 2026年12月起，员工填写自评前考评表须已确认：测试其他流程时用它直接跳过这一步。
// 没有设置工作任务的，按“直接填写任务分”处理。
export function confirmSetup(s,id){
 const a=s.assessments.find(a=>a.id===id);if(a.status!=='active')return;
 if(setupProblem(a)&&!a.workSheet)a.directScore={by:'test',at:'2026-12-01T00:00:00.000Z'};
 a.formConfirm={key:keyOf(a),by:'test',byName:'HRBP',at:'2026-12-01T00:00:00.000Z'};
}
// 回到HRBP确认之前。
export function unconfirm(s,id){delete s.assessments.find(a=>a.id===id).formConfirm;}
// 员工按正常流程填写：先录入任务，考评表确认后再填完成情况和自评。任何一步不通过，都不保存。
export function employeeSave(s,u,id,rows,version,mutate){
 const find=x=>x.assessments.find(a=>a.id===id),withIds=(a,list)=>list.length===a.workSheet.rows.length?list.map((r,i)=>r&&{...r,id:r.id||a.workSheet.rows[i].id}):list;
 const put=(x,list,v)=>mutate(x,u,'saveWorkSheet',{id,kind:'employee',version:v,rows:list});
 if(find(s).workSheet){if(find(s).status==='active')confirmSetup(s,id);return put(s,withIds(find(s),rows),version);}
 const run=x=>{put(x,rows,version);confirmSetup(x,id);put(x,withIds(find(x),rows),find(x).workSheet.version);delete find(x).workSheetHistory;};
 run(structuredClone(s));run(s);
}
