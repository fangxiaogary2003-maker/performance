import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canPublishResult,publishingView,resultMailContent} from '../lib/result-publishing.mjs';
import {resultMailService,MAIL_SCOPE} from '../local/result-mail.mjs';
import {workspaceAccess} from '../lib/workspace-access.mjs';

const s0=()=>({cycles:[{id:'c1',month:'2026-11'}],people:[
 {id:'m',name:'主管',roles:['manager'],active:true},{id:'h',name:'HRBP',roles:['hrbp'],active:true},{id:'x',name:'其他主管',roles:['manager'],active:true},
 {id:'e',name:'员工<一>',roles:[],active:true,email:'e@example.com'},{id:'admin',name:'管理员',roles:['admin'],active:true}],
 assessments:[{id:'a1',cycleId:'c1',employeeId:'e',employeeName:'员工<一>',managerId:'m',hrbpId:'h',status:'active',department:'研发'}],tasks:[],archives:[],rules:[]});
const person=(s,id)=>s.people.find(p=>p.id===id);

test('发布权限：负责该员工的HRBP（可多位）和管理员可发布；直属上级、其他HRBP、其他人和员工本人不可；试跑仅管理员',()=>{
 const s=s0(),a=s.assessments[0];
 for(const id of ['admin','h'])assert(canPublishResult(s,person(s,id),a));
 for(const id of ['m','x','e'])assert(!canPublishResult(s,person(s,id),a));
 a.hrbpId='x';assert(!canPublishResult(s,person(s,'h'),a),'不是该员工的HRBP不能发布');assert(!canPublishResult(s,person(s,'x'),a),'没有HRBP角色不能凭hrbpId发布');
 a.hrbpId='h';assert.equal(publishingView(s,person(s,'h'),{blockers:()=>[],preview:()=>({finalScore:80,grade:'合格'})}).cycles[0].rows[0].hrbp,true);
 s.people.find(p=>p.id==='h').roles=['hrbp'];s.people.push({id:'h2',name:'HRBP2',roles:['hrbp'],active:true});assert(!canPublishResult(s,person(s,'h2'),a));a.coHrbpIds=['h2'];assert(canPublishResult(s,person(s,'h2'),a),'共同负责的HRBP可以发布');
 a.managerId='e';assert(!canPublishResult(s,person(s,'e'),a),'本人即使是上级也不能发布自己的结果');
 a.managerId='m';s.pilotWorkspace={active:true};assert(!canPublishResult(s,person(s,'m'),a));assert(canPublishResult(s,person(s,'admin'),a));
});

test('发布明细：显示可发布、未齐原因、预计分数和邮箱；有发布职责的人出现“发布”入口',()=>{
 const s=s0();s.assessments.push({id:'a2',cycleId:'c1',employeeId:'x',employeeName:'其他主管',managerId:'m',hrbpId:'h',status:'active'});
 const v=publishingView(s,person(s,'h'),{blockers:(s,a)=>a.id==='a1'?[]:['综合素质上级评分未完成'],preview:()=>({finalScore:86.5,grade:'A'})});
 const rows=v.cycles[0].rows,r1=rows.find(r=>r.id==='a1'),r2=rows.find(r=>r.id==='a2');
 assert.equal(r1.ready,true);assert.equal(r1.hrbp,true);assert.equal(publishingView(s,person(s,'m'),{blockers:()=>[],preview:()=>null}),null);assert.equal(publishingView(s,person(s,'admin'),{blockers:()=>[],preview:()=>null}).cycles[0].rows[0].direct,false);assert.equal(r1.total,86.5);assert.equal(r1.grade,'A');assert.equal(r1.email,'e@example.com');
 assert.equal(r2.ready,false);assert.deepEqual(r2.blockers,['综合素质上级评分未完成']);assert.equal(r2.total,null);
 assert.equal(publishingView(s,person(s,'e'),{blockers:()=>[],preview:()=>null}),null);
 assert(workspaceAccess(s,person(s,'h')).pages.includes('publish'));assert(!workspaceAccess(s,person(s,'m')).pages.includes('publish'));assert(!workspaceAccess(s,person(s,'e')).pages.includes('publish'));
});

