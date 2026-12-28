// 季度考核（经理级及以上管理岗位），2026年第四季度起。与月度考核单分开保存，不影响月度得分、等级和报告。
// 五项一律10分制：公司季度利润由管理员录入一次、全体相同；部门指标、价值观、人才建设由直属上级一次评完；跨部门由两位指定评分人评五个维度。
import {reviewedAdjust,addSuggestion,withdrawSuggestion,pendingSuggestions,pendingSuggestionText,publicItems,adjustTotals,applyAdjust} from './score-adjust.mjs';
import {ensure} from './errors.mjs';
import template from './form-template.json' with {type:'json'};
import {gradeBand} from './grade-policy.mjs';
import {currentMonth} from './assessment-period.mjs';
export const QUARTER_FROM='2026-Q4';
export const QUARTER_ITEMS=[
 {key:'profit',name:'公司季度利润',weight:10,by:'管理员统一录入'},
 {key:'target',name:'部门指标',weight:60,by:'直属上级'},
 {key:'values',name:'价值观',weight:10,by:'直属上级'},
 {key:'collaboration',name:'跨部门',weight:10,by:'两位指定评分人'},
 {key:'talent',name:'人才建设',weight:10,by:'直属上级'}];
export const MANAGER_ITEMS=QUARTER_ITEMS.filter(i=>['target','values','talent'].includes(i.key));
export const QUARTER_BANDS='只看季度总分：90分及以上优秀，85分及以上良好，75分及以上合格，70分及以上待改进，70分以下不合格';
export const quarterOf=month=>month.slice(0,4)+'-Q'+Math.ceil(Number(month.slice(5,7))/3);
export const quarterLabel=q=>q.slice(0,4)+'年第'+'一二三四'[Number(q.slice(6))-1]+'季度';
export const quarterMonths=q=>{const e=Number(q.slice(6))*3;return [e-2,e-1,e].map(m=>q.slice(0,4)+'-'+String(m).padStart(2,'0'));};
export function quarterList(now=new Date()){const out=[],last=quarterOf(currentMonth(now));let [y,n]=[Number(QUARTER_FROM.slice(0,4)),Number(QUARTER_FROM.slice(6))];for(let q=QUARTER_FROM;q<=last;q=y+'-Q'+n){out.unshift(q);if(++n>4){n=1;y++;}}return out.length?out:[QUARTER_FROM];}
// 默认打开最近一个已经结束的季度；首个季度没结束时就是首个季度。
export const defaultQuarter=(now=new Date())=>{const list=quarterList(now);return list[1]||list[0];};
export const managerLevel=p=>p?.managerLevel===true;
const isAdmin=u=>!!u.roles?.includes('admin');
const viewer=u=>isAdmin(u)||!!u.roles?.includes('viewer');
const score=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10;
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
const text=(v,max,label,required=true)=>{const t=typeof v==='string'?v.trim():'';ensure(!required||t,'请填写'+label);ensure(t.length<=max,label+'最多'+max+'字');return t;};
const person=(s,id)=>s.people.find(p=>p.id===id);
const setting=(s,q)=>s.quarterSettings?.[q]||{};
// 未发布的考核单始终使用人员当前的上级、HRBP和部门；发布时固定下来。
export function liveReview(s,r){
 if(r.status!=='active')return r;const p=person(s,r.employeeId);if(!p)return r;
 return {...r,employeeName:p.name,department:p.departmentPath||p.dept||'',dept:p.dept||'',position:p.position||'',managerId:p.managerId||null,hrbpId:p.hrbpId||null};
}
const collabScore=e=>e&&template.collaboration.every(i=>score(e.values?.[i.key]))?template.collaboration.reduce((n,i)=>n+e.values[i.key]*i.weight/100,0):null;
export function quarterResult(s,raw){
 if(raw.status==='published')return {...raw.result,ready:true,missing:[]};
 const r=liveReview(s,raw),missing=[],items={},profit=setting(s,r.quarter).profit;
 items.profit=score(profit?.score)?profit.score:null;if(items.profit===null)missing.push('公司季度利润得分未录入');
 const m=r.manager?.actorId===r.managerId?r.manager:null;for(const i of MANAGER_ITEMS)items[i.key]=score(m?.scores?.[i.key])?m.scores[i.key]:null;
 if(!r.managerId)missing.push('没有直属上级，请在人员管理中设置');else if(!m)missing.push('直属上级未评分');
 const ids=r.reviewerIds||[],each=ids.map(id=>collabScore(r.reviewers?.[id])),done=each.filter(v=>v!==null).length;
 items.collaboration=ids.length===2&&done===2?round((each[0]+each[1])/2):null;
 if(ids.length!==2)missing.push('未指定两位跨部门评分人');else if(done<2)missing.push('跨部门评分 '+done+'/2');
 const complete=QUARTER_ITEMS.every(i=>items[i.key]!==null),base=complete?QUARTER_ITEMS.reduce((n,i)=>n+items[i.key]*i.weight/10,0):null,adjust={...adjustTotals(r.adjust?.items),items:publicItems(r.adjust?.items)},total=applyAdjust(base,adjust);
 if(r.status==='active'&&pendingSuggestions(r).length)missing.push(pendingSuggestionText(pendingSuggestions(r).length));
 return {items,adjust,total,grade:gradeBand(total),ready:complete&&!missing.length,missing,weights:Object.fromEntries(QUARTER_ITEMS.map(i=>[i.key,i.weight]))};
}
export const totalFormula=x=>x?.total==null?'评分未齐，暂无总分':'（'+QUARTER_ITEMS.map(i=>i.name+' '+x.items[i.key]+' × '+(x.weights?.[i.key]??i.weight)+'%').join(' + ')+'）× 10'+(x.adjust?.plus?' + 加分 '+x.adjust.plus:'')+(x.adjust?.minus?' - 减分 '+x.adjust.minus:'')+' = '+x.total;
const notReady=p=>!p?.active?'账号已停用':p.assessmentPaused?'个人考核暂缓':!p.managerId||p.managerId===p.id?'没有直属上级':null;
export function quarterMutate(s,u,action,b,at){
 if(!['setManagerLevel','openQuarter','removeQuarterReview','setQuarterProfit','assignQuarterReviewers','scoreQuarterManager','scoreQuarterReviewer','saveQuarterAdjust','suggestQuarterAdjust','withdrawQuarterSuggestion','publishQuarter'].includes(action))return null;
 ensure(!s.pilotWorkspace,'独立测试中没有季度考核',403);
 const admin=()=>ensure(isAdmin(u),'需要绩效管理员权限',403);
 const quarter=()=>{ensure(quarterList(new Date(at)).includes(b.quarter),'季度无效');return b.quarter;};
 const active=id=>{const raw=(s.quarterReviews||[]).find(r=>r.id===id);ensure(raw,'季度考核单不存在',404);ensure(raw.status==='active','季度考核结果已发布或已移出，不能修改',409);const p=person(s,raw.employeeId);ensure(p?.active,'员工账号已停用',409);return [raw,liveReview(s,raw)];};
 const version=(raw,v)=>ensure(v===raw.version,'这份季度考核刚被更新，请刷新核对后再保存',409);
 if(action==='setManagerLevel'){admin();const ids=[...new Set(Array.isArray(b.personIds)?b.personIds:[])];ensure(ids.length&&ids.length<=500,'请选择员工');ensure(typeof b.value==='boolean','设置无效');const list=ids.map(id=>person(s,id));ensure(list.every(Boolean),'人员不存在',404);for(const p of list)applyManagerLevel(p,b.value,u,at);return {target:ids.join(',')};}
 if(action==='openQuarter'){
  admin();const q=quarter();s.quarterReviews||=[];let n=0;
  for(const p of s.people.filter(managerLevel)){if(notReady(p))continue;const old=s.quarterReviews.find(r=>r.quarter===q&&r.employeeId===p.id);if(old){if(old.status==='removed'){old.status='active';old.version++;n++;}continue;}
   s.quarterReviews.push({id:crypto.randomUUID(),quarter:q,employeeId:p.id,employeeName:p.name,department:p.departmentPath||p.dept||'',status:'active',version:1,reviewerIds:[],reviewers:{},manager:null,createdAt:at,createdBy:u.id});n++;}
  ensure(n,'没有需要新增的季度考核单，请先设置经理级及以上人员',409);return {target:q};
 }
 if(action==='removeQuarterReview'){admin();const [raw]=active(b.id);version(raw,b.version);raw.status='removed';raw.version++;(raw.history||=[]).push({type:'removed',reason:text(b.reason,500,'移出原因'),actorId:u.id,at});return {target:raw.id};}
 if(action==='setQuarterProfit'){
  admin();const q=quarter();ensure(score(b.score),'利润得分须为0—10分');ensure(!(s.quarterReviews||[]).some(r=>r.quarter===q&&r.status==='published'),'本季度已有发布的结果，不能再改利润得分',409);
  const old=setting(s,q);ensure((b.expected??null)===(old.profit?.at??null),'利润得分刚被更新，请刷新核对',409);
  s.quarterSettings||={};s.quarterSettings[q]={...old,profit:{score:b.score,note:text(b.note,2000,'得分依据'),actorId:u.id,actorName:u.name,at},profitHistory:[...(old.profitHistory||[]),...(old.profit?[old.profit]:[])]};return {target:q};
 }
 if(action==='assignQuarterReviewers'){
  const ids=[...new Set(Array.isArray(b.reviewerIds)?b.reviewerIds:[])];ensure(ids.length===2,'请指定两位不同的跨部门评分人');const [raw,r]=active(b.id);ensure(isAdmin(u)||r.hrbpId===u.id,'仅负责HRBP或管理员可以指定评分人',403);version(raw,b.version);
  for(const id of ids){const p=person(s,id);ensure(p?.active,'评分人不存在或已停用');ensure(p.id!==r.employeeId,'评分人不能是被考核人本人');ensure(p.dept&&p.dept!==r.dept,p.name+'：请选择被考核人所在部门之外的评分人');}
  for(const id of raw.reviewerIds)if(!ids.includes(id)&&raw.reviewers[id]){(raw.history||=[]).push({type:'reviewer',reviewerId:id,evaluation:raw.reviewers[id],actorId:u.id,at});delete raw.reviewers[id];}
  raw.reviewerIds=ids;raw.version++;return {target:raw.id};
 }
 if(action==='scoreQuarterManager'){
  const [raw,r]=active(b.id);ensure(r.managerId===u.id&&r.employeeId!==u.id,'仅直属上级可以评分',403);ensure((b.expected??null)===(raw.manager?.at??null),'评分刚被更新，请刷新核对',409);
  const scores={},notes={};for(const i of MANAGER_ITEMS){ensure(score(b.scores?.[i.key]),i.name+'须为0—10分');scores[i.key]=b.scores[i.key];notes[i.key]=text(b.notes?.[i.key],3000,i.name+'的评分依据');}
  if(raw.manager)(raw.history||=[]).push({type:'manager',evaluation:raw.manager,actorId:u.id,at});raw.manager={scores,notes,actorId:u.id,actorName:u.name,at};raw.version++;return {target:raw.id};
 }
 if(action==='scoreQuarterReviewer'){
  const [raw]=active(b.id);ensure(raw.reviewerIds.includes(u.id)&&raw.employeeId!==u.id,'不是本季度指定的跨部门评分人',403);ensure((b.expected??null)===(raw.reviewers[u.id]?.at??null),'评分刚被更新，请刷新核对',409);
  const values={};for(const i of template.collaboration){ensure(score(b.values?.[i.key]),i.name+'须为0—10分');values[i.key]=b.values[i.key];}
  if(raw.reviewers[u.id])(raw.history||=[]).push({type:'reviewer',reviewerId:u.id,evaluation:raw.reviewers[u.id],actorId:u.id,at});raw.reviewers[u.id]={values,comment:text(b.comment,3000,'评价依据'),at};raw.version++;return {target:raw.id};
 }
 // 直属上级建议加减分，HRBP采纳后计入。
 if(action==='suggestQuarterAdjust'){const [raw,r]=active(b.id);ensure(r.managerId===u.id&&r.employeeId!==u.id&&r.hrbpId!==u.id,'仅该员工的直属上级可以建议加减分',403);addSuggestion(raw,u,b,at);return {target:raw.id};}
 if(action==='withdrawQuarterSuggestion'){const [raw]=active(b.id);withdrawSuggestion(raw,u,b,at);return {target:raw.id};}
 // 加分项、减分项：负责该员工的HRBP填写或采纳建议，在季度总分基础上加减。
 if(action==='saveQuarterAdjust'){
  const [raw,r]=active(b.id);ensure(r.hrbpId===u.id&&r.employeeId!==u.id,'仅负责该员工的HRBP可以填写加分项、减分项',403);ensure((b.expected??null)===(raw.adjust?.at??null),'加分项、减分项刚被更新，请刷新核对后再保存',409);
  const next=reviewedAdjust(raw,u,b,at);if(raw.adjust)(raw.history||=[]).push({type:'adjust',evaluation:raw.adjust,actorId:u.id,at});raw.adjust=next;raw.version++;return {target:raw.id};
 }
 admin();const ids=[...new Set(Array.isArray(b.ids)?b.ids:[])];ensure(ids.length&&ids.length<=500,'请选择要发布的人员');
 const list=ids.map(id=>{const [raw,r]=active(id),x=quarterResult(s,raw);ensure(x.ready,r.employeeName+'：'+x.missing.join('；'),409);return [raw,r,x];});
 for(const [raw,r,x] of list){const {ready,missing,...result}=x,profit=setting(s,raw.quarter).profit;
  Object.assign(raw,{employeeName:r.employeeName,department:r.department,position:r.position,managerId:r.managerId,managerName:person(s,r.managerId)?.name||'',hrbpId:r.hrbpId,status:'published',publishedAt:at,publishedBy:u.id,version:raw.version+1,result:{...structuredClone(result),profitNote:profit.note}});}
 return {target:ids.join(',')};
}
export function applyManagerLevel(p,value,u,at){if(managerLevel(p)===value)return;if(value)p.managerLevel=true;else delete p.managerLevel;p.managerLevelChangedAt=at;p.managerLevelChangedBy=u.id;}
// 每个人只拿到自己有权看的部分：本人发布前看不到分数，任何时候都看不到跨部门评分人是谁。
export function quarterView(s,u,now=new Date()){
 if(s.pilotWorkspace)return null;
 const name=id=>person(s,id)?.name||'',quarters=quarterList(now),reviews=[],toRate=[];
 for(const raw of s.quarterReviews||[]){
  if(raw.status==='removed'||(raw.status==='active'&&!person(s,raw.employeeId)?.active))continue;const r=liveReview(s,raw),x=quarterResult(s,raw),published=raw.status==='published';
  const base={id:r.id,quarter:r.quarter,employeeId:r.employeeId,employeeName:r.employeeName,department:r.department,position:r.position||'',status:r.status,version:r.version,publishedAt:r.publishedAt||null,managerName:published?r.managerName:name(r.managerId)};
  if(!published&&raw.reviewerIds.includes(u.id)&&r.employeeId!==u.id)toRate.push({id:r.id,quarter:r.quarter,employeeName:r.employeeName,department:r.department,evaluation:raw.reviewers[u.id]||null});
  if(r.employeeId===u.id){reviews.push({...base,own:true,reviewerIds:[],...(isAdmin(u)?{assigned:raw.reviewerIds.length}:{}),...(published?{result:x,notes:r.manager?.notes,comments:raw.reviewerIds.map((id,i)=>['跨部门评分人'+(i+1),raw.reviewers[id]?.comment||''])}:{result:{items:{},total:null,grade:null,ready:isAdmin(u)&&x.ready,missing:isAdmin(u)?x.missing.filter(m=>!/条加减分建议/.test(m)):[]}})});continue;}
  const manager=r.managerId===u.id,hrbp=r.hrbpId===u.id;if(!viewer(u)&&!manager&&!hrbp)continue;
  const evaluation=published||raw.manager?.actorId===r.managerId?raw.manager:null;
  reviews.push({...base,canScore:manager&&!published,canAdjust:hrbp&&!published,canSuggest:manager&&!hrbp&&!published,adjust:raw.adjust||null,suggestions:raw.adjustSuggestions||[],canAssign:!published&&(isAdmin(u)||hrbp),result:x,manager:evaluation,notes:evaluation?.notes,reviewerIds:raw.reviewerIds,reviewerNames:raw.reviewerIds.map(name),dept:r.dept||'',comments:raw.reviewerIds.map(id=>[name(id),raw.reviewers[id]?.comment||'']),reviewerScores:raw.reviewerIds.map(id=>{const v=collabScore(raw.reviewers[id]);return v===null?null:round(v);})});
 }
 const zh=(a,b)=>a.department.localeCompare(b.department,'zh-CN')||a.employeeName.localeCompare(b.employeeName,'zh-CN');reviews.sort(zh);toRate.sort(zh);
 const flagged=s.people.filter(p=>managerLevel(p)),admin=isAdmin(u);
 const profits=Object.fromEntries(quarters.map(q=>[q,viewer(u)||reviews.some(r=>r.quarter===q&&!r.own)?setting(s,q).profit||null:null]));
 const relevant=admin||reviews.length>0||toRate.length>0||managerLevel(person(s,u.id))||flagged.some(p=>p.active&&(p.managerId===u.id||p.hrbpId===u.id))||(viewer(u)&&flagged.length>0);
 return {relevant,quarters,defaultQuarter:defaultQuarter(now),profits,reviews,toRate,admin,
  pending:toRate.filter(r=>!r.evaluation).length+reviews.filter(r=>r.canScore&&!r.manager).length+reviews.filter(r=>r.canAdjust&&r.suggestions.some(x=>x.status==='pending')).length+reviews.filter(r=>r.canAssign&&!admin&&r.reviewerIds.length!==2).length,
  candidates:reviews.some(r=>r.canAssign)?s.people.filter(p=>p.active).map(p=>({id:p.id,name:p.name,dept:p.dept||''})):[],
  ...(admin?{members:s.people.filter(p=>p.active||managerLevel(p)).map(p=>({id:p.id,name:p.name,department:p.departmentPath||p.dept||'',position:p.position||'',on:managerLevel(p),leads:s.people.filter(x=>x.active&&x.managerId===p.id).length,issue:managerLevel(p)?notReady(p):null}))}:{})};
}
