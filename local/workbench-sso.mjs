import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';

const AUTHORIZE_URL='https://129.204.171.195/workbench/auth/sso/authorize';
const EXCHANGE_URL='http://127.0.0.1:4320/workbench/auth/sso/exchange';
const ISSUER_APP_ID='cli_aa71725546399c04';
const CLIENT_ID='performance';
const TTL=300000;
const hash=value=>createHash('sha256').update(value).digest('hex');
const validState=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
const same=(a,b)=>validState(a)&&validState(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));

export class WorkbenchSsoError extends Error{
 constructor(code,status=400){super(code);this.name='WorkbenchSsoError';this.code=code;this.status=status;}
}
const requireValue=(value,code,status)=>{if(!value)throw new WorkbenchSsoError(code,status);};

// The issuer proves a Feishu identity; local employee records remain the authority
// for performance permissions. No employee is created or granted a role here.
export function workbenchSso({sql,enabled=false,secret,expectedTenantKey,appId,appSecret,base,sanitizeReturn,transport=fetch,clock=()=>Date.now()}={}){
 if(!enabled)return {enabled:false};
 requireValue(typeof secret==='string'&&secret.length>=32&&expectedTenantKey&&appId&&appSecret&&typeof sanitizeReturn==='function','SSO_CONFIGURATION',503);
 const callback=new URL(base+'/auth/workbench/callback');
 requireValue(callback.href==='https://129.204.171.195/performance/auth/workbench/callback','SSO_CONFIGURATION',503);
 sql.exec('CREATE TABLE IF NOT EXISTS workbench_sso_states(id TEXT PRIMARY KEY,expires INTEGER NOT NULL,return_to TEXT NOT NULL)');
 let cachedToken=null;
 async function json(url,options={}){
  let response,data;
  try{response=await transport(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});data=await response.json();}
  catch{throw new WorkbenchSsoError('SSO_UPSTREAM',502);}
  requireValue(response.ok,'SSO_UPSTREAM',502);return data;
 }
 async function token(){
  if(cachedToken&&cachedToken.expires>clock())return cachedToken.value;
  const data=await json('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({app_id:appId,app_secret:appSecret})});
  requireValue(data.code===0&&typeof data.tenant_access_token==='string'&&data.tenant_access_token,'SSO_DIRECTORY',502);
  cachedToken={value:data.tenant_access_token,expires:clock()+Math.max(0,Number(data.expire||7200)-120)*1000};
  return cachedToken.value;
 }
 function begin(returnTo){
  const state=randomBytes(32).toString('base64url'),now=clock();
  sql.prepare('DELETE FROM workbench_sso_states WHERE expires<=?').run(now);
  sql.prepare('INSERT INTO workbench_sso_states(id,expires,return_to) VALUES(?,?,?)').run(hash(state),now+TTL,sanitizeReturn(returnTo));
  const authorize=new URL(AUTHORIZE_URL);authorize.search=new URLSearchParams({client_id:CLIENT_ID,redirect_uri:callback.href,state}).toString();
  return {state,authorizeUrl:authorize.href,maxAge:TTL/1000};
 }
 async function complete({state,cookieState,code}){
  requireValue(same(state,cookieState),'SSO_STATE');
  const pending=sql.prepare('DELETE FROM workbench_sso_states WHERE id=? AND expires>? RETURNING return_to').get(hash(state),clock());
  requireValue(pending,'SSO_EXPIRED');
  requireValue(typeof code==='string'&&code.length>0&&code.length<=1024,'SSO_CODE');
  const grant=await json(EXCHANGE_URL,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify({client_id:CLIENT_ID,code,redirect_uri:callback.href,state})});
  const identity=grant.identity;
  requireValue(identity&&identity.appId===ISSUER_APP_ID&&identity.tenantKey===expectedTenantKey&&/^ou_[A-Za-z0-9_-]+$/.test(identity.openId||'')&&/^on_[A-Za-z0-9_-]+$/.test(identity.unionId||''),'SSO_IDENTITY',403);
  const directory=await json('https://open.feishu.cn/open-apis/contact/v3/users/'+encodeURIComponent(identity.unionId)+'?user_id_type=union_id',{headers:{Authorization:'Bearer '+await token()}});
  const user=directory.data?.user;
  requireValue(directory.code===0&&user&&user.union_id===identity.unionId&&/^ou_[A-Za-z0-9_-]+$/.test(user.open_id||''),'SSO_DIRECTORY',403);
  requireValue(user.status&&user.status.is_activated!==false&&!['is_resigned','is_frozen','is_exited','is_unjoin'].some(key=>user.status[key]===true),'SSO_INACTIVE',403);
  if(identity.userId&&user.user_id)requireValue(identity.userId===user.user_id,'SSO_IDENTITY',403);
  return {openId:user.open_id,returnTo:sanitizeReturn(pending.return_to)};
 }
 return {enabled:true,begin,complete};
}
