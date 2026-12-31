import {ACCOUNT_DISABLED_MESSAGE,ACCOUNT_BINDING_CONFLICT_MESSAGE,feishuPersonBinding} from '../lib/person-identity.mjs';
import http from 'node:http';
import {ensureCurrentPeriods} from '../lib/assessment-period.mjs';
import {randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {leadSources} from './review-sheets.mjs';
import {reviewSync} from './review-sync.mjs';
import {departmentReviews} from './department-reviews.mjs';
import {candidateReviews} from './candidate-reviews.mjs';
import {adapters} from './adapter.mjs';
import {resultMailService} from './result-mail.mjs';
import {workbenchSso,WorkbenchSsoError} from './workbench-sso.mjs';
import {feishuClient} from './feishu-client.mjs';
import {taskScoreTable} from './task-score-table.mjs';
import {applicationMessaging} from './application-messaging.mjs';
import {collaborationClient} from './collaboration-client.mjs';
import {collaborationContexts} from './collaboration-contexts.mjs';
import {externalOkrRegistry} from './external-okr-registry.mjs';
import {EXTERNAL_OKR_SOURCE} from './external-okr-service.mjs';
import {IP_OKR_SOURCE,readIpOkrSnapshot} from './ip-okr-source.mjs';
import {createDepartmentOkrSources} from './department-okr-sources.mjs';
import {readDepartmentOkrSnapshot} from './department-okr-reader.mjs';
import {applyExternalOkrSnapshot,confirmExternalOkr,reopenExternalOkr} from '../lib/external-okr.mjs';
import {authorizePilot} from '../lib/pilot-workspace.mjs';
import {AppError} from '../lib/errors.mjs';
import {bindMissingRules} from '../lib/cycle-rule.mjs';
import {syncProductionForms} from '../lib/assess-setup.mjs';
import {syncSelfHrbp} from '../lib/person-relations.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {api,readStore,writeStore,mutate,actorFor,monthNow} from '../lib/performance.mjs';
import {publicConfig,internalPath,safeReturnTo} from '../lib/app-path.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const demo=process.env.DEMO_MODE==='true';
const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||4310);
const {origin,basePath,base}=publicConfig(process.env.APP_BASE_URL||`http://127.0.0.1:${port}`);
if(!demo&&(!base.startsWith('https://')||!process.env.FEISHU_APP_ID||!process.env.FEISHU_APP_SECRET))throw Error('Production requires HTTPS APP_BASE_URL, FEISHU_APP_ID and FEISHU_APP_SECRET. Use DEMO_MODE=true for a loopback-only demo.');
if(demo&&!['127.0.0.1','::1','localhost'].includes(host))throw Error('Demo server must bind to loopback.');
const env=await adapters(process.env.DATA_DIR||join(root,'data'));
if(!demo)env.DEPARTMENT_REVIEWS=departmentReviews(env.sql,{connected:true});
if(!demo)env.CANDIDATE_REVIEWS=candidateReviews(env.sql);
if(!demo)env.RESULT_MAIL=resultMailService({appId:process.env.FEISHU_APP_ID,appSecret:process.env.FEISHU_APP_SECRET,base,sql:env.sql});
const sso=workbenchSso({sql:env.sql,enabled:!demo&&process.env.WORKBENCH_SSO_ENABLED==='true',secret:process.env.WORKBENCH_SSO_SECRET,expectedTenantKey:process.env.WORKBENCH_SSO_TENANT_KEY,appId:process.env.FEISHU_APP_ID,appSecret:process.env.FEISHU_APP_SECRET,base,sanitizeReturn:value=>safeReturnTo(value,origin,basePath)});
await readStore(env.DB,demo?'demo':'company',demo);
for(const row of env.sql.prepare('SELECT id,payload,revision FROM workspaces').all()){
 const state=JSON.parse(row.payload);if(row.id!==(demo?'demo':'company')&&state.pilotWorkspace?.active!==true)continue;
 const selfChanged=enableQualitySelfReview(state,monthlyFormSource),scopeChanged=enableHrbpOkr(state,monthlyFormSource),productionChanged=syncProductionForms(state),selfHrbpChanged=syncSelfHrbp(state),ruleChanged=bindMissingRules(state);if(selfChanged||scopeChanged||productionChanged||selfHrbpChanged||ruleChanged)await writeStore(env.DB,row.id,row.revision,state);
}
env.APP_MESSAGING=applicationMessaging(env.sql,{env,client:feishuClient({appId:process.env.FEISHU_APP_ID,appSecret:process.env.FEISHU_APP_SECRET}),appId:process.env.FEISHU_APP_ID||'演示应用',base,demo});
env.COLLABORATION=collaborationContexts(env.sql,{client:collaborationClient({appId:process.env.FEISHU_APP_ID,appSecret:process.env.FEISHU_APP_SECRET}),appId:process.env.FEISHU_APP_ID,appSecret:process.env.FEISHU_APP_SECRET,base,demo});
if(process.env.FEISHU_APP_ID&&process.env.FEISHU_APP_SECRET)env.TASK_TABLE=taskScoreTable({client:feishuClient({appId:process.env.FEISHU_APP_ID,appSecret:process.env.FEISHU_APP_SECRET})});
const departmentOkrSources=createDepartmentOkrSources({warehouseOwnerOpenId:process.env.WAREHOUSE_OKR_OWNER_OPEN_ID});
env.EXTERNAL_OKR=externalOkrRegistry(env.sql,{env,sources:[EXTERNAL_OKR_SOURCE,IP_OKR_SOURCE,...departmentOkrSources,...leadSources].map(source=>({...source,refreshMinutes:15})),snapshotReaders:{...Object.fromEntries(leadSources.map(s=>[s.sourceId,env.DEPARTMENT_REVIEWS?.readFormal])),[IP_OKR_SOURCE.sourceId]:readIpOkrSnapshot,...Object.fromEntries(departmentOkrSources.map(source=>[source.sourceId,readDepartmentOkrSnapshot]))},appId:process.env.FEISHU_APP_ID,appSecret:process.env.FEISHU_APP_SECRET,demo,applySnapshot:applyExternalOkrSnapshot,confirmRecord:confirmExternalOkr,unlockRecord:reopenExternalOkr});
const leadSync=demo?null:reviewSync({reviews:env.DEPARTMENT_REVIEWS,registry:env.EXTERNAL_OKR,
  client:feishuClient({appId:process.env.FEISHU_APP_ID,appSecret:process.env.FEISHU_APP_SECRET})});