test('结果邮件：包含总分、等级、各项得分、评语和系统链接，并转义HTML',()=>{
 const s=s0(),a=s.assessments[0];Object.assign(a,{status:'published',grade:'B',calculationSnapshot:{hrbpOkr:82,quality:78,collaboration:8,finalScore:80,grade:'B'},finalScore:80,qualityEvaluations:{manager:{comment:'表现稳定<好>'}}});
 const m=resultMailContent(s,a,{base:'https://perf.example.com/performance',publisher:'主管'});
 assert.match(m.subject,/2026-11 绩效考核结果/);assert.match(m.text,/等级：B/);assert.match(m.text,/直属上级评语：表现稳定<好>/);
 assert.match(m.html,/员工&lt;一&gt;/);assert(!m.html.includes('<好>'));assert.match(m.html,/page=mine&amp;month=2026-11/);
});

test('飞书邮箱：授权核对本人身份后以本人邮箱发送；令牌只在内存中，过期需重新授权',async()=>{
 let now=1_000_000;const calls=[];
 const transport=async(url,o)=>{calls.push({url,o});const body=u=>({ok:true,status:200,json:async()=>u});
  if(url.includes('/oauth/token'))return body({access_token:'uat',expires_in:7200,scope:MAIL_SCOPE});
  if(url.includes('/user_info'))return body({code:0,data:{open_id:'ou_m'}});
  if(url.includes('/messages/send'))return body({code:0,data:{message_id:'msg1'}});throw Error(url);};
 const svc=resultMailService({appId:'cli',appSecret:'sec',base:'https://perf.example.com/performance',transport,clock:()=>now});
 assert.equal(svc.status('m').authorized,false);
 assert.equal(new URL(svc.begin('m','/x')).searchParams.get('scope'),MAIL_SCOPE+' offline_access');const href=new URL(svc.begin('m','/performance/?page=publish',{longTerm:false}));assert.equal(href.searchParams.get('scope'),MAIL_SCOPE);
 const state=href.searchParams.get('state');assert(svc.isCallback(state));
 await assert.rejects(svc.complete(state,'code','other',{feishuOpenId:'ou_m'}),/失效/);
 const state2=new URL(svc.begin('m','/performance/')).searchParams.get('state');
 await assert.rejects(svc.complete(state2,'code','m',{feishuOpenId:'ou_other'}),/不一致/);
 const state3=new URL(svc.begin('m','/performance/?page=publish')).searchParams.get('state');
 assert.equal(await svc.complete(state3,'code','m',{feishuOpenId:'ou_m'}),'/performance/?page=publish');
 assert.equal(svc.status('m').authorized,true);
 assert.equal(await svc.send('m',{to:'e@example.com',name:'员工',subject:'s',html:'<p>x</p>',text:'x',dedupeKey:'k'}),'msg1');
 const sent=calls.at(-1);assert.match(sent.url,/user_mailboxes\/me\/messages\/send$/);assert.equal(sent.o.headers.Authorization,'Bearer uat');
 assert.deepEqual(JSON.parse(sent.o.body).to,[{mail_address:'e@example.com',name:'员工'}]);
 now+=3*3600*1000;assert.equal(svc.status('m').authorized,false);
 await assert.rejects(svc.send('m',{to:'e@example.com'}),/过期/);
});

test('飞书同步写入员工邮箱：企业邮箱优先，飞书未返回时保留已登记的邮箱，并统计获取到的邮箱人数',async()=>{
 const {normalizedDirectory,mergeDirectory}=await import('../lib/feishu-directory.mjs');
 const raw={departments:[],users:[{open_id:'ou_a',name:'甲',department_ids:[],enterprise_email:'a@corp.com',email:'a@mail.com',status:{}},{open_id:'ou_b',name:'乙',department_ids:[],status:{}}]};
 const contacts=normalizedDirectory(raw);assert.equal(contacts[0].email,'a@corp.com');assert.equal(contacts[1].email,'');
 const s={people:[{id:'b',name:'乙',roles:['admin'],active:true,feishuOpenId:'ou_b',email:'b@manual.com'}],assessments:[],cycles:[],hrbpRules:[]};
 const counts=mergeDirectory(s,contacts);assert.equal(counts.withEmail,1);
 assert.equal(s.people.find(p=>p.feishuOpenId==='ou_a').email,'a@corp.com');assert.equal(s.people.find(p=>p.id==='b').email,'b@manual.com');
});

