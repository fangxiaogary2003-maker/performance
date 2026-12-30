import {ensure} from './errors.mjs';
import {setRosterParticipation} from './cycle-roster.mjs';
import {syncOutOfDateAssessments} from './person-relations.mjs';
// 同步飞书人员不会恢复手动停用的账号。这里把“飞书在职、本系统停用”的账号列出来，由管理员批量启用。
// contacts 为最近一次读取的飞书名单；飞书里已离职或不在名单里的不能在这里启用。
export function disabledContacts(s,contacts){
 if(!contacts?.length)return null;const live=new Map(contacts.filter(c=>c.active).map(c=>[c.openId,c])),off=s.people.filter(p=>p.active===false&&p.feishuOpenId),people=off.filter(p=>live.has(p.feishuOpenId)),ids=new Set(people.map(p=>p.id));
 // 停用期间还开着的考核单：启用后会重新计入考核进度。
 const cycles=s.cycles.map(c=>({id:c.id,month:c.month,regular:!!c.regular,count:s.assessments.filter(a=>a.cycleId===c.id&&a.status==='active'&&!a.reviewOnly&&ids.has(a.employeeId)).length})).filter(c=>c.count).sort((a,b)=>b.month.localeCompare(a.month));
 return {people:people.map(p=>({id:p.id,name:p.name,department:p.departmentPath||p.dept||'',position:p.position||''})),gone:off.filter(p=>!live.has(p.feishuOpenId)).map(p=>p.name),cycles};
}
export function enablePeople(s,u,contacts,b,at){
 ensure(u.roles?.includes('admin'),'需要管理员权限',403);const found=disabledContacts(s,contacts);ensure(found,'请先同步飞书人员，再启用账号',409);
 const ids=[...new Set(Array.isArray(b.ids)?b.ids:[])],can=new Set(found.people.map(p=>p.id)),skip=[...new Set(Array.isArray(b.skipCycleIds)?b.skipCycleIds:[])];
 ensure(ids.length,'请选择要启用的账号');ensure(ids.every(id=>can.has(id)),'名单刚被更新，请刷新后重新选择',409);ensure(skip.every(id=>found.cycles.some(c=>c.id===id)),'考核周期刚被更新，请刷新后重新选择',409);
 // 不参加的周期：先移出本期名单，再启用，填过的内容保留，可以在考核人员维护里恢复。
 let left=0;for(const cycleId of skip)for(const id of ids)if(s.assessments.some(a=>a.cycleId===cycleId&&a.employeeId===id&&a.status==='active'&&!a.reviewOnly)){setRosterParticipation(s,u,{cycleId,personId:id,include:false,reason:'启用账号时选择不参加本期考核'},at);left++;}
 const people=ids.map(id=>s.people.find(p=>p.id===id));for(const p of people)p.active=true;
 // 上级停用时，同步会把下属的直属上级留空；上级恢复后按飞书补上。手动指定的不动。
 const byOpen=new Map(s.people.filter(p=>p.feishuOpenId).map(p=>[p.feishuOpenId,p]));
 for(const c of contacts){const p=byOpen.get(c.openId),m=byOpen.get(c.leaderOpenId);if(!p?.active||!m?.active||m===p||p.managerAssignmentSource==='manual'||p.managerId)continue;p.feishuManagerId=m.id;p.managerId=m.id;people.push(p);}
 for(const p of s.people)if(p.active&&!p.roles.includes('manager')&&s.people.some(x=>x.active&&x.managerId===p.id))p.roles.push('manager');
 const relinked=syncOutOfDateAssessments(s,u,'启用账号',at,'feishu_directory',[...new Set(people)]).length;
 return {enabled:ids.length,removed:left,relinkedForms:relinked,names:ids.map(id=>s.people.find(p=>p.id===id).name)};
}