const rand=()=>randomBytes(32).toString('base64url'),hash=s=>createHash('sha256').update(s).digest('hex');
const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').filter(x=>x.includes('=')).map(x=>{const i=x.indexOf('=');return[x.slice(0,i).trim(),x.slice(i+1)];}));
const cookie=(name,value,seconds)=>`${name}=${value}; Path=${basePath||'/'}; HttpOnly; SameSite=Lax; Max-Age=${seconds}${demo?'':'; Secure'}`;
const redirect=(res,url,cs)=>{res.writeHead(302,{'Location':url,'Set-Cookie':cs||[],'Cache-Control':'no-store'});res.end();};
const send=(res,status,msg)=>{res.writeHead(status,{'Content-Type':'text/plain;charset=utf-8','Cache-Control':'no-store'});res.end(msg);};
let ticking=false;
async function tick(){if(ticking||demo||process.env.AUTO_OPEN_CYCLES!=='true')return;ticking=true;try{const {state,revision}=await readStore(env.DB,'company',false),admin=state.people.find(p=>p.active&&p.roles.includes('admin'));if(ensureCurrentPeriods(state,admin,b=>mutate(state,admin,'openCycle',b))){bindMissingRules(state);await writeStore(env.DB,'company',revision,state);}}catch(e){console.error('Cycle scheduler:',e.message);}finally{ticking=false;}}
const rate=new Map();
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://*.feishu.cn https://*.larksuite.com");
 try{
 const publicUrl=new URL(req.url,origin),path=internalPath(publicUrl.pathname,basePath),cs=cookies(req);
 if(path===null){send(res,404,'页面不存在');return;}
 if(publicUrl.pathname===basePath&&basePath){redirect(res,basePath+'/'+publicUrl.search);return;}
 const url=new URL(path+publicUrl.search,origin);
 if(url.pathname==='/health'){send(res,200,'ok');return;}
 if(['/auth/login','/auth/workbench'].includes(url.pathname)&&!demo){
 const peer=req.socket.remoteAddress||'';const key=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer)?String(req.headers['x-real-ip']||peer):peer;
 for(const [k,v]of rate)if(Date.now()-v.at>60000)rate.delete(k);
 const old=rate.get(key)||{at:Date.now(),n:0};old.n++;rate.set(key,old);if(old.n>60){send(res,429,'登录请求过多，请稍后重试');return;}
 if(url.pathname==='/auth/workbench'){
  if(!sso.enabled){send(res,404,'统一登录尚未启用');return;}
  const flow=sso.begin(url.searchParams.get('return_to'));if(cs.perf_session)env.sql.prepare('DELETE FROM sessions WHERE id=?').run(hash(cs.perf_session));
  redirect(res,flow.authorizeUrl,[cookie('perf_session','',0),cookie('perf_workbench_state',flow.state,flow.maxAge)]);return;
 }
 const state=rand();env.sql.prepare('DELETE FROM oauth_states WHERE expires<?').run(Date.now());env.sql.prepare('INSERT INTO oauth_states(id,expires,return_to) VALUES(?,?,?)').run(hash(state),Date.now()+600000,safeReturnTo(url.searchParams.get('return_to'),origin,basePath));
 const auth=new URL('https://accounts.feishu.cn/open-apis/authen/v1/authorize');auth.search=new URLSearchParams({client_id:process.env.FEISHU_APP_ID,response_type:'code',redirect_uri:base+'/auth/callback',scope:process.env.FEISHU_SCOPE||'contact:user.base:readonly',state}).toString();redirect(res,auth.href,cookie('oauth_state',state,600));return;}
 if(url.pathname==='/auth/workbench/callback'&&!demo){
  res.setHeader('Set-Cookie',cookie('perf_workbench_state','',0));
  if(!sso.enabled){send(res,404,'统一登录尚未启用');return;}
  try{
   const verified=await sso.complete({state:url.searchParams.get('state'),cookieState:cs.perf_workbench_state,code:url.searchParams.get('code')});
   const {state:s}=await readStore(env.DB,'company',false),binding=feishuPersonBinding(s,verified.openId);
   if(binding.status!=='active'){send(res,403,binding.status==='disabled'?ACCOUNT_DISABLED_MESSAGE:binding.status==='conflict'?ACCOUNT_BINDING_CONFLICT_MESSAGE:'飞书身份已确认，但绩效账号尚未开通，请联系系统管理员。');return;}
   const session=rand();env.sql.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());env.sql.prepare('INSERT INTO sessions(id,user_id,expires) VALUES(?,?,?)').run(hash(session),binding.person.id,Date.now()+8*3600000);
   redirect(res,verified.returnTo,[cookie('perf_session',session,8*3600),cookie('perf_workbench_state','',0)]);
  }catch(error){send(res,error instanceof WorkbenchSsoError?error.status:502,'统一登录未完成，请从工作台重新进入；也可访问 '+basePath+'/auth/login?provider=feishu 使用原飞书登录。');}
  return;
 }
 if(url.pathname==='/auth/callback'&&!demo){
 const collaborationState=url.searchParams.get('state');
 if(env.COLLABORATION.isCallback(collaborationState)){
  const activeSession=cs.perf_session&&env.sql.prepare('SELECT user_id FROM sessions WHERE id=? AND expires>?').get(hash(cs.perf_session),Date.now());
  if(!activeSession){send(res,401,'登录已过期，请先重新登录，再从本人绩效表发起协作授权');return;}
  try{const {state:company}=await readStore(env.DB,'company',false),context=env.COLLABORATION.callbackContext(collaborationState);if(!context)throw new AppError('协作授权请求已失效，请重新发起',400);let s=company,svc=env.COLLABORATION;if(context?.workspaceId!=='company'){const row=env.sql.prepare('SELECT payload FROM workspaces WHERE id=?').get(context?.workspaceId);if(!row)throw new AppError('试跑已结束，请返回绩效系统',409);s=JSON.parse(row.payload);authorizePilot(company,s,activeSession.user_id,context.workspaceId);svc=env.COLLABORATION.forWorkspace(company,s,context.workspaceId);}const u=actorFor(s,activeSession.user_id),target=await svc.complete(s,u,{state:collaborationState,code:url.searchParams.get('code'),cookieState:cs.collaboration_oauth});redirect(res,target,cookie('collaboration_oauth','',0));}
  catch(error){res.setHeader('Set-Cookie',cookie('collaboration_oauth','',0));send(res,error instanceof AppError?error.status:502,error instanceof AppError?error.message:'协作授权未完成，请返回绩效表重试');}return;
 }
 if(env.RESULT_MAIL?.isCallback(url.searchParams.get('state'))){
  const activeSession=cs.perf_session&&env.sql.prepare('SELECT user_id FROM sessions WHERE id=? AND expires>?').get(hash(cs.perf_session),Date.now());
  if(!activeSession){send(res,401,'登录已过期，请重新登录绩效系统后再授权飞书邮箱');return;}
  try{const {state:company}=await readStore(env.DB,'company',false);const person=company.people.find(p=>p.id===activeSession.user_id);
   const back=await env.RESULT_MAIL.complete(url.searchParams.get('state'),url.searchParams.get('code'),activeSession.user_id,person);redirect(res,back);}
  catch(error){send(res,error instanceof AppError?error.status:502,(error instanceof AppError?error.message:'飞书邮箱授权未完成')+'。请返回绩效系统重试。');}
  return;
 }
 const state=url.searchParams.get('state'),code=url.searchParams.get('code');if(!state||state!==cs.oauth_state||!code){send(res,400,'登录校验失败，请重新登录');return;}
 const stored=env.sql.prepare('DELETE FROM oauth_states WHERE id=? AND expires>? RETURNING id,return_to').get(hash(state),Date.now());if(!stored){send(res,400,'登录请求已失效');return;}
 const tokenResponse=await fetch('https://open.feishu.cn/open-apis/authen/v2/oauth/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'authorization_code',client_id:process.env.FEISHU_APP_ID,client_secret:process.env.FEISHU_APP_SECRET,code,redirect_uri:base+'/auth/callback'}),signal:AbortSignal.timeout(15000)});const token=await tokenResponse.json();if(!tokenResponse.ok||!token.access_token){send(res,502,'飞书授权失败，请检查应用配置及授权范围');return;}
 const profileResponse=await fetch('https://open.feishu.cn/open-apis/authen/v1/user_info',{headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(15000)});const profile=await profileResponse.json();if(!profileResponse.ok||profile.code!==0||!profile.data?.open_id){send(res,502,'无法获取飞书身份');return;}
 const {state:s}=await readStore(env.DB,'company',false);const binding=feishuPersonBinding(s,profile.data.open_id);if(['disabled','conflict'].includes(binding.status)){res.setHeader('Set-Cookie',cookie('oauth_state','',0));send(res,403,binding.status==='disabled'?ACCOUNT_DISABLED_MESSAGE:ACCOUNT_BINDING_CONFLICT_MESSAGE);return;}const u=binding.person;if(!u){
 const existing=env.sql.prepare('SELECT id FROM login_requests WHERE open_id=?').get(profile.data.open_id);const id=existing?.id||rand().slice(0,16);
 env.sql.prepare('INSERT INTO login_requests(id,open_id,name,created_at) VALUES(?,?,?,?) ON CONFLICT(open_id) DO UPDATE SET name=excluded.name').run(id,profile.data.open_id,profile.data.name||'飞书用户',new Date().toISOString());
 res.setHeader('Set-Cookie',cookie('oauth_state','',0));send(res,403,`飞书身份认证成功。\n账号尚未开通，请将此开通编号告诉系统管理员：${id}\n管理员绑定人员及角色后，可重新登录。`);return;}
 const session=rand();env.sql.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());env.sql.prepare('INSERT INTO sessions(id,user_id,expires) VALUES(?,?,?)').run(hash(session),u.id,Date.now()+8*3600000);redirect(res,safeReturnTo(stored.return_to,origin,basePath),[cookie('perf_session',session,8*3600),cookie('oauth_state','',0)]);return;}
 if(url.pathname==='/auth/logout'){if(cs.perf_session)env.sql.prepare('DELETE FROM sessions WHERE id=?').run(hash(cs.perf_session));redirect(res,basePath+'/',cookie('perf_session','',0));return;}
 const session=!demo&&cs.perf_session?env.sql.prepare('SELECT user_id FROM sessions WHERE id=? AND expires>?').get(hash(cs.perf_session),Date.now()):null;
 if(url.pathname==='/auth/mail'){
  if(demo||!env.RESULT_MAIL){send(res,409,'演示环境不发送真实邮件');return;}
  const back=safeReturnTo(url.searchParams.get('return_to'),origin,basePath);
  if(!session){redirect(res,basePath+'/auth/login?return_to='+encodeURIComponent(back));return;}
  redirect(res,env.RESULT_MAIL.begin(session.user_id,back,{longTerm:url.searchParams.get('mode')!=='short'}));return;
 }
 if(url.pathname.startsWith('/api/')){
 const parts=[];let length=0;for await(const part of req){length+=part.length;if(length>11*1024*1024){send(res,413,'请求超过大小限制');return;}parts.push(part);}
 const requestHeaders=new Headers();for(const [k,v]of Object.entries(req.headers))if(v!=null&&!['host','oai-authenticated-user-id','oai-authenticated-user-email'].includes(k))requestHeaders.set(k,Array.isArray(v)?v.join(','):v);
 const request=new Request(url,{method:req.method,headers:requestHeaders,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(parts)})});
 const identity=demo?{key:'demo',userId:requestHeaders.get('x-demo-user')||'lin',demo:true}:session?{key:'company',userId:session.user_id,demo:false}:null;
 const result=await api(request,env,identity);if(result.status>=400){const failure=await result.clone().json().catch(()=>({}));console.warn('API rejected',JSON.stringify({at:new Date().toISOString(),action:url.pathname,status:result.status,actorId:identity?.userId||null,code:failure.code||'REQUEST_REJECTED',error:failure.error||'Request rejected'}));}res.writeHead(result.status,Object.fromEntries(result.headers));if(result.body)Readable.fromWeb(result.body).pipe(res);else res.end();return;
 }
 if(!['/','/app.js','/app.css','/favicon.svg'].includes(url.pathname)){send(res,404,'页面不存在');return;}
 const file=url.pathname==='/'?'index.html':url.pathname.slice(1);let bytes;try{bytes=await readFile(join(root,'selfhost/public',file));if(file==='index.html')bytes=Buffer.from(bytes.toString('utf8').replaceAll('__APP_BASE_PATH__',basePath));}catch{send(res,404,'请先构建前端：node local/build.mjs');return;}res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html;charset=utf-8'});res.end(bytes);
 }catch(e){console.error('Request failed:',e.message);if(!res.headersSent)send(res,500,'服务处理失败，请联系 IT');else res.end();}
});
server.requestTimeout=30000;server.headersTimeout=15000;
server.listen(port,host,()=>{console.log(`绩效工作台 Local: http://${host}:${port} (${demo?'虚构数据演示':'生产飞书登录'})`);});
let reminding=false;
async function remind(){if(demo||reminding)return;reminding=true;try{const {state}=await readStore(env.DB,'company',false);await env.APP_MESSAGING.flush('company');for(const row of env.sql.prepare("SELECT id,payload FROM workspaces WHERE id LIKE 'pilot-%'").all()){const pilot=JSON.parse(row.payload);if(pilot.pilotWorkspace?.active===true)await env.APP_MESSAGING.flush(row.id);}}catch(e){console.error('Reminder scheduler:',e.message);}finally{reminding=false;}}
let collaborationTicking=false;
async function syncCollaboration(){if(demo||collaborationTicking)return;collaborationTicking=true;try{const {state}=await readStore(env.DB,'company',false);await env.COLLABORATION.tick(state,env.APP_MESSAGING.status(state.calendar).config.formalLaunchDate);await env.COLLABORATION.tickPilots();}catch{console.error('Collaboration scheduler: sync deferred');}finally{collaborationTicking=false;}}
let externalOkrTicking=false;
async function syncExternalOkr(){if(externalOkrTicking)return;externalOkrTicking=true;try{const result=await env.EXTERNAL_OKR.tick();if(result.sources?.some(source=>source.failed))console.error('External OKR scheduler: source sync deferred');}catch{console.error('External OKR scheduler: sync deferred');}finally{externalOkrTicking=false;}}
let taskTableTicking=false;
// 考评表维护中保存的多维表格联动。
async function syncTaskTables(){if(demo||taskTableTicking||!env.TASK_TABLE)return;taskTableTicking=true;try{const r=await env.TASK_TABLE.tick({load:()=>readStore(env.DB,'company',false),save:(revision,state)=>writeStore(env.DB,'company',revision,state),mutate});if(r.updated)env.APP_MESSAGING?.kick('company');}catch{console.error('Task table scheduler: sync deferred');}finally{taskTableTicking=false;}}
const timer=setInterval(()=>{tick();remind();syncCollaboration();syncExternalOkr();syncTaskTables();void leadSync?.tick();},60000);timer.unref();await tick();await remind();await syncExternalOkr();
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{clearInterval(timer);server.close(()=>{env.sql.close();process.exit(0);});});
