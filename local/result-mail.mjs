// Sends result emails from the publisher's own Feishu mailbox (Feishu mail v1, user_access_token).
// Long-term authorization (offline_access): the refresh token is stored encrypted (AES-256-GCM, key derived from the app secret,
// bound to the user and Feishu account) so a service restart does not lose it; each use refreshes it and stores the new one.
// Short-term authorization (fallback when the app has no offline_access): the access token stays in memory for ~2 hours.
// Access tokens are never written to disk.
import {randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {AppError,ensure} from '../lib/errors.mjs';

export const MAIL_SCOPE='mail:user_mailbox.message:send';
export const OFFLINE_SCOPE='offline_access';
const TOKEN_URL='https://open.feishu.cn/open-apis/authen/v2/oauth/token';

export function mailGrantCipher(secret){
 const key=createHash('sha256').update('performance:result-mail-grant:v1\0'+String(secret||'')).digest();
 return {
  seal(owner,value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(owner));const body=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);return JSON.stringify({v:1,iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),body:body.toString('base64')});},
  open(owner,sealed){try{const e=JSON.parse(sealed);if(e.v!==1)return null;const d=createDecipheriv('aes-256-gcm',key,Buffer.from(e.iv,'base64'));d.setAAD(Buffer.from(owner));d.setAuthTag(Buffer.from(e.tag,'base64'));return JSON.parse(Buffer.concat([d.update(Buffer.from(e.body,'base64')),d.final()]).toString('utf8'));}catch{return null;}}
 };
}

