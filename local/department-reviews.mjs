import {randomUUID} from 'node:crypto';
import {ensure} from '../lib/errors.mjs';
import {assessmentWorkflowEnabled} from '../lib/assessment-eligibility.mjs';
import {moduleEnabled} from '../lib/module-policy.mjs';
import {parseReviewTasks,parseReviewChildren,parseRelatedLinks,reviewRating,reviewUrl,summarizeReview} from '../lib/department-review.mjs';

import {firstReviewMonth,sheets,readLeadSheet,leadSnapshot} from './review-sheets.mjs';
import {matchExternalOkrScope} from '../lib/external-okr.mjs';
import {mergeSheet,queueRating,resolveRating,writeIntent} from './review-merge.mjs';

const reviewGroups = Object.freeze(['品牌事业部','业务中心','品质中台部']);
const admin = user => user.roles.includes('admin');
function binding(s,user,ownerId,month) {
  const person=s.people.find(p=>p.id===ownerId);
  if(!person?.active || !user?.active || s.pilotWorkspace) return null;
  const cycle=s.cycles.find(c=>c.month===month&&!c.regular);
  const a=cycle && s.assessments.find(a=>a.cycleId===cycle.id && a.employeeId===ownerId);
  if(!a || !assessmentWorkflowEnabled(s,a) || !moduleEnabled(a,'okr') || a.assessmentScope==='ratings_only') return null;
  if(!admin(user) && (user.id===ownerId || person.managerId!==user.id || a.managerId!==user.id)) return null;
  return {owner:person.name,editable:a.status==='active' && a.externalOkr?.state!=='confirmed' && user.id!==ownerId};
}

