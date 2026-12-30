import {externalOkrScopes,matchExternalOkrScope} from '../lib/external-okr.mjs';
import {boardFor,readBoard,boardTotal} from './okr-dashboard.mjs';
import {readMemberTotals,productTotals} from './dashboard-members.mjs';
import {randomUUID} from 'node:crypto';
import {AppError,ensure} from '../lib/errors.mjs';
import {readStore,writeStore,actorFor} from '../lib/performance.mjs';
import {EXTERNAL_OKR_SOURCE_ID,parseExternalOkrSnapshot,resolveExternalOkrFields} from '../lib/external-okr-parser.mjs';

export const EXTERNAL_OKR_SOURCE=Object.freeze({
 sourceId:EXTERNAL_OKR_SOURCE_ID,sourceName:'客服组 OKR 多维表格',
 appToken:'LdXbbbMZfafzQLsFoArcRBvfnjd',tableId:'tblZaW9PUET9cELA',
 sourceUrl:'https://zcn9e8twl6ic.feishu.cn/base/LdXbbbMZfafzQLsFoArcRBvfnjd?table=tblZaW9PUET9cELA',
 departmentId:'od-aadb9ff7075e1f540bd9789752ec0d9b',departmentPath:'品牌事业部 > 客服组',
 hour:9,timezone:'Asia/Shanghai'
});
const dateInBeijing=date=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
const hourInBeijing=date=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hourCycle:'h23'}).format(date));
const safeFailure=error=>error instanceof AppError?error.message:'飞书 OKR 同步未完成，请稍后重试';
const conflict=error=>error?.code==='WORKSPACE_WRITE_CONFLICT';

