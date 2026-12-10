// Sends result emails from the publisher's own Feishu mailbox (Feishu mail v1, user_access_token).
// The publisher authorizes once per session; tokens stay in memory only (never written to disk) and expire after ~2 hours.
import {randomBytes} from 'node:crypto';
import {AppError,ensure} from '../lib/errors.mjs';

export const MAIL_SCOPE='mail:user_mailbox.message:send';

export function resultMailService({appId,appSecret,base,transport=fetch,clock=()=>Date.now()}){
 const states=new Map(),tokens=new Map();
 const sweep=()=>{const t=clock();for(const [k,v] of states)if(v.expires<t)states.delete(k);for(const [k,v] of tokens)if(v.expires<t)tokens.delete(k);};
 async function json(url,options){let response,data;try{response=await transport(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});data=await response.json();}catch{throw new AppError('飞书接口暂时无法访问，请稍后重试',502);}return {response,data};}
 return {
  base,
  status(userId){sweep();const t=tokens.get(userId);return {mode:'feishu',authorized:!!t,expiresAt:t?new Date(t.expires).toISOString():null};},
  begin(userId,returnTo){sweep();const state=randomBytes(24).toString('base64url');states.set(state,{userId,returnTo,expires:clock()+600000});
   const auth=new URL('https://accounts.feishu.cn/open-apis/authen/v1/authorize');
   auth.search=new URLSearchParams({client_id:appId,response_type:'code',redirect_uri:base+'/auth/callback',scope:MAIL_SCOPE,state}).toString();return auth.href;},
  isCallback(state){return typeof state==='string'&&states.has(state);},
  async complete(state,code,sessionUserId,person){
   const st=states.get(state);states.delete(state);
   ensure(st&&st.expires>clock()&&st.userId===sessionUserId,'邮箱授权请求已失效，请回到绩效系统重新授权',400);ensure(code,'飞书未返回授权码，请重新授权',400);
   const {response,data:token}=await json('https://open.feishu.cn/open-apis/authen/v2/oauth/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'authorization_code',client_id:appId,client_secret:appSecret,code,redirect_uri:base+'/auth/callback'})});
   ensure(response.ok&&token.access_token,'飞书邮箱授权失败，请确认飞书应用已开通“发送用户邮件”权限',502);
   ensure(!token.scope||String(token.scope).split(/\s+/).includes(MAIL_SCOPE),'飞书授权未包含“发送用户邮件”权限，请管理员在飞书开放平台开通后重试',502);
   const {response:pr,data:profile}=await json('https://open.feishu.cn/open-apis/authen/v1/user_info',{headers:{Authorization:'Bearer '+token.access_token}});
   ensure(pr.ok&&profile.code===0&&profile.data?.open_id,'无法确认飞书身份',502);
   ensure(person?.feishuOpenId&&profile.data.open_id===person.feishuOpenId,'授权的飞书账号与当前登录人不一致',403);
   tokens.set(sessionUserId,{value:token.access_token,expires:clock()+Math.max(60,(Number(token.expires_in)||7200)-120)*1000});
   return st.returnTo;
  },
  revoke(userId){tokens.delete(userId);},
  async send(userId,{to,name,subject,html,text,dedupeKey}){
   const t=tokens.get(userId);ensure(t&&t.expires>clock(),'飞书邮箱授权已过期，请重新授权',409);
   const {response,data}=await json('https://open.feishu.cn/open-apis/mail/v1/user_mailboxes/me/messages/send',{method:'POST',headers:{Authorization:'Bearer '+t.value,'Content-Type':'application/json; charset=utf-8'},
    body:JSON.stringify({subject,to:[{mail_address:to,name}],body_html:html,body_plain_text:text,dedupe_key:dedupeKey})});
   if(response.status===401||[99991668,99991677].includes(data?.code)){tokens.delete(userId);throw new AppError('飞书邮箱授权已失效，请重新授权',409);}
   if(!response.ok||data?.code!==0)throw new AppError('飞书邮件发送失败，错误码：'+(data?.code??response.status),502);
   return data.data?.message_id||'';
  }
 };
}