export function resultMailService({appId,appSecret,base,transport=fetch,clock=()=>Date.now(),sql=null}){
 const states=new Map(),tokens=new Map(),refreshing=new Map(),cipher=mailGrantCipher(appSecret);
 sql?.exec('CREATE TABLE IF NOT EXISTS result_mail_grants(user_id TEXT PRIMARY KEY,open_id TEXT NOT NULL,grant_cipher TEXT NOT NULL,refresh_expires INTEGER,updated_at TEXT NOT NULL)');
 const owner=(userId,openId)=>'result-mail:'+userId+':'+openId;
 const sweep=()=>{const t=clock();for(const [k,v] of states)if(v.expires<t)states.delete(k);for(const [k,v] of tokens)if(v.expires<t)tokens.delete(k);};
 async function json(url,options){let response,data;try{response=await transport(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});data=await response.json();}catch{throw new AppError('飞书接口暂时无法访问，请稍后重试',502);}return {response,data};}
 const forget=userId=>{tokens.delete(userId);sql?.prepare('DELETE FROM result_mail_grants WHERE user_id=?').run(userId);};
 // The stored long-term grant of a user, or null (expired / unreadable grants are removed).
 function stored(userId){
  if(!sql)return null;const row=sql.prepare('SELECT * FROM result_mail_grants WHERE user_id=?').get(userId);if(!row)return null;
  if(row.refresh_expires&&row.refresh_expires<=clock()){forget(userId);return null;}
  const g=cipher.open(owner(userId,row.open_id),row.grant_cipher);if(!g?.refresh_token){forget(userId);return null;}
  return {refreshToken:g.refresh_token,openId:row.open_id,refreshExpires:row.refresh_expires||null};
 }
 function keep(userId,openId,token){
  const now=clock(),access={value:token.access_token,openId,expires:now+Math.max(60,(Number(token.expires_in)||7200)-120)*1000};tokens.set(userId,access);
  if(sql&&token.refresh_token){const seconds=Number(token.refresh_token_expires_in||token.refresh_expires_in);
   sql.prepare('INSERT INTO result_mail_grants(user_id,open_id,grant_cipher,refresh_expires,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET open_id=excluded.open_id,grant_cipher=excluded.grant_cipher,refresh_expires=excluded.refresh_expires,updated_at=excluded.updated_at')
    .run(userId,openId,cipher.seal(owner(userId,openId),{refresh_token:token.refresh_token}),seconds>0?now+seconds*1000-60000:null,new Date(now).toISOString());}
  return access;
 }
 // A usable access token: from memory, or refreshed from the stored long-term grant (one refresh at a time per user).
 async function access(userId,openId){
  const t=tokens.get(userId);if(t&&t.expires>clock()&&(!openId||t.openId===openId))return t;
  if(t&&openId&&t.openId!==openId)tokens.delete(userId);
  if(refreshing.has(userId))return refreshing.get(userId);
  const job=(async()=>{
   const g=stored(userId);ensure(g,'飞书邮箱授权已过期，请重新授权',409);
   if(openId&&g.openId!==openId){forget(userId);throw new AppError('飞书账号绑定已变化，请重新授权邮箱',409);}
   const {response,data}=await json(TOKEN_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'refresh_token',client_id:appId,client_secret:appSecret,refresh_token:g.refreshToken})});
   if(response.status>=500)throw new AppError('飞书接口暂时无法访问，请稍后重试',502);
   if(!response.ok||!data?.access_token){forget(userId);throw new AppError('飞书邮箱长期授权已失效，请重新授权',409);}
   return keep(userId,g.openId,data);
  })();
  refreshing.set(userId,job);try{return await job;}finally{refreshing.delete(userId);}
 }
 return {
  base,
  status(userId,openId){sweep();const t=tokens.get(userId),g=stored(userId);
   if(openId&&g&&g.openId!==openId){forget(userId);return {mode:'feishu',authorized:false,persistent:false,expiresAt:null};}
   const live=!!(t&&(!openId||t.openId===openId));
   if(g)return {mode:'feishu',authorized:true,persistent:true,expiresAt:g.refreshExpires?new Date(g.refreshExpires).toISOString():null};
   return {mode:'feishu',authorized:live,persistent:false,expiresAt:live?new Date(t.expires).toISOString():null};},
  // longTerm requests offline_access so the authorization survives restarts; short-term is the fallback when the app lacks it.
  begin(userId,returnTo,{longTerm=true}={}){sweep();const state=randomBytes(24).toString('base64url');states.set(state,{userId,returnTo,expires:clock()+600000});
   const auth=new URL('https://accounts.feishu.cn/open-apis/authen/v1/authorize');
   auth.search=new URLSearchParams({client_id:appId,response_type:'code',redirect_uri:base+'/auth/callback',scope:longTerm?MAIL_SCOPE+' '+OFFLINE_SCOPE:MAIL_SCOPE,...(longTerm?{prompt:'consent'}:{}),state}).toString();return auth.href;},
  isCallback(state){return typeof state==='string'&&states.has(state);},
  async complete(state,code,sessionUserId,person){
   const st=states.get(state);states.delete(state);
   ensure(st&&st.expires>clock()&&st.userId===sessionUserId,'邮箱授权请求已失效，请回到绩效系统重新授权',400);ensure(code,'飞书未返回授权码，请重新授权',400);
   const {response,data:token}=await json(TOKEN_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'authorization_code',client_id:appId,client_secret:appSecret,code,redirect_uri:base+'/auth/callback'})});
   ensure(response.ok&&token.access_token,'飞书邮箱授权失败，请确认飞书应用已开通“发送用户邮件”权限',502);
   ensure(!token.scope||String(token.scope).split(/\s+/).includes(MAIL_SCOPE),'飞书授权未包含“发送用户邮件”权限，请管理员在飞书开放平台开通后重试',502);
   const {response:pr,data:profile}=await json('https://open.feishu.cn/open-apis/authen/v1/user_info',{headers:{Authorization:'Bearer '+token.access_token}});
   ensure(pr.ok&&profile.code===0&&profile.data?.open_id,'无法确认飞书身份',502);
   ensure(person?.feishuOpenId&&profile.data.open_id===person.feishuOpenId,'授权的飞书账号与当前登录人不一致',403);
   keep(sessionUserId,profile.data.open_id,token);
   return st.returnTo;
  },
  revoke(userId){forget(userId);},
  async send(userId,{to,name,subject,html,text,dedupeKey},openId){
   const post=t=>json('https://open.feishu.cn/open-apis/mail/v1/user_mailboxes/me/messages/send',{method:'POST',headers:{Authorization:'Bearer '+t.value,'Content-Type':'application/json; charset=utf-8'},
    body:JSON.stringify({subject,to:[{mail_address:to,name}],body_html:html,body_plain_text:text,dedupe_key:dedupeKey})});
   const rejected=(r,d)=>r.status===401||[99991668,99991677].includes(d?.code);
   let {response,data}=await post(await access(userId,openId));
   // A rejected access token is dropped; with a stored long-term grant one refresh is tried before giving up.
   if(rejected(response,data)){tokens.delete(userId);if(!stored(userId))throw new AppError('飞书邮箱授权已失效，请重新授权',409);({response,data}=await post(await access(userId,openId)));if(rejected(response,data)){forget(userId);throw new AppError('飞书邮箱授权已失效，请重新授权',409);}}
   if(!response.ok||data?.code!==0)throw new AppError('飞书邮件发送失败，错误码：'+(data?.code??response.status),502);
   return data.data?.message_id||'';
  }
 };
}