function changeReview(record,b,actor,linked) {
  const task=id=>record.tasks.find(t=>t.id===id);
  if(b.action==='rate'){
    ensure(Array.isArray(b.ratings) && b.ratings.length && b.ratings.length<=record.tasks.length,'请提供要保存的评分');
    const seen=new Set();
    for(const rating of b.ratings){
      ensure(task(rating?.id) && !seen.has(rating.id),'任务已更改或重复，请重新核对',409);
      seen.add(rating.id);
      record.ratings[rating.id]=linked?queueRating(task(rating.id),record.ratings[rating.id],rating,actor):reviewRating(rating);
    }
  }else if(b.action==='resolve'&&linked){
    resolveRating(record,b,actor);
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
    ensure(!linked,'已关联飞书，请在原表维护考核任务',409);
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

// The append-only review history is also the durable outbox for signed changes.
export function departmentReviews(sql,{connected=false}={}) {
  const states=new Map();
  let schedule=()=>{};
  const linked=(key,month)=>connected&&month>=firstReviewMonth&&sheets.has(key);
  const company=()=>JSON.parse(sql.prepare("SELECT payload FROM workspaces WHERE id='company'").get().payload);
  const form=(s,d,month)=>s.assessments.find(a=>a.employeeId===d.owner_id&&a.cycleId===s.cycles.find(c=>c.month===month&&!c.regular)?.id);
  function ownerOf(s,d){
    const person=s.people.find(p=>p.id===d?.owner_id);
    ensure(!s.pilotWorkspace&&person?.active&&person.feishuOpenId&&s.people.filter(p=>p.active&&p.feishuOpenId===person.feishuOpenId).length===1,'负责人飞书身份缺失或重复',409);
    return person;
  }
  function eligible(s,d,month,actor){
    const a=form(s,d,month),p=ownerOf(s,d),source=sheets.get(d.id);
    const user=actor?s.people.find(p=>p.id===actor):{id:'system',active:true,roles:['admin']};
    return linked(d.id,month)&&user&&binding(s,user,d.owner_id,month)?.editable&&
      a.assessmentScope==='hrbp_okr'&&a.collaborationMode==='monthly'&&matchExternalOkrScope(a,p,source,s)&&
      (a.externalOkr?a.externalOkr.sourceId===source.sourceId&&a.externalOkr.openId===p.feishuOpenId:!a.hrbpOkrEvaluation&&!a.workSheet);
  }
  function syncInfo(s,d,month){
    if(!linked(d.id,month))return {};
    const a=form(s,d,month),e=a?.externalOkr;
    return {sync:{...states.get(d.id),state:e?.state,score:e?.score,locked:e?.state==='confirmed',
      sourceUrl:sheets.get(d.id).sourceUrl,problem:e?.problems?.[0]}};
  }
  sql.exec('CREATE TABLE IF NOT EXISTS review_departments (id TEXT PRIMARY KEY,name TEXT NOT NULL,owner_id TEXT NOT NULL,created_by TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(name,owner_id));'+
    'CREATE TABLE IF NOT EXISTS department_review_versions (department_id TEXT NOT NULL REFERENCES review_departments(id),month TEXT NOT NULL,version INTEGER NOT NULL,actor_id TEXT NOT NULL,updated_at TEXT NOT NULL,action TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(department_id,month,version))');
  // Group assignments are independent of the stable Feishu keys, task versions and review permissions.
  sql.exec('CREATE TABLE IF NOT EXISTS department_review_groups (owner_id TEXT NOT NULL,revision INTEGER NOT NULL,group_name TEXT,actor_id TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(owner_id,revision))');
  const membership=sql.prepare('INSERT INTO department_review_groups (owner_id,revision,group_name,actor_id,updated_at) VALUES (?,?,?,?,?)');
  const catalog=()=>sql.prepare(`SELECT d.id,d.name,d.owner_id,g.group_name,coalesce(g.revision,0) AS group_revision
    FROM review_departments d LEFT JOIN department_review_groups g ON g.owner_id=d.owner_id
    AND g.revision=(SELECT max(revision) FROM department_review_groups WHERE owner_id=d.owner_id)
    ORDER BY d.rowid`).all();
  const entry=(id,month)=>sql.prepare('SELECT * FROM department_review_versions WHERE department_id=? AND month=? ORDER BY version DESC LIMIT 1').get(id,month);
  const insert=sql.prepare('INSERT INTO department_review_versions(department_id,month,version,actor_id,updated_at,action,payload) VALUES(?,?,?,?,?,?,?)');
  const register=sql.prepare('INSERT INTO review_departments(id,name,owner_id,created_by,created_at) VALUES(?,?,?,?,?)');
  const atomic=fn=>{
    sql.exec('BEGIN IMMEDIATE');
    try{const result=fn();sql.exec('COMMIT');return result;}
    catch(error){sql.exec('ROLLBACK');throw error;}
  };
  // Keep existing work accessible while awaiting classification. Empty, removed manual entries stay hidden.
  const visible=(d,month)=>!d.group_revision || d.group_name || linked(d.id,month) || !!entry(d.id,month);
  function available(s,user){
    return !s.pilotWorkspace && user.active && (admin(user) || catalog().some(d=>s.cycles.some(c=>binding(s,user,d.owner_id,c.month)&&visible(d,c.month))));
  }
  function list(s,user,month){
    ensure(available(s,user),'无权查看部门负责人评分',403);
    ensure(s.cycles.some(c=>c.month===month),'请选择系统中已开通的月份');
    const departments=[];
    const rows=catalog();
    for(const d of rows){
      const scope=binding(s,user,d.owner_id,month);
      if(!scope||!visible(d,month))continue;
      const row=entry(d.id,month);
      const record=row ? JSON.parse(row.payload) : {tasks:[],ratings:{}};
      const updatedBy=row?.action==='seed'?'源文件':row?.action==='sheet'?'飞书':s.people.find(p=>p.id===row?.actor_id)?.name;
      departments.push({id:d.id,name:d.name,group:d.group_name,groupRevision:d.group_revision,...scope,...syncInfo(s,d,month),version:row?.version||0,updatedAt:row?.updated_at,updatedBy,
        record,summary:summarizeReview(record)});
    }
    const owners=new Map(rows.map(d=>[d.owner_id,d]));
    const candidates=admin(user) ? s.people.flatMap(p=>{
      const existing=owners.get(p.id);
      if(existing?.group_name)return [];
      const scope=binding(s,user,p.id,month);
      if(!scope || (!existing&&!scope.editable))return [];
      return [{id:p.id,name:p.name,dept:p.departmentPath||p.dept,existing:!!existing&&!!visible(existing,month)}];
    }) : [];
    return {month,groups:reviewGroups,departments,candidates,admin:admin(user)};
  }
  function save(userId,b){
    const saved=atomic(()=>{
      // Read current permissions inside the same transaction as the version check.
      const s=JSON.parse(sql.prepare("SELECT payload FROM workspaces WHERE id='company'").get().payload);
      const user=s.people.find(p=>p.id===userId);
      ensure(user?.active && !s.pilotWorkspace,'账号已停用或无权操作',403);
      const now=new Date().toISOString();
      if(b?.action==='add'||b?.action==='regroup'){
        ensure(admin(user),'仅管理员可以管理部门负责人',403);
        ensure(s.cycles.some(c=>c.month===b.month),'请选择系统中已开通的月份');
        const group=b.group;
        ensure(reviewGroups.includes(group)||(b.action==='regroup'&&group===null),'请选择品牌事业部、业务中心或品质中台部');
        const rows=catalog();
        if(b.action==='regroup'){
          const d=rows.find(row=>row.id===b.id);
          ensure(d&&binding(s,user,d.owner_id,b.month),'负责人不在当月考核范围',403);
          ensure(b.groupRevision===d.group_revision,'负责人归属已更新，请刷新后重试',409);
          ensure(d.group_name!==group,'负责人已在当前分组',409);
          membership.run(d.owner_id,d.group_revision+1,group,userId,now);
          return {id:d.id,group};
        }
        const ids=b.ownerIds;
        ensure(Array.isArray(ids)&&ids.length>0&&ids.length<=100&&new Set(ids).size===ids.length,'请一次选择 1 至 100 位不同的负责人');
        const added=ids.map(ownerId=>{
          const existing=rows.find(row=>row.owner_id===ownerId);
          const scope=binding(s,user,ownerId,b.month);
          ensure(scope&&(existing||scope.editable),'请指定可考核的部门负责人',403);
          ensure(!existing?.group_name,'所选人员已归组，请刷新后使用“调整部门”',409);
          const id=existing?.id||randomUUID();
          if(!existing){
            const person=s.people.find(p=>p.id===ownerId);
            register.run(id,person.dept||person.departmentPath||'负责人',ownerId,userId,now);
          }
          membership.run(ownerId,(existing?.group_revision||0)+1,group,userId,now);
          return id;
        });
        return {id:added[0],ids:added,group};
      }
      const d=catalog().find(row=>row.id===b?.id);
      ensure(d && visible(d,b.month) && binding(s,user,d.owner_id,b.month)?.editable,'无权修改此部门或月份的评分',403);
      const previous=entry(d.id,b.month);
      const record=previous ? JSON.parse(previous.payload) : {tasks:[],ratings:{}};
      const live=linked(d.id,b.month);
      const current=previous?.version||0;
      if(b.version!==current){
        // Background ACKs often arrive while the reviewer is typing in the next
        // row. Only rebase if the touched rows and their source values are intact.
        const stale='本月记录已更新。请保留本次填写内容，重新载入后核对。';
        ensure(live&&b.action==='rate'&&Array.isArray(b.ratings)&&Number.isSafeInteger(b.version)&&b.version>0&&b.version<current,stale,409);
        const older=sql.prepare('SELECT payload FROM department_review_versions WHERE department_id=? AND month=? AND version=?').get(d.id,b.month,b.version);
        ensure(older,stale,409);
        const old=JSON.parse(older.payload);
        for(const rating of b.ratings){
          const id=rating?.id,then=old.tasks.find(t=>t.id===id),now=record.tasks.find(t=>t.id===id);
          ensure(then&&now&&then.title===now.title&&then.weight===now.weight&&then.remote?.id===now.remote?.id&&
            JSON.stringify(old.ratings[id])===JSON.stringify(record.ratings[id])&&
            (JSON.stringify(then.remote)===JSON.stringify(now.remote)||then.pending&&!now.pending),stale,409);
        }
      }
      if(live)ensure(eligible(s,d,b.month,userId),'负责人或考核范围变动，请核对后操作',409);
      changeReview(record,b,userId,live);
      const payload=JSON.stringify(record);
      ensure(Buffer.byteLength(payload)<=2*1024*1024,'该部门本月数据过大，请缩减说明文字',413);
      const version=current+1;
      insert.run(d.id,b.month,version,userId,now,b.action,payload);
      return {id:d.id,month:b.month,version,updatedAt:now,updatedBy:user.name,record,summary:summarizeReview(record),...syncInfo(s,d,b.month)};
    });
    if(saved.sync&&['rate','resolve'].includes(b.action))schedule(b.id);
    return saved;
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
  function target(key){
    const s=company(),d=catalog().find(d=>d.id===key);
    if(!connected||!d||!sheets.has(key))return null;
    const owner=ownerOf(s,d).feishuOpenId;
    const months=s.cycles.filter(c=>!c.regular).map(c=>c.month).filter(m=>eligible(s,d,m));
    return {owner,months};
  }
  function reconcile(key,owner,sheet){
    return atomic(()=>{
      const s=company(),d=catalog().find(d=>d.id===key),source=sheets.get(key);
      ensure(ownerOf(s,d).feishuOpenId===owner,'负责人已变更',409);
      const intents=[];
      for(const {month} of s.cycles.filter(c=>!c.regular)){
        if(!eligible(s,d,month))continue;
        const row=entry(key,month),group=sheet.months.get(month);
        if(!row&&!group?.tasks.length)continue;
        const record=mergeSheet(row?JSON.parse(row.payload):{tasks:[],ratings:{}},group,source);
        const payload=JSON.stringify(record);
        ensure(Buffer.byteLength(payload)<=2*1024*1024,'飞书当月数据过大',413);
        let version=row?.version||0;
        if(payload!==row?.payload)insert.run(key,month,++version,'system',new Date().toISOString(),'sheet',payload);
        for(const t of record.tasks){
          const intent=writeIntent(record,t,source);
          if(intent)intents.push({...intent,month,version});
        }
      }
      return intents;
    });
  }
  function authorize(key,owner,intent){
    const s=company(),d=catalog().find(d=>d.id===key);
    ensure(ownerOf(s,d).feishuOpenId===owner&&intent.actor&&eligible(s,d,intent.month,intent.actor),'评分权限或本月状态已变化，暂停写回',409);
    ensure(entry(key,intent.month)?.version===intent.version,'评分已变化，等待重新核对',409);
  }
  function beforeConfirm(s,a){
    const month=s.cycles.find(c=>c.id===a.cycleId)?.month;
    for(const d of catalog().filter(d=>d.owner_id===a.employeeId&&linked(d.id,month))){
      const row=entry(d.id,month);
      ensure(!row||!JSON.parse(row.payload).tasks.some(t=>t.pending),'部门负责人评分仍有草稿或待处理差异，请先核对同步',409);
    }
  }
  async function readFormal({source,request,clock,renewLock,board}){
    const key=source.leadKey,owner=target(key)?.owner;
    ensure(owner,'尚未配置部门负责人',409);
    const original=sheets.get(key);
    // Only the personal total uses the chart's automatic calendar month. Keep review drafts keyed as before.
    const formal=key==='design'&&board?{...original,fields:{...original.fields,period:'fldUAUiqn4'}}:original;
    const sheet=await readLeadSheet(formal,owner,request,renewLock);
    ensure(target(key)?.owner===owner,'负责人已变更',409);
    return leadSnapshot(sheet,owner,source.sourceId,clock().toISOString());
  }
  return {available,list,save,seed,target,reconcile,authorize,readFormal,beforeConfirm,
    onRating(fn){schedule=fn;},setStatus(key,info){states.set(key,info);}};

}