/** Production-only readonly Base connector. All writes use the shared workspace revision CAS. */
export function externalOkrService(sql,{env,appId,appSecret,demo=false,clock=()=>new Date(),fetch:transport=globalThis.fetch,applySnapshot,confirmRecord,unlockRecord,sourceConfig={},snapshotReader}={}){
 ensure(env?.DB,'OKR 同步缺少工作区存储',500);
 sql.exec(`CREATE TABLE IF NOT EXISTS external_okr_settings(id TEXT PRIMARY KEY,payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS external_okr_sync_state(id TEXT PRIMARY KEY,payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS external_okr_sync_locks(id TEXT PRIMARY KEY,nonce TEXT NOT NULL,expires INTEGER NOT NULL);`);
 const source={...(sourceConfig.sourceId&&sourceConfig.sourceId!==EXTERNAL_OKR_SOURCE.sourceId?{hour:9,timezone:'Asia/Shanghai'}:EXTERNAL_OKR_SOURCE),...sourceConfig};
 externalOkrScopes(source);
 ensure(snapshotReader===undefined||typeof snapshotReader==='function','OKR 来源读取器无效',500);
 // Credentials are constructor-only and never persisted or exposed by status().
 for(const key of ['appId','appSecret','token','accessToken','secret'])delete source[key];
 let tokenCache=null,tokenPending=null;
 const config=()=>({...source,enabled:false,...JSON.parse(sql.prepare('SELECT payload FROM external_okr_settings WHERE id=?').get(source.sourceId)?.payload||'{}')});
 const syncState=()=>JSON.parse(sql.prepare('SELECT payload FROM external_okr_sync_state WHERE id=?').get(source.sourceId)?.payload||'{}');
 function putState(patch){const state={...syncState(),...patch};sql.prepare('INSERT INTO external_okr_sync_state(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(source.sourceId,JSON.stringify(state));return state;}
 function status(){return {sourceId:source.sourceId,enabled:config().enabled,demo,config:config(),...syncState()};}
 async function company(){const result=await readStore(env.DB,'company',false);ensure(!result.state.pilotWorkspace,'外部 OKR 仅接入正式公司工作区',403);return result;}
 function admin(s,id){const actor=actorFor(s,id);ensure(actor.roles?.includes('admin'),'仅系统管理员可操作外部 OKR 同步与确认',403);return actor;}
 function scopedAssessment(s,id){
  const assessment=s.assessments.find(a=>a.id===id);ensure(assessment,'考核单不存在',404);
  const cfg=config(),employee=s.people.find(p=>p.id===assessment.employeeId);
  ensure(matchExternalOkrScope(assessment,employee,cfg,s),'员工或本月考核不在此 OKR 来源配置的部门范围，不能操作此来源分数',403);
  ensure(assessment.externalOkr?.sourceId===cfg.sourceId,'该考核单未绑定当前 OKR 来源',409);
  return assessment;
 }
 async function enable(actorId){
  ensure(!demo,'演示环境不连接真实飞书',409);
  const {state:s}=await company();admin(s,actorId);
  const value={enabled:true,enabledBy:actorId,enabledAt:clock().toISOString()};
  sql.prepare('INSERT INTO external_okr_settings(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(source.sourceId,JSON.stringify(value));
  return status();
 }
 async function json(url,options={}){
  let response,data;
  try{response=await transport(url,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});data=await response.json();}catch{const error=new AppError('飞书 OKR 接口连接失败，请稍后重试',502);error.code='EXTERNAL_OKR_NETWORK';throw error;}
  if(!response.ok||(data.code!==undefined&&data.code!==0)){
   const code=Number.isInteger(data.code)?String(data.code):String(response.status),error=new AppError('飞书 OKR 接口未就绪，错误码：'+code,502);error.code='EXTERNAL_OKR_API_'+code;throw error;
  }
  return data;
 }
 async function token(){
  if(tokenCache&&tokenCache.expires>clock().getTime())return tokenCache.value;
  if(tokenPending)return tokenPending;
  tokenPending=(async()=>{
   ensure(appId&&appSecret,'服务器尚未配置飞书应用凭证',409);
   const result=await json('https://accounts.feishu.cn/oauth/v3/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'client_credentials',client_id:appId,client_secret:appSecret})});
   ensure(typeof result.access_token==='string'&&result.access_token,'飞书未返回应用访问凭证',502);
   tokenCache={value:result.access_token,expires:clock().getTime()+Math.max(10,Number(result.expires_in||7200)-120)*1000};return tokenCache.value;
  })();try{return await tokenPending;}finally{tokenPending=null;}
 }
 async function request(path,body){
  const credential=await token();
  return json('https://open.feishu.cn/open-apis'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+credential,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 }
 async function pages(path,query,body,renewLock=()=>{}){
  const records=[],seen=new Set();let pageToken='';
  for(let page=0;page<500;page++){
   const q=new URLSearchParams({...query,...(pageToken?{page_token:pageToken}:{})});
   renewLock();const result=await request(path+'?'+q,body),data=result.data;
   ensure(data&&Array.isArray(data.items),'飞书 OKR 分页响应不完整',502);
   records.push(...data.items);ensure(records.length<=100000,'飞书 OKR 数据过多，请缩小视图范围',409);
   if(data.has_more===false)return records;
   ensure(data.has_more===true&&typeof data.page_token==='string'&&data.page_token&&!seen.has(data.page_token),'飞书 OKR 分页异常，本次不写入',502);
   pageToken=data.page_token;seen.add(pageToken);
  }
  throw new AppError('飞书 OKR 分页过多，本次不写入',409);
 }
 async function snapshot(renewLock,board){
  if(snapshotReader){
   const result=await snapshotReader({source:{...source},board,request,renewLock,clock,previousBindings:syncState().discoveredBindings||[]});
   ensure(result?.sourceId===source.sourceId&&Array.isArray(result.entries)&&typeof result.fetchedAt==='string','OKR 来源读取器返回数据不完整',502);
   ensure(result.discoveredBindings===undefined||Array.isArray(result.discoveredBindings),'OKR 来源月份绑定返回数据不完整',502);
   return result;
  }
  ensure(source.sourceId===EXTERNAL_OKR_SOURCE.sourceId||source.schemaProfile==='customer-service-tasks','此 OKR 来源尚未配置独立读取规则',409);
  const base=`/bitable/v1/apps/${encodeURIComponent(source.appToken)}/tables/${encodeURIComponent(source.tableId)}`;
  const fields=await pages(base+'/fields',{page_size:'100'},undefined,renewLock),names=resolveExternalOkrFields(fields);
  const records=await pages(base+'/records/search',{user_id_type:'open_id',page_size:'500'},{...(source.viewId?{view_id:source.viewId}:{}),field_names:Object.values(names),automatic_fields:false},renewLock);
  return parseExternalOkrSnapshot({fields,records,sourceId:source.sourceId,fetchedAt:clock().toISOString()});
 }
 async function cas(operation){
  for(let attempt=0;attempt<3;attempt++){
   const {state:s,revision}=await company();const before=JSON.stringify(s),result=await operation(s);
   if(before===JSON.stringify(s))return {result,changed:false};
   try{await writeStore(env.DB,'company',revision,s);return {result,changed:true};}catch(error){if(!conflict(error)||attempt===2)throw error;}
  }
 }
 async function sync({force=false,actorId,assessmentId,reviewOwner,fromMonth}={}){
  ensure(!demo,'演示环境不读取真实飞书 OKR',409);
  const cfg=config();ensure(cfg.enabled,'此 OKR 来源自动同步尚未启用',409);
  if(actorId||assessmentId){const {state:s}=await company();admin(s,actorId);if(assessmentId)scopedAssessment(s,assessmentId);}
  ensure(typeof applySnapshot==='function','OKR 同步未配置业务处理器',500);
  const at=clock(),today=dateInBeijing(at),prior=syncState();
  if(!force&&!source.refreshMinutes&&prior.lastSuccessDate===today)return {...status(),skipped:true,reason:'already_synced_today'};
  const nonce=randomUUID(),claim=sql.prepare('INSERT INTO external_okr_sync_locks(id,nonce,expires) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET nonce=excluded.nonce,expires=excluded.expires WHERE external_okr_sync_locks.expires<?').run(source.sourceId,nonce,at.getTime()+15*60000,at.getTime());
  ensure(claim.changes,'外部 OKR 正在同步，请稍后重试',409);
  const renewLock=()=>{const now=clock().getTime(),result=sql.prepare('UPDATE external_okr_sync_locks SET expires=? WHERE id=? AND nonce=? AND expires>?').run(now+15*60000,source.sourceId,nonce,now);ensure(result.changes,'外部 OKR 同步锁已失效，本次不写入，请重试',409);};
  if(!reviewOwner)putState({lastAttemptAt:at.toISOString(),lastError:null});
  try{
   const initial=(await company()).state,board=boardFor(initial,source.sourceId);
   const membersOf=s=>(s.externalOkrLinks||[]).filter(l=>l.sourceId===source.sourceId&&l.dashboard&&l.monthlyDashboard);
   const members=membersOf(initial),leadOnly=!!reviewOwner&&!!source.leadKey;
   // Keep lead score drafts and write-back separate from employees' read-only monthly totals.
   const raw=!members.length||source.leadKey?await snapshot(renewLock,board):
    {sourceId:source.sourceId,fetchedAt:clock().toISOString(),entries:[],recordCount:0,excludedRecordCount:0};
   const chart=board&&await readBoard(source,board,request,renewLock);
   if(chart&&members.length&&!leadOnly){
    const monthly=source.sourceId==='product-team-okr'
     ?await productTotals(source,members,initial,chart,request,renewLock)
     :await readMemberTotals(source,members,request,renewLock);
    const ids=new Set(members.map(x=>x.openId));
    raw.entries=raw.entries.filter(e=>!ids.has(e.openId)).concat(monthly);
    raw.recordCount+=(monthly.reduce((n,e)=>n+(e.recordCount||0),0));
   }
   let data=raw;
   const applied=await cas(s=>{
    renewLock();if(actorId)admin(s,actorId);if(assessmentId)scopedAssessment(s,assessmentId);
    ensure(JSON.stringify(boardFor(s,source.sourceId))===JSON.stringify(board)&&JSON.stringify(membersOf(s))===JSON.stringify(members),'看板关联发生变化，请刷新重试',409);
    if(chart){
     const links=new Map(s.externalOkrLinks.filter(l=>l.sourceId===source.sourceId&&l.dashboard).map(l=>[l.openId,l.employeeId]));
     const missingReason=source.sourceId==='product-team-okr'&&!chart.period&&!raw.entries.length?'已关联产品看板，等待可核实的月份和个人总分':null;
     data={...raw,dashboardUrl:chart.url,missingReason,entries:raw.entries.filter(e=>links.has(e.openId)).map(e=>{
      const p=s.people.find(q=>q.id===links.get(e.openId));
      ensure(p&&p.feishuOpenId===e.openId,'飞书人员身份变化，请核对关联',409);
      const total=boardTotal(chart,s,p,e.month,e,raw.entries);
      return {...e,...total,recordIds:[]};
     })};
    }
    return applySnapshot(s,data,reviewOwner?{...cfg,reviewOwner,fromMonth}:cfg,data.fetchedAt);
   });
   const summary={entries:data.entries.length,ready:data.entries.filter(e=>e.score!==null).length,incomplete:data.entries.filter(e=>e.score===null).length,records:data.recordCount,excludedRecords:data.excludedRecordCount,changed:applied.changed};
   if(Array.isArray(data.tables))summary.tables=data.tables;
   if(Array.isArray(data.discoveryWarnings))summary.discoveryWarnings=data.discoveryWarnings;
   const result=applied.result;
   if(result&&typeof result==='object')for(const key of ['updated','bound','unchanged','confirmed','skipped','blocked','unmatched','removed','sourceMissing'])if(typeof result[key]==='number')summary[key]=result[key];
   if(!reviewOwner)putState({lastSuccessAt:clock().toISOString(),lastSuccessDate:dateInBeijing(clock()),lastError:null,lastErrorCode:null,lastSummary:summary,...(Array.isArray(data.discoveredBindings)?{discoveredBindings:data.discoveredBindings}:{})});
   return {...status(),summary};
  }catch(error){if(!reviewOwner)putState({lastError:safeFailure(error),lastErrorCode:String(error?.code||'EXTERNAL_OKR_SYNC_FAILED')});throw error;}
  finally{sql.prepare('DELETE FROM external_okr_sync_locks WHERE id=? AND nonce=?').run(source.sourceId,nonce);}
 }
 async function tick(){
  if(demo||!config().enabled)return {skipped:true,reason:demo?'demo':'disabled'};
  const at=clock(),state=syncState();
  if(source.refreshMinutes){
   if(at.getTime()-Date.parse(state.lastSuccessAt)<source.refreshMinutes*60000)return {skipped:true,reason:'not_due'};
  }else if(hourInBeijing(at)<Number(source.hour)||state.lastSuccessDate===dateInBeijing(at))return {skipped:true,reason:'not_due'};
  if(state.lastAttemptAt&&state.lastError&&at.getTime()-Date.parse(state.lastAttemptAt)<15*60000)return {skipped:true,reason:'retry_wait'};
  try{return await sync();}catch(error){return {...status(),failed:true,error:safeFailure(error)};}
 }
 async function confirm(actorId,id,fingerprint){
  ensure(typeof fingerprint==='string'&&/^[a-f0-9]{64}$/.test(fingerprint),'确认版本无效，请刷新后重试',409);
  const initial=await company();admin(initial.state,actorId);scopedAssessment(initial.state,id);ensure(typeof confirmRecord==='function','OKR 确认未配置业务处理器',500);
  // Fetch first, then compare the user-visible digest against the latest company revision.
  await sync({force:true,actorId,assessmentId:id});
  const saved=await cas(s=>{const actor=admin(s,actorId),assessment=scopedAssessment(s,id);return confirmRecord(s,actor,assessment,{fingerprint},clock().toISOString());});
  return {changed:saved.changed,result:saved.result,status:status()};
 }
 async function unlock(actorId,id,reason){
  ensure(!demo,'演示环境不操作正式 OKR 确认',409);ensure(config().enabled,'此 OKR 来源自动同步尚未启用',409);
  ensure(typeof reason==='string'&&reason.trim()&&reason.length<=2000,'请填写重新同步的原因（最多2000字）');
  ensure(typeof unlockRecord==='function','OKR 重新同步未配置业务处理器',500);
  const saved=await cas(s=>{const actor=admin(s,actorId),assessment=scopedAssessment(s,id);return unlockRecord(s,actor,assessment,{reason:reason.trim()},clock().toISOString());});
  return {changed:saved.changed,result:saved.result,status:status()};
 }
 return {enable,status,sync,tick,confirm,unlock};
}