test('发布不再需要确认工作日历：未确认日历的月份评分齐全即可发布，进度里也不再出现日历待确认',async()=>{
 const {publishBlockers}=await import('../lib/performance.mjs');
 const s={people:[{id:'employee',active:true}],cycles:[{id:'c1',month:'2026-11',calendarConfirmed:false,ruleId:null}],rules:[],tasks:[]};
 const blockers=publishBlockers(s,{id:'a1',cycleId:'c1',employeeId:'employee'});assert(!blockers.some(x=>x.includes('日历')));assert.deepEqual(blockers,['本月尚未绑定绩效方案，请在“方案管理”中为该月选择已批准方案']);
 const fs=await import('node:fs');assert(!fs.readFileSync(new URL('../lib/cycle-progress.mjs',import.meta.url),'utf8').includes('工作日历尚未确认'));
});

test('飞书邮箱长期授权：长期凭证加密保存，服务重启后自动续期发信；续期失败或换绑飞书账号需重新授权',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const sql=new DatabaseSync(':memory:');let now=1_000_000,n=0,refreshOk=true;const calls=[];
 const transport=async(url,o)=>{calls.push({url,o});const body=(u,status=200)=>({ok:status<400,status,json:async()=>u});const b=o.body?JSON.parse(o.body):{};
  if(url.includes('/oauth/token')&&b.grant_type==='authorization_code')return body({access_token:'uat0',expires_in:7200,refresh_token:'rt0',refresh_token_expires_in:30*86400,scope:MAIL_SCOPE+' offline_access'});
  if(url.includes('/oauth/token')&&b.grant_type==='refresh_token'){if(!refreshOk)return body({code:20064,error:'invalid_grant'},400);n++;return body({access_token:'uat'+n,expires_in:7200,refresh_token:'rt'+n,refresh_token_expires_in:30*86400});}
  if(url.includes('/user_info'))return body({code:0,data:{open_id:'ou_m'}});
  if(url.includes('/messages/send'))return body({code:0,data:{message_id:'msg-'+o.headers.Authorization.slice(7)}});throw Error(url);};
 const make=()=>resultMailService({appId:'cli',appSecret:'sec',base:'https://perf.example.com/performance',transport,clock:()=>now,sql});
 let svc=make();const state=new URL(svc.begin('m','/p')).searchParams.get('state');await svc.complete(state,'code','m',{feishuOpenId:'ou_m'});
 const row=sql.prepare('SELECT * FROM result_mail_grants WHERE user_id=?').get('m');assert(row);assert(!row.grant_cipher.includes('rt0'),'refresh token must be encrypted');assert(!JSON.stringify(row).includes('uat0'),'access token never stored');
 assert.deepEqual({a:svc.status('m','ou_m').authorized,p:svc.status('m','ou_m').persistent},{a:true,p:true});
 // "Restart": a new service instance with the same database, hours later.
 now+=5*3600*1000;svc=make();assert.equal(svc.status('m','ou_m').authorized,true);
 const mail={to:'e@example.com',name:'员工',subject:'s',html:'<p>x</p>',text:'x',dedupeKey:'k'};
 assert.equal(await svc.send('m',mail,'ou_m'),'msg-uat1');
 const refreshed=calls.filter(c=>c.url.includes('/oauth/token')&&JSON.parse(c.o.body).grant_type==='refresh_token');assert.equal(refreshed.length,1);assert.equal(JSON.parse(refreshed[0].o.body).refresh_token,'rt0');
 // The rotated refresh token replaces the old one; concurrent sends share one refresh.
 now+=3*3600*1000;svc=make();await Promise.all([svc.send('m',mail,'ou_m'),svc.send('m',mail,'ou_m')]);assert.equal(n,2);
 // Another Feishu account bound to the user: the old grant is dropped.
 assert.equal(make().status('m','ou_other').authorized,false);assert.equal(sql.prepare('SELECT COUNT(*) c FROM result_mail_grants').get().c,0);
 // Refresh rejected by Feishu: grant removed, a clear re-authorize message.
 svc=make();const s2=new URL(svc.begin('m','/p')).searchParams.get('state');await svc.complete(s2,'code','m',{feishuOpenId:'ou_m'});
 now+=3*3600*1000;svc=make();refreshOk=false;await assert.rejects(svc.send('m',mail,'ou_m'),/长期授权已失效/);assert.equal(svc.status('m','ou_m').authorized,false);
 // Revoke deletes the stored grant.
 refreshOk=true;svc=make();const s3=new URL(svc.begin('m','/p')).searchParams.get('state');await svc.complete(s3,'code','m',{feishuOpenId:'ou_m'});svc.revoke('m');assert.equal(make().status('m').authorized,false);
});
