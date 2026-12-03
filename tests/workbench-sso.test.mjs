import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {workbenchSso} from '../local/workbench-sso.mjs';
function setup(status={is_activated:true}){
 const sql=new DatabaseSync(':memory:'),calls=[];
 const transport=async(url,options)=>{calls.push({url,options});return Response.json(url.includes('/exchange')?{identity:{appId:'cli_aa71725546399c04',tenantKey:'test-tenant',openId:'ou_issuer',unionId:'on_union',userId:'user'}}:url.includes('tenant_access_token')?{code:0,tenant_access_token:'fake-token'}:{code:0,data:{user:{open_id:'ou_performance_app',union_id:'on_union',user_id:'user',status}}});};
 const sso=workbenchSso({sql,enabled:true,secret:'test-secret-for-fake-sso-only-00000000',expectedTenantKey:'test-tenant',appId:'fake-app',appSecret:'fake-secret',base:'https://129.204.171.195/performance',sanitizeReturn:value=>value?.startsWith('/performance/')?value:'/performance/',transport});return {sql,sso,calls};
}
test('未开启统一登录时不需要SSO配置且不修改数据库',()=>{assert.deepEqual(workbenchSso(),{enabled:false});assert.throws(()=>workbenchSso({enabled:true}),/SSO_CONFIGURATION/);});
test('保留工作台登录入口的回跳校验和应用内本地身份映射',async()=>{const f=setup();try{const start=f.sso.begin('/performance/?page=mine'),url=new URL(start.authorizeUrl);assert.equal(url.pathname,'/workbench/auth/sso/authorize');assert.equal(url.searchParams.get('client_id'),'performance');const result=await f.sso.complete({state:start.state,cookieState:start.state,code:'fake-code'});assert.deepEqual(result,{openId:'ou_performance_app',returnTo:'/performance/?page=mine'});assert(!f.sql.prepare("SELECT name FROM sqlite_master WHERE name='workspaces'").get());await assert.rejects(()=>f.sso.complete({state:start.state,cookieState:start.state,code:'fake-code'}),/SSO_EXPIRED/);}finally{f.sql.close();}});
test('统一登录拒绝错误state与停用飞书身份，不通过登录授予新角色',async()=>{const f=setup({is_resigned:true});try{const start=f.sso.begin('https://outside.test/');await assert.rejects(()=>f.sso.complete({state:start.state,cookieState:'invalid',code:'fake-code'}),/SSO_STATE/);assert.equal(f.calls.length,0);await assert.rejects(()=>f.sso.complete({state:start.state,cookieState:start.state,code:'fake-code'}),/SSO_INACTIVE/);assert.equal(f.sql.prepare('SELECT count(*) AS n FROM workbench_sso_states').get().n,0);}finally{f.sql.close();}});
