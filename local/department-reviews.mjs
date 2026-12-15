import {randomUUID} from 'node:crypto';
import {ensure} from '../lib/errors.mjs';
import {assessmentWorkflowEnabled} from '../lib/assessment-eligibility.mjs';
import {moduleEnabled} from '../lib/module-policy.mjs';
import {parseReviewTasks,parseReviewChildren,parseRelatedLinks,reviewRating,reviewUrl,summarizeReview} from '../lib/department-review.mjs';

const admin = user => user.roles.includes('admin');
function binding(s,user,ownerId,month) {
  const person=s.people.find(p=>p.id===ownerId);
  if(!person?.active || !user?.active || s.pilotWorkspace) return null;
  const cycle=s.cycles.find(c=>c.month===month);
  const a=cycle && s.assessments.find(a=>a.cycleId===cycle.id && a.employeeId===ownerId);
  if(!a || !assessmentWorkflowEnabled(s,a) || !moduleEnabled(a,'okr') || a.assessmentScope==='ratings_only') return null;
  if(!admin(user) && (user.id===ownerId || person.managerId!==user.id || a.managerId!==user.id)) return null;
  return {owner:person.name,editable:a.status==='active' && user.id!==ownerId};
}

function changeReview(record,b) {
  const task=id=>record.tasks.find(t=>t.id===id);
  if(b.action==='rate'){
    ensure(Array.isArray(b.ratings) && b.ratings.length && b.ratings.length<=record.tasks.length,'请提供要保存的评分');
    const seen=new Set();
    for(const rating of b.ratings){
      ensure(task(rating?.id) && !seen.has(rating.id),'任务已更改或重复，请重新核对',409);
      seen.add(rating.id);
      record.ratings[rating.id]=reviewRating(rating);
    }
  }else if(b.action==='payroll'){
    record.payrollUrl=reviewUrl(b.url);
  }else if(b.action==='links'){
    ensure(task(b.taskId),'考核任务不存在',404);
    (record.taskLinks??={})[b.taskId]={url:reviewUrl(b.url),children:parseRelatedLinks(b.input)};
  }else if(b.action==='children'){
    ensure(task(b.taskId),'考核父项不存在',404);
    const children=record.children??={};
    const map=new Map((children[b.taskId]||[]).map(c=>[c.id,c]));
    for(const child of parseReviewChildren(b.input)){
      ensure(!task(child.id) && !Object.entries(children).some(([id,list])=>id!==b.taskId && list.some(c=>c.id===child.id)),
        '子任务已作为计分项或已关联其他父项');
      map.set(child.id,child);
    }
    children[b.taskId]=[...map.values()];
  }else if(b.action==='import'){
    const tasks=parseReviewTasks(b.input);
    const existing=new Map(record.tasks.map(t=>[t.id,t]));
    if(b.replace===true){
      for(const [id,old] of existing){
        const rating=record.ratings[id];
        if(!tasks.some(t=>t.id===id)){
          ensure(rating?.time==null && rating?.quality==null && !rating?.note && !record.children?.[id]?.length && !record.taskLinks?.[id],
            '不能移除已有评分、评语或关联的任务，请使用合并导入');
          delete record.ratings[id];
        }
      }
    }
    const merged=b.replace===true ? new Map() : new Map(existing);
    const children=new Set(Object.values(record.children||{}).flat().map(c=>c.id));
    for(const t of tasks){
      ensure(!children.has(t.id),'已关联的子任务不能重复计分');
      const old=existing.get(t.id);
      ensure(!old || old.title===t.title,'同一记录 ID 的任务名称发生变化，请核对后再导入');
      merged.set(t.id,{...old,...t});
    }
    ensure(merged.size<=500,'当月任务数量过多，请核对');
    record.tasks=[...merged.values()];
  }else ensure(false,'未知的部门评分操作');
}

