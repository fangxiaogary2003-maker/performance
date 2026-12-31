import {ensure} from './errors.mjs';
import {visibleCycles} from './assessment-period.mjs';
// 考核完毕的周期不再出现在考核人员维护、跨部门评分人指定、考评表维护里，避免改错月份。
// 两种情况算完毕：自己负责的人员结果都已发布；或管理员标记了考核完毕（可以重新打开）。
export function cycleStats(data,cycleId){
 const rows=(data.roster||[]).filter(r=>r.cycleId===cycleId&&r.canManage&&r.state==='included'),open=rows.filter(r=>r.assessmentStatus==='active'&&r.active!==false).length;
 return {total:rows.length,open,done:rows.filter(r=>r.assessmentStatus!=='active').length};
}
export function cycleFinished(data,c){if(c.finished)return true;const x=cycleStats(data,c.id);return x.done>0&&x.open===0;}
export const maintainableCycles=data=>visibleCycles(data.cycles,'').filter(c=>!cycleFinished(data,c));
// 后面还有更新的考核月份在进行：提醒这是较早的月份。
export const isEarlierCycle=(list,c)=>!!c&&!c.regular&&list.some(x=>!x.regular&&x.month>c.month);
export function setCycleFinished(s,u,b,at){
 ensure(u.roles?.includes('admin'),'仅管理员可以标记考核完毕',403);ensure(typeof b?.on==='boolean','请选择考核周期状态');
 const c=s.cycles.find(c=>c.id===b.cycleId);ensure(c,'考核周期不存在',404);ensure(!!c.finished!==b.on,b.on?'该周期已经标记为考核完毕':'该周期没有标记考核完毕',409);
 if(b.on)c.finished={at,by:u.id,byName:u.name};else delete c.finished;return {target:c.id};
}
