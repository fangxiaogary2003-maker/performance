import {randomUUID} from 'node:crypto';
import {ensure} from '../lib/errors.mjs';
import {ineligibleReason} from '../lib/assessment-eligibility.mjs';
import {okrEntryProblem} from '../lib/hrbp-okr-import.mjs';
import {CANDIDATE_OKR} from '../lib/external-okr.mjs';
import {LAYOUTS,blankCandidateSheet,cleanCandidateScores,parseCandidateSheet,summarizeCandidate} from '../lib/candidate-sheet.mjs';

const admin=user=>user.roles.includes('admin');
const blankRecord=()=>({sheet:null,ratings:{},notes:{},adjustments:{},redline:false,comment:'',status:'draft'});

// 候选打分: one rater for the whole board, append-only versions, total written to the month's OKR on submission.
export function candidateReviews(sql){
 sql.exec('CREATE TABLE IF NOT EXISTS candidate_reviews (id TEXT PRIMARY KEY,person_id TEXT NOT NULL,month TEXT NOT NULL,created_by TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(person_id,month));'+
  'CREATE TABLE IF NOT EXISTS candidate_review_versions (review_id TEXT NOT NULL REFERENCES candidate_reviews(id),version INTEGER NOT NULL,actor_id TEXT NOT NULL,updated_at TEXT NOT NULL,action TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(review_id,version));'+
  'CREATE TABLE IF NOT EXISTS candidate_review_switches (id INTEGER PRIMARY KEY,review_id TEXT NOT NULL REFERENCES candidate_reviews(id),open INTEGER NOT NULL,actor_id TEXT NOT NULL,at TEXT NOT NULL);'+
  'CREATE INDEX IF NOT EXISTS candidate_review_switches_review ON candidate_review_switches(review_id,id);'+
  'CREATE TABLE IF NOT EXISTS candidate_review_settings (key TEXT PRIMARY KEY,value TEXT NOT NULL,updated_at TEXT NOT NULL)');
 const latest=`SELECT r.id,r.person_id,r.month,v.version,v.actor_id,v.updated_at,v.payload FROM candidate_reviews r JOIN candidate_review_versions v ON v.review_id=r.id
  AND v.version=(SELECT max(version) FROM candidate_review_versions WHERE review_id=r.id)`;
 const byMonth=sql.prepare(latest+' WHERE r.month=? ORDER BY r.rowid'),byId=sql.prepare(latest+' WHERE r.id=?'),byPerson=sql.prepare(latest+' WHERE r.person_id=? AND r.month=?');
 const insert=sql.prepare('INSERT INTO candidate_review_versions(review_id,version,actor_id,updated_at,action,payload) VALUES(?,?,?,?,?,?)');
 const register=sql.prepare('INSERT INTO candidate_reviews(id,person_id,month,created_by,created_at) VALUES(?,?,?,?,?)');
 const company=()=>{const row=sql.prepare("SELECT revision,payload FROM workspaces WHERE id='company'").get();return {revision:row.revision,s:JSON.parse(row.payload)};};
 const raterId=()=>sql.prepare("SELECT value FROM candidate_review_settings WHERE key='rater_id'").get()?.value||null;
 // The switch is kept apart from the versions, so turning someone off and on never touches or conflicts with their scores.
 const lastSwitch=sql.prepare('SELECT open FROM candidate_review_switches WHERE review_id=? ORDER BY id DESC LIMIT 1'),addSwitch=sql.prepare('INSERT INTO candidate_review_switches(review_id,open,actor_id,at) VALUES(?,?,?,?)');
 const isOpen=id=>(lastSwitch.get(id)?.open??1)===1;
 const setOpen=(id,open,userId,at)=>{if(isOpen(id)!==open)addSwitch.run(id,open?1:0,userId,at);};
 const atomic=fn=>{sql.exec('BEGIN IMMEDIATE');try{const r=fn();sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}};
 const load=row=>row&&{...row,record:JSON.parse(row.payload)};
 const person=(s,id)=>s.people.find(p=>p.id===id);
 const cycleOf=(s,month)=>s.cycles.find(c=>c.month===month);
 const formOf=(s,personId,month)=>{const c=cycleOf(s,month);return c&&s.assessments.find(a=>a.cycleId===c.id&&a.employeeId===personId);};
 const owns=(a,id)=>a?.hrbpOkrEvaluation?.source===CANDIDATE_OKR&&a.hrbpOkrEvaluation.reviewId===id;

 function okrProblem(s,personId,month){
  const a=formOf(s,personId,month);
  if(!a){const reason=ineligibleReason(s,person(s,personId));return '本月没有考核单'+(reason?'（'+reason+'）':'，请先在人员管理中纳入本期名单');}
  return okrEntryProblem({id:a.hrbpId},a,s,{candidate:true});
 }
 function okrState(s,row){
  const {record}=row,a=formOf(s,row.person_id,row.month);
  if(owns(a,row.id)&&!a.externalOkr)return {recorded:true,score:a.hrbpOkrEvaluation.score,at:a.hrbpOkrEvaluation.at,current:record.status==='submitted'&&a.hrbpOkrEvaluation.score===record.result?.total,locked:a.status!=='active'};
  return {recorded:false,problem:okrProblem(s,row.person_id,row.month)};
 }
 const audit=(s,user,action,a,at,details)=>s.audit.push({id:randomUUID(),at,actorId:user.id,actorName:user.name,action,target:a.id,targets:[a.id],details});
 function commit(s,revision,at){
  const changed=sql.prepare("UPDATE workspaces SET payload=?,revision=revision+1,updated_at=? WHERE id='company' AND revision=?").run(JSON.stringify(s),at,revision).changes;
  ensure(Number(changed)===1,'记录已被其他人更新，请刷新后重试',409);
 }
 // The score belongs to the rater even when an administrator retries the write.
 function recordOkr(state,row,user,at){
  const problem=okrProblem(state.s,row.person_id,row.month);if(problem)return problem;
  const a=formOf(state.s,row.person_id,row.month),{result,comment,submittedBy}=row.record;
  if(a.hrbpOkrEvaluation)(a.hrbpOkrHistory||=[]).push(structuredClone(a.hrbpOkrEvaluation));
  a.hrbpOkrEvaluation={score:result.total,comment:'候选打分总分 '+result.total+(comment?'；'+comment:''),actorId:submittedBy,at,source:CANDIDATE_OKR,reviewId:row.id};
  audit(state.s,user,'recordCandidateOkr',a,at,{score:result.total});
  commit(state.s,state.revision,at);return null;
 }
 function withdrawOkr(state,row,user,at){
  const a=formOf(state.s,row.person_id,row.month);if(!owns(a,row.id))return;
  ensure(a.status==='active','本月考核已发布，不能移出',409);
  (a.hrbpOkrHistory||=[]).push({...structuredClone(a.hrbpOkrEvaluation),clearedBy:user.id,clearReason:'移出候选打分',clearedAt:at});delete a.hrbpOkrEvaluation;
  audit(state.s,user,'withdrawCandidateOkr',a,at,{});commit(state.s,state.revision,at);
 }
 const available=(s,user)=>!s.pilotWorkspace&&!!user?.active&&(admin(user)||user.id===raterId());
 function present(s,row){
  const {sheet,status,ratings,notes,adjustments,redline,comment,submittedAt}=row.record,p=person(s,row.person_id);
  return {id:row.id,personId:row.person_id,name:p?.name||'未知人员',dept:p?.departmentPath||p?.dept||'',position:p?.position||'',active:p?.active===true,month:row.month,version:row.version,open:isOpen(row.id),updatedAt:row.updated_at,
   updatedBy:person(s,row.actor_id)?.name||'系统',status:sheet?status:'empty',submittedAt:submittedAt||null,sheet:sheet&&{...sheet,layoutName:LAYOUTS[sheet.layout].name,rule:LAYOUTS[sheet.layout].rule},
   record:{ratings,notes,adjustments,redline,comment},summary:sheet&&summarizeCandidate(sheet,row.record),okr:okrState(s,row)};
 }
 function list(s,user,month){
  ensure(available(s,user),'无权查看候选打分',403);
  ensure(cycleOf(s,month),'请选择系统中已开通的月份');
  const rows=byMonth.all(month).map(load).filter(r=>!r.record.removed&&(admin(user)||isOpen(r.id))),taken=new Set(rows.map(r=>r.person_id)),rater=person(s,raterId());
  // Nobody sees their own sheet here, administrators included.
  return {month,admin:admin(user),rater:rater?{id:rater.id,name:rater.name,active:rater.active===true,me:rater.id===user.id}:null,
   reviews:rows.filter(r=>r.person_id!==user.id).map(r=>present(s,r)),
   people:admin(user)?s.people.filter(p=>p.active&&p.id!==raterId()&&p.id!==user.id).map(p=>({id:p.id,name:p.name,dept:p.departmentPath||p.dept||'',onBoard:taken.has(p.id)})):[]};
 }
 function save(userId,b){
  return atomic(()=>{
   const state=company(),{s}=state,user=person(s,userId),at=new Date().toISOString();
   ensure(available(s,user),'无权操作候选打分',403);
   const store=(row,action,record)=>{const payload=JSON.stringify(record);ensure(Buffer.byteLength(payload)<=1024*1024,'这份表的内容过大，请缩减说明文字',413);insert.run(row.id,(row.version||0)+1,userId,at,action,payload);return {...row,version:(row.version||0)+1,actor_id:userId,updated_at:at,record};};
   const existing=(status='该人员已不在候选打分中，请刷新后核对')=>{const row=load(byId.get(String(b.id||'')));ensure(row&&!row.record.removed&&row.person_id!==userId,status,404);ensure(admin(user)||isOpen(row.id),'管理员已关闭这位人员的打分，请刷新页面',409);if(b.action!=='switch')ensure(b.version===row.version,'这份打分表已更新，请刷新后核对',409);return row;};
   const manage=()=>ensure(admin(user),'仅管理员可以管理候选打分名单',403);
   const place=(personId)=>{
    const p=person(s,personId);ensure(p?.active,'请选择在职人员');ensure(p.id!==userId,'不能把本人加入候选打分，请由其他管理员操作',403);ensure(p.id!==raterId(),'打分人不能作为候选人');
    const old=load(byPerson.get(p.id,b.month));if(old){if(old.record.removed)setOpen(old.id,true,userId,at);return old;}
    const row={id:randomUUID(),person_id:p.id,month:b.month,version:0};register.run(row.id,p.id,b.month,userId,at);return row;
   };
   const template=()=>{if(!b.templateFrom)return null;const from=load(byId.get(String(b.templateFrom)));ensure(from?.record.sheet&&!from.record.removed&&from.person_id!==userId,'所选的参考表不存在，请刷新后重选',404);return blankCandidateSheet(from.record.sheet);};

   if(b.action==='add'){
    manage();ensure(cycleOf(s,b.month),'请选择系统中已开通的月份');
    const ids=b.personIds;ensure(Array.isArray(ids)&&ids.length>0&&ids.length<=100&&new Set(ids).size===ids.length,'请一次选择 1 至 100 位不同的人员');
    const sheet=template();
    return {ids:ids.map(id=>{const row=place(id);ensure(!row.version||row.record.removed,(person(s,id)?.name||'')+'已在本月候选打分中',409);return store(row,'add',{...blankRecord(),sheet}).id;})};
   }
   if(b.action==='import'){
    manage();ensure(cycleOf(s,b.month),'请选择系统中已开通的月份');
    const sheet=parseCandidateSheet(b.rows,typeof b.fileName==='string'?b.fileName:''),p=person(s,b.personId);
    ensure(!sheet.name||sheet.name===p?.name||b.confirmName===true,'表内姓名是“'+sheet.name+'”，与所选人员不一致，请核对');
    const row=place(b.personId);
    if(row.version&&!row.record.removed){
     ensure(row.record.status!=='submitted',p.name+'本月已提交打分，不能替换表格',409);
     ensure(!row.record.sheet||b.replace===true,p.name+'本月已有打分表，请确认是否替换',409);
    }
    return {ids:[store(row,'import',{...blankRecord(),sheet}).id]};
   }
   if(b.action==='template'){
    manage();const row=existing();ensure(!row.record.sheet,'本月已有打分表',409);const sheet=template();ensure(sheet,'请选择参考表');
    return {ids:[store(row,'template',{...blankRecord(),sheet}).id]};
   }
   if(b.action==='switch'){
    manage();ensure(typeof b.open==='boolean','开关状态无效');const row=existing();setOpen(row.id,b.open,userId,at);return {ids:[row.id]};
   }
   if(b.action==='remove'){
    manage();const row=existing();withdrawOkr(state,row,user,at);store(row,'remove',{...row.record,removed:true});return {ids:[]};
   }
   if(b.action==='record'){
    const row=existing();ensure(row.record.status==='submitted','打分尚未提交',409);
    const problem=recordOkr(state,row,user,at);ensure(!problem,'暂时不能录入OKR：'+problem,409);
    return {review:present(company().s,row)};
   }
   if(b.action==='rate'){
    ensure(user.id===raterId(),'只有打分人可以评分',403);
    const row=existing(),{sheet,status}=row.record;ensure(isOpen(row.id),'管理员已关闭这位人员的打分，请刷新页面',409);ensure(sheet,'该人员还没有打分表',409);
    ensure(!okrState(s,row).locked,'本月考核已发布，不能再修改打分',409);
    ensure(b.submit===true||status!=='submitted','打分已提交，修改后请重新提交',409);
    const scores=cleanCandidateScores(sheet,b),result=summarizeCandidate(sheet,scores),record={...row.record,...scores,status:b.submit===true?'submitted':'draft'};
    if(b.submit===true){
     ensure(result.total!==null,'还有 '+(result.open-result.filled)+' 项没有评分，填齐后才能提交');
     ensure(scores.comment||sheet.layout!=='b_sales','这份表要求填写考核评语');
     ensure(scores.comment||!scores.redline,'触碰红线须在评语中写明原因');
     Object.assign(record,{result,submittedAt:at,submittedBy:userId});
    }
    const saved=store(row,b.submit===true?'submit':'rate',record);
    if(b.submit===true)recordOkr(state,saved,user,at);
    return {review:present(company().s,saved)};
   }
   ensure(false,'未知的候选打分操作');
  });
 }
 // Operator-only: the rater is a deployment setting, not an HTTP action.
 function setRater(id){const p=person(company().s,id);ensure(p?.active,'打分人不存在或已停用');sql.prepare("INSERT INTO candidate_review_settings(key,value,updated_at) VALUES('rater_id',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").run(p.id,new Date().toISOString());return p.name;}
 // Sheets are often scored before their month becomes the default working month.
 const latestMonth=user=>sql.prepare(latest).all().map(load).filter(r=>!r.record.removed&&r.person_id!==user.id&&(admin(user)||isOpen(r.id))).map(r=>r.month).sort().at(-1)||null;
 // Who the rater still has to submit for a month; entries without a sheet cannot be scored yet.
 const pending=(s,month)=>byMonth.all(month).map(load).filter(r=>!r.record.removed&&isOpen(r.id)&&r.record.sheet&&r.record.status!=='submitted'&&person(s,r.person_id)?.active).map(r=>person(s,r.person_id).name);
 // Operator-only first import from reviewed files; existing entries for the month are left untouched.
 function seed(entries){
  return atomic(()=>{
   const {s}=company(),at=new Date().toISOString();
   return entries.map(({personId,name,month,fileName,rows})=>{
    const p=person(s,personId);ensure(p?.active&&p.name===name&&p.id!==raterId(),'候选人与系统人员不一致：'+name);ensure(cycleOf(s,month),'月份未开通：'+month);
    const sheet=parseCandidateSheet(rows,fileName);ensure(!sheet.name||sheet.name===name,'表内姓名不一致：'+name);
    if(byPerson.get(p.id,month))return {name,skipped:true};
    const id=randomUUID();register.run(id,p.id,month,'system',at);insert.run(id,1,'system',at,'seed',JSON.stringify({...blankRecord(),sheet}));return {name,id,layout:sheet.layout};
   });
  });
 }
 return {available,list,save,setRater,latestMonth,seed,pending,raterId};
}