// The overview has its own record history. It never writes HRBP/Feishu scores,
// publishes a result, opens a cycle, or sends a payroll instruction.
export function departmentReviews(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS review_departments (id TEXT PRIMARY KEY,name TEXT NOT NULL,owner_id TEXT NOT NULL,created_by TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(name,owner_id));'+
    'CREATE TABLE IF NOT EXISTS department_review_versions (department_id TEXT NOT NULL REFERENCES review_departments(id),month TEXT NOT NULL,version INTEGER NOT NULL,actor_id TEXT NOT NULL,updated_at TEXT NOT NULL,action TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(department_id,month,version))');
  const catalog=()=>sql.prepare('SELECT id,name,owner_id FROM review_departments ORDER BY rowid').all();
  const entry=(id,month)=>sql.prepare('SELECT * FROM department_review_versions WHERE department_id=? AND month=? ORDER BY version DESC LIMIT 1').get(id,month);
  const insert=sql.prepare('INSERT INTO department_review_versions(department_id,month,version,actor_id,updated_at,action,payload) VALUES(?,?,?,?,?,?,?)');
  const register=sql.prepare('INSERT INTO review_departments(id,name,owner_id,created_by,created_at) VALUES(?,?,?,?,?)');
  const atomic=fn=>{
    sql.exec('BEGIN IMMEDIATE');
    try{const result=fn();sql.exec('COMMIT');return result;}
    catch(error){sql.exec('ROLLBACK');throw error;}
  };
  function available(s,user){
    return !s.pilotWorkspace && user.active && (admin(user) || catalog().some(d=>s.cycles.some(c=>binding(s,user,d.owner_id,c.month))));
  }
  function list(s,user,month){
    ensure(available(s,user),'无权查看部门负责人评分',403);
    ensure(s.cycles.some(c=>c.month===month),'请选择系统中已开通的月份');
    const departments=[];
    for(const d of catalog()){
      const scope=binding(s,user,d.owner_id,month);
      if(!scope)continue;
      const row=entry(d.id,month);
      const record=row ? JSON.parse(row.payload) : {tasks:[],ratings:{}};
      const updatedBy=row?.action==='seed'?'源文件':s.people.find(p=>p.id===row?.actor_id)?.name;
      departments.push({id:d.id,name:d.name,...scope,version:row?.version||0,updatedAt:row?.updated_at,updatedBy,
        record,summary:summarizeReview(record)});
    }
    const candidates=admin(user) ? s.people.filter(p=>binding(s,user,p.id,month)?.editable)
      .map(p=>({id:p.id,name:p.name,dept:p.departmentPath||p.dept})) : [];
    return {month,departments,candidates,admin:admin(user)};
  }
  function save(userId,b){
    return atomic(()=>{
      // Read current permissions inside the same transaction as the version check.
      const s=JSON.parse(sql.prepare("SELECT payload FROM workspaces WHERE id='company'").get().payload);
      const user=s.people.find(p=>p.id===userId);
      ensure(user?.active && !s.pilotWorkspace,'账号已停用或无权操作',403);
      const now=new Date().toISOString();
      if(b?.action==='add'){
        ensure(admin(user) && binding(s,user,b.ownerId,b.month)?.editable,'请指定可考核的部门负责人',403);
        const name=typeof b.name==='string' && b.name.trim();
        ensure(name && name.length<=50,'请填写部门名称，最多 50 字');
        ensure(!catalog().some(d=>d.name===name && d.owner_id===b.ownerId),'该部门和负责人已添加',409);
        const id=randomUUID();
        register.run(id,name,b.ownerId,userId,now);
        return {id,version:0};
      }
      const d=catalog().find(row=>row.id===b?.id);
      ensure(d && binding(s,user,d.owner_id,b.month)?.editable,'无权修改此部门或月份的评分',403);
      const previous=entry(d.id,b.month);
      ensure(b.version===(previous?.version||0),'该部门当月记录已由他人更新。请保留本次填写内容，重新载入后核对。',409);
      const record=previous ? JSON.parse(previous.payload) : {tasks:[],ratings:{}};
      changeReview(record,b);
      const payload=JSON.stringify(record);
      ensure(Buffer.byteLength(payload)<=2*1024*1024,'该部门本月数据过大，请缩减说明文字',413);
      const version=b.version+1;
      insert.run(d.id,b.month,version,userId,now,b.action,payload);
      return {id:d.id,month:b.month,version,updatedAt:now,updatedBy:user.name,record,summary:summarizeReview(record)};
    });
  }
  // Operator-only, never exposed as an HTTP operation. Caller supplies reviewed
  // employee IDs and snapshot contents separately from the public application.
  function seed(rows){
    return atomic(()=>{
      const s=JSON.parse(sql.prepare("SELECT payload FROM workspaces WHERE id='company'").get().payload);
      const now=new Date().toISOString();
      for(const {id,name,ownerId,owner,month,record} of rows){
        const scope=binding(s,{id:'system',roles:['admin'],active:true},ownerId,month);
        ensure(scope?.owner===owner && scope.editable,'负责人或当月考评状态不匹配');
        const existing=catalog().find(d=>d.id===id);
        if(existing){
          ensure(existing.owner_id===ownerId && existing.name===name,'已存在其他负责人绑定');
          if(entry(id,month))continue;
        }else register.run(id,name,ownerId,'snapshot',now);
        const ids=new Set();
        for(const t of record.tasks){
          ensure(t.title && t.id && !Object.hasOwn(Object.prototype,t.id) && !ids.has(t.id) &&
            Number.isFinite(t.weight) && t.weight>=0 && t.weight<=100,'源任务无效');
          ids.add(t.id);reviewRating(t);reviewUrl(t.sourceUrl);reviewUrl(t.projectUrl);
        }
        for(const [key,r] of Object.entries(record.ratings)){ensure(ids.has(key),'评分关联错误');reviewRating(r);}
        for(const [key,items] of Object.entries(record.children||{})){
          ensure(ids.has(key),'父任务关联错误');
          for(const c of items)reviewUrl(c.url);
        }
        for(const e of record.excluded||[])reviewUrl(e.url);
        insert.run(id,month,1,'snapshot',now,'seed',JSON.stringify(record));
      }
    });
  }
  return {available,list,save,seed};
}
