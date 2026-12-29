import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {emptyState,mutate,view,api,readStore,writeStore} from '../lib/performance.mjs';
import {FORM_TEMPLATE,formPreview,newAssessment} from '../lib/form-engine.mjs';
import {monthlyFormSource,monthlyFormValues} from '../lib/monthly-form.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {canReadFull,canReadArchive,inDepartmentScope} from '../lib/data-access.mjs';
import {eventCurrent,appMessageCard} from '../lib/app-events.mjs';
import {workspaceAccess} from '../lib/workspace-access.mjs';
import {adapters} from '../local/adapter.mjs';
const vals=(items,value)=>Object.fromEntries(items.map(i=>[i.key,value]));
function fixture(){
 const s=emptyState();s.assessmentScope='hrbp_okr';s.qualitySelfReviewEnabled=true;
 const person=(id,dept,roles=[],extra={})=>({id,name:id,dept,roles,active:true,feishuOpenId:'ou_'+id,...extra});
 s.people=[person('e','A子部',[],{managerId:'m',hrbpId:'h',departmentId:'A1',departmentPathIds:['A1','A'],departmentPath:'A中心 > A子部'}),person('m','A子部',['manager'],{managerId:'director',departmentId:'A1',departmentPath:'A中心 > A子部'}),person('h','人力',['hrbp']),person('h2','人力',['hrbp']),person('admin','总经办',['admin']),person('director','A中心',['manager'],{departmentId:'A',departmentPath:'A中心'}),person('e2','B部门',[],{managerId:'m2',hrbpId:'h2',departmentId:'B',departmentPathIds:['B'],departmentPath:'B部门'}),person('m2','B部门',['manager'],{departmentId:'B',departmentPath:'B部门'}),person('r2','C部门')];
 const [e,m,h,h2,admin,director,e2,m2,r2]=s.people;
 mutate(s,admin,'openCycle',{month:'2026-11'});mutate(s,admin,'saveFormRule',{name:'原表规则',approvalReference:'测试批准',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 const c=s.cycles[0],r=s.rules[0];mutate(s,admin,'bindRule',{cycleId:c.id,ruleId:r.id});mutate(s,admin,'confirmCalendar',{cycleId:c.id});
 const id=s.assessments.find(a=>a.employeeId===e.id).id,otherId=s.assessments.find(a=>a.employeeId===e2.id).id;
 return {s,e,m,h,h2,admin,director,e2,m2,r2,c,r,id,otherId,get a(){return s.assessments.find(a=>a.id===id);}};
}
function self(f,reason='当月工作自评原因'){mutate(f.s,f.e,'submitMonthlyForm',{id:f.id,kind:'employee',source:monthlyFormSource(f.s,f.a,'employee'),form:{tasks:[],cases:vals(FORM_TEMPLATE.quality,reason),qualitySelfValues:vals(FORM_TEMPLATE.quality,8)}});}
function quality(f,kind){mutate(f.s,kind==='manager'?f.m:f.h,'submitMonthlyForm',{id:f.id,kind,source:monthlyFormSource(f.s,f.a,kind),form:{...monthlyFormValues(f.s,f.a,kind),values:vals(FORM_TEMPLATE.quality,8),comment:'独立评分原因'}});}
function scores(f){self(f);quality(f,'manager');quality(f,'hrbp');mutate(f.s,f.h,'saveHrbpOkr',{id:f.id,source:hrbpOkrSource(f.s,f.a),score:90});mutate(f.s,f.h,'assignMonthlyCollaboration',{assessmentIds:[f.id],reviewerIds:['e2','r2']});for(const u of [f.e2,f.r2])mutate(f.s,u,'scoreMonthlyCollaboration',{id:f.id,values:vals(FORM_TEMPLATE.collaboration,8),comment:'独立协作评价',assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:f.a.monthlySubmission.id});}
const body=f=>({id:f.id,reason:'补充自评依据后重新评价',submissionId:f.a.monthlySubmission.id});
function returned(f){scores(f);mutate(f.s,f.h,'hrbpReturnAssessment',body(f));}
test('HRBP按考核单责任隔离，管理员仍看全公司，员工仅本人',()=>{
 const f=fixture();assert.deepEqual(view(f.s,f.h,false).assessments.map(a=>a.id),[f.id]);assert.deepEqual(view(f.s,f.e,false).assessments.map(a=>a.id),[f.id]);assert.equal(view(f.s,f.admin,false).assessments.length,f.s.assessments.length);assert(!canReadFull(f.s,f.h,f.s.assessments.find(a=>a.id===f.otherId)));
 assert(!view(f.s,f.e,false).people.some(p=>p.id==='e2'));assert(!JSON.stringify(view(f.s,f.e,false)).includes('ou_'));assert.equal(view(f.s,f.h,false).reviewerCandidates.find(p=>p.id==='e2').dept,'B部门');assert.deepEqual(Object.keys(view(f.s,f.h,false).reviewerCandidates[0]).sort(),['active','dept','id','name']);assert.equal(view(f.s,f.e,false).reviewerCandidates.length,0);
});
test('部门管理者可读本部门及下级，其他部门和同名异ID部门拒绝',()=>{
 const f=fixture();assert(canReadFull(f.s,f.director,f.a));assert(workspaceAccess(f.s,f.director).pages.includes('team'));assert.equal(view(f.s,f.director,false).assessments[0].access.readOnly,true);assert(!canReadFull(f.s,f.director,f.s.assessments.find(a=>a.id===f.otherId)));const sameName={...f.a,department:'A中心',departmentId:'other-A',departmentPathIds:['other-A'],departmentPath:'A中心'};assert(!inDepartmentScope(f.s,f.director,sameName));
});
test('部门只读权限不能越权评分、退回、分派、发布或查看协作推荐',()=>{
 const f=fixture();self(f);for(const [action,b] of [['hrbpReturnAssessment',body(f)],['returnAssessment',{id:f.id,reason:'越权'}],['saveHrbpOkr',{id:f.id,source:hrbpOkrSource(f.s,f.a),score:100}],['scoreQuality',{id:f.id,kind:'manager',values:vals(FORM_TEMPLATE.quality,10),comment:'越权'}],['assignMonthlyCollaboration',{assessmentIds:[f.id],reviewerIds:['e2','r2']}],['publish',{id:f.id}]])assert.throws(()=>mutate(f.s,f.director,action,b),e=>e.status===403);assert.equal(view(f.s,f.director,false).reviewerCandidates.length,0);
});
test('员工调部门不能使历史考核转移到新部门可见范围，旧快照仍有效',()=>{
 const f=fixture();f.e.dept='B部门';f.e.departmentId='B';f.e.departmentPathIds=['B'];f.e.departmentPath='B部门';assert(canReadFull(f.s,f.director,f.a));assert(!canReadFull(f.s,f.m2,f.a));const legacy={...f.a};delete legacy.departmentId;delete legacy.departmentPathIds;delete legacy.departmentPath;assert(canReadFull(f.s,f.director,legacy));assert(!canReadFull(f.s,f.m2,legacy));
});
test('新建考核冻结部门ID与层级，主管手动改部门时旧元数据不扩大读取范围',()=>{
 const f=fixture(),a=newAssessment(f.e,'c');assert.deepEqual(a.departmentPathIds,['A1','A']);assert.equal(a.departmentPath,'A中心 > A子部');f.director.dept='其他部门';assert(!inDepartmentScope(f.s,f.director,f.a));
});
test('跨部门人员仅取本人评分表，不能读取员工填报、其他评分或档案',()=>{
 const f=fixture();scores(f);const a=view(f.s,f.e2,false).assessments.find(a=>a.id===f.id);assert(a.reviewOnly);assert.equal(a.qualityCases,undefined);assert.equal(a.hrbpOkrEvaluation,undefined);assert.deepEqual(Object.keys(a.monthlyCollaborationEvaluations),['e2']);assert.equal(a.managerId,undefined);assert(!canReadArchive(f.s,f.e2,{employeeId:'e',snapshot:{assessment:f.a}}));
});
test('审计记录先检查数据范围，不因本人曾操作过而暴露范围外记录',()=>{
 const f=fixture();f.s.audit.push({id:'private',actorId:'h',action:'hrbpReturnAssessment',target:f.otherId,reason:'范围外原因',details:{secret:'private'}});assert(!JSON.stringify(view(f.s,f.h,false)).includes('范围外原因'));f.s.audit.push({id:'global',actorId:'e',action:'oldAdminAction',target:'directory',details:{secret:'wholecompany'}});assert(!JSON.stringify(view(f.s,f.e,false)).includes('wholecompany'));
});
test('HRBP退回保留上一轮全部分数但清空当前评分，保留员工自评与分派人员',()=>{
 const f=fixture();scores(f);const before=structuredClone(f.a),tasks=JSON.stringify(f.s.tasks);assert(formPreview(f.s,f.a,f.r).ready);mutate(f.s,f.h,'hrbpReturnAssessment',body(f));assert.equal(f.a.monthlySubmission.status,'returned');assert.deepEqual(f.a.qualityCases,before.qualityCases);assert.deepEqual(f.a.qualitySelfEvaluation,before.qualitySelfEvaluation);assert.deepEqual(f.a.collaborationReviewerIds,['e2','r2']);assert.deepEqual(f.a.qualityEvaluations,{});assert.deepEqual(f.a.monthlyCollaborationEvaluations,{});assert.equal(f.a.hrbpOkrEvaluation,undefined);assert.equal(f.a.reassessmentHistory[0].hrbpOkrEvaluation.score,90);assert.deepEqual(f.a.reassessmentHistory[0].qualityEvaluations,before.qualityEvaluations);assert.deepEqual(f.a.reassessmentHistory[0].monthlyCollaborationEvaluations,before.monthlyCollaborationEvaluations);assert.equal(JSON.stringify(f.s.tasks),tasks);assert(!formPreview(f.s,f.a,f.r).ready);
});
test('退回前必须已提交、填写原因、确认当前提交轮次，重复请求和范围外请求拒绝且数据不变',()=>{
 const f=fixture();assert.throws(()=>mutate(f.s,f.h,'hrbpReturnAssessment',{id:f.id,reason:'补充'}),e=>e.status===409);scores(f);for(const [u,b,status] of [[f.h2,body(f),403],[f.m,body(f),403],[f.e,body(f),403],[f.h,{...body(f),reason:' '},400],[f.h,{...body(f),submissionId:'old'},409]]){const before=JSON.stringify(f.s);assert.throws(()=>mutate(f.s,u,'hrbpReturnAssessment',b),e=>e.status===status);assert.equal(JSON.stringify(f.s),before);}mutate(f.s,f.h,'hrbpReturnAssessment',body(f));assert.throws(()=>mutate(f.s,f.h,'hrbpReturnAssessment',body(f)),e=>e.status===409);
});
test('已发布或归档的结果不可退回，包括管理员操作',()=>{
 const f=fixture();scores(f);mutate(f.s,f.admin,'publish',{id:f.id});for(const u of [f.h,f.admin])assert.throws(()=>mutate(f.s,u,'hrbpReturnAssessment',body(f)),e=>e.status===409);mutate(f.s,f.admin,'archive',{id:f.id});const snapshot=JSON.stringify(f.s.archives);assert.throws(()=>mutate(f.s,f.admin,'hrbpReturnAssessment',body(f)),e=>e.status===409);assert.equal(JSON.stringify(f.s.archives),snapshot);
});
test('退回通知到本人，旧评分待办失效，重提后向全部指定评分人创建新轮次',()=>{
 const f=fixture();scores(f);const oldEvents=structuredClone(f.s.notificationEvents),oldId=f.a.monthlySubmission.id;mutate(f.s,f.h,'hrbpReturnAssessment',body(f));const notice=f.s.notificationEvents.find(e=>e.kind==='assessment_returned');assert.equal(notice.recipientId,'e');assert(eventCurrent(f.s,notice));assert(oldEvents.every(e=>!eventCurrent(f.s,e)));self(f,'补充后的原因');assert.notEqual(f.a.monthlySubmission.id,oldId);assert(!eventCurrent(f.s,notice));for(const [kind,id] of [['manager_submission','m'],['hrbp_quality','h'],['monthly_collaboration','e2'],['monthly_collaboration','r2']])assert(f.s.notificationEvents.some(e=>e.kind===kind&&e.recipientId===id&&eventCurrent(f.s,e)));assert(!formPreview(f.s,f.a,f.r).ready);assert.throws(()=>mutate(f.s,f.admin,'publish',{id:f.id}),e=>e.status===409);quality(f,'manager');quality(f,'hrbp');assert(!formPreview(f.s,f.a,f.r).ready);
});
test('退回和重提后旧表单、旧跨部门评分及旧OKR页面不能写回新轮次',()=>{
 const f=fixture();scores(f);const source=monthlyFormSource(f.s,f.a,'manager'),okrSource=hrbpOkrSource(f.s,f.a),submissionId=f.a.monthlySubmission.id,assignmentVersion=f.a.collaborationAssignmentVersion;mutate(f.s,f.h,'hrbpReturnAssessment',body(f));assert.throws(()=>mutate(f.s,f.h,'saveHrbpOkr',{id:f.id,source:hrbpOkrSource(f.s,f.a),score:99}),/等待员工/);self(f);assert.throws(()=>mutate(f.s,f.h,'saveHrbpOkr',{id:f.id,source:okrSource,score:99}),e=>e.status===409);assert.throws(()=>mutate(f.s,f.m,'submitMonthlyForm',{id:f.id,kind:'manager',source,form:monthlyFormValues(f.s,f.a,'manager')}),e=>e.status===409);assert.throws(()=>mutate(f.s,f.e2,'scoreMonthlyCollaboration',{id:f.id,assignmentVersion,submissionId,values:vals(FORM_TEMPLATE.collaboration,10),comment:'旧表单'}),e=>e.status===409);assert.throws(()=>mutate(f.s,f.m,'scoreQuality',{id:f.id,kind:'manager',values:vals(FORM_TEMPLATE.quality,10),comment:'旧直接接口'}),e=>e.status===409);
});
test('私有评分草稿保留在存储历史，所有查看结果及归档快照均不暴露',()=>{
 const f=fixture();scores(f);f.a.monthlyFormDrafts={manager:{actorId:'m',source:'old',form:{comment:'绝密未提交草稿'}}};mutate(f.s,f.h,'hrbpReturnAssessment',body(f));assert.equal(f.a.reassessmentDraftHistory[0].drafts.manager.form.comment,'绝密未提交草稿');for(const u of [f.e,f.m,f.h,f.admin,f.director,f.e2])assert(!JSON.stringify(view(f.s,u,false)).includes('绝密未提交草稿'));assert.equal(view(f.s,f.e,false).assessments[0].reassessmentHistory[0].hrbpOkrEvaluation,undefined);self(f);quality(f,'manager');quality(f,'hrbp');mutate(f.s,f.h,'saveHrbpOkr',{id:f.id,source:hrbpOkrSource(f.s,f.a),score:91});for(const u of [f.e2,f.r2])mutate(f.s,u,'scoreMonthlyCollaboration',{id:f.id,assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:f.a.monthlySubmission.id,values:vals(FORM_TEMPLATE.collaboration,8),comment:'重新评价'});mutate(f.s,f.admin,'publish',{id:f.id});mutate(f.s,f.admin,'archive',{id:f.id});assert(!JSON.stringify(f.s.archives).includes('绝密未提交草稿'));assert.equal(f.s.archives[0].snapshot.assessment.reassessmentHistory[0].hrbpOkrEvaluation.score,90);
});
test('归档及附件接口执行相同范围，角色伪造不能扩大权限',async()=>{
 const f=fixture();scores(f);f.s.tasks.push({id:'history',assessmentId:f.id,attachments:[{id:'attachment',name:'历史资料.txt'}],versions:[]});mutate(f.s,f.admin,'publish',{id:f.id});mutate(f.s,f.admin,'archive',{id:f.id});const ar=f.s.archives[0],env=await adapters(resolve('work/scope-'+crypto.randomUUID()));try{const row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,f.s);await env.BUCKET.put('company/attachment',new TextEncoder().encode('历史资料'));const get=(path,user)=>api(new Request('https://test.local/api/'+path,{headers:{'x-demo-user':'admin'}}),env,{key:'company',userId:user,demo:false});for(const user of ['h','director','m','e','admin']){assert.equal((await get('archive/'+ar.id,user)).status,200);assert.equal((await get('file/attachment',user)).status,200);}for(const user of ['h2','m2','e2','r2']){assert.equal((await get('archive/'+ar.id,user)).status,403);assert.equal((await get('file/attachment',user)).status,403);}assert(workspaceAccess(f.s,f.director).pages.includes('archives'));const state=await (await get('state','h2')).json();assert(!state.archives.some(a=>a.id===ar.id));}finally{env.sql.close();}
});
test('API退回遵守CAS并只修改指定考核，管理员可以按同一流程退回',async()=>{
 const f=fixture();scores(f);const env=await adapters(resolve('work/return-'+crypto.randomUUID()));try{let row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,f.s);row=await readStore(env.DB,'company',false);const originalOther=JSON.stringify(row.state.assessments.find(a=>a.id===f.otherId));const post=(actor,revision)=>api(new Request('https://test.local/api/hrbpReturnAssessment',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...body(f),revision})}),env,{key:'company',userId:actor,demo:false});assert.equal((await post('h2',row.revision)).status,403);assert.equal((await post('h',row.revision-1)).status,409);assert.equal((await post('admin',row.revision)).status,200);const next=await readStore(env.DB,'company',false);assert.equal(JSON.stringify(next.state.assessments.find(a=>a.id===f.otherId)),originalOther);assert.equal(next.state.assessments.find(a=>a.id===f.id).monthlySubmission.status,'returned');assert.equal((await post('h',row.revision)).status,409);}finally{env.sql.close();}
});
test('独立试跑与正式单使用相同退回和重新评分流程，试跑操作不修改正式工作区',()=>{
 const f=fixture();scores(f);const formal=JSON.stringify(f.s),pilot=structuredClone(f.s);pilot.pilotWorkspace={id:'pilot-reassessment',active:true};const a=pilot.assessments.find(a=>a.id===f.id);mutate(pilot,pilot.people.find(p=>p.id==='h'),'hrbpReturnAssessment',{id:a.id,reason:'试跑重评',submissionId:a.monthlySubmission.id});assert.equal(a.monthlySubmission.status,'returned');assert.deepEqual(a.qualityEvaluations,{});assert.equal(JSON.stringify(f.s),formal);const entry=view(pilot,pilot.people.find(p=>p.id==='h'),false).assessments.find(a=>a.id===f.id);assert.equal(entry.access.canReturnForReassessment,false);assert.equal(entry.reassessmentHistory[0].reason,'试跑重评');
});
test('暂停的工作事项附件对跨部门评分人始终关闭，不因当前考核仍进行中而开放',async()=>{
 const f=fixture();scores(f);f.s.tasks.push({id:'hidden',assessmentId:f.id,attachments:[{id:'hidden-file',name:'历史资料'}],versions:[]});const env=await adapters(resolve('work/hidden-file-'+crypto.randomUUID()));try{const row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,f.s);await env.BUCKET.put('company/hidden-file',new TextEncoder().encode('历史内容'));const get=id=>api(new Request('https://test.local/api/file/hidden-file'),env,{key:'company',userId:id,demo:false});assert.equal((await get('e2')).status,403);assert.equal((await get('h')).status,200);assert.equal((await get('e')).status,200);}finally{env.sql.close();}
});

test('HRBP审核评分后可退回指定评分人：只清空该人评分并通知其重评，其他评分保留',()=>{
 const f=fixture();scores(f);const sub=f.a.monthlySubmission.id,hrbpScore=structuredClone(f.a.qualityEvaluations.hrbp),okr=structuredClone(f.a.hrbpOkrEvaluation);
 const targets=view(f.s,f.h,false).assessments.find(a=>a.id===f.id).access.returnTargets.map(t=>t.target);
 assert.deepEqual(targets,['employee','manager','collab:e2','collab:r2']);
 // Only this form's HRBP (or an admin) may return; the reason is required; a stale submission is refused.
 assert.throws(()=>mutate(f.s,f.h2,'returnToScorer',{id:f.id,target:'manager',reason:'越权',submissionId:sub}),e=>e.status===403);
 assert.throws(()=>mutate(f.s,f.h,'returnToScorer',{id:f.id,target:'manager',reason:' ',submissionId:sub}),/原因/);
 assert.throws(()=>mutate(f.s,f.h,'returnToScorer',{id:f.id,target:'manager',reason:'偏高',submissionId:'old'}),e=>e.status===409);
 mutate(f.s,f.h,'returnToScorer',{id:f.id,target:'manager',reason:'六项全部9分，缺少事例支撑',submissionId:sub});
 assert.equal(f.a.qualityEvaluations.manager,undefined);assert.deepEqual(f.a.qualityEvaluations.hrbp,hrbpScore);assert.deepEqual(f.a.hrbpOkrEvaluation,okr);
 assert.equal(Object.keys(f.a.monthlyCollaborationEvaluations).length,2);assert.equal(f.a.monthlySubmission.status,'submitted');
 assert.equal(f.a.qualityEvaluationHistory.at(-1).returnedTo,'manager');assert.equal(f.a.scoreReturns.at(-1).recipientId,'m');
 let ev=f.s.notificationEvents.find(e=>e.kind==='score_returned'&&e.recipientId==='m');assert(ev&&eventCurrent(f.s,ev));
 let card=JSON.stringify(appMessageCard(f.s,ev,'https://example.test/performance'));assert.match(card,/评分退回重评/);assert.match(card,/六项全部9分/);assert.match(card,/page=team/);assert.match(card,new RegExp('assessmentId='+f.id));
 assert.throws(()=>mutate(f.s,f.h,'returnToScorer',{id:f.id,target:'manager',reason:'再次',submissionId:sub}),e=>e.status===409);
 // The manager scores again; the card is no longer current.
 quality(f,'manager');assert(f.a.qualityEvaluations.manager);assert(!eventCurrent(f.s,ev));
 // One cross-department reviewer: the other reviewer's score stays.
 mutate(f.s,f.h,'returnToScorer',{id:f.id,target:'collab:e2',reason:'协作评分与事实不符',submissionId:sub});
 assert.equal(f.a.monthlyCollaborationEvaluations.e2,undefined);assert(f.a.monthlyCollaborationEvaluations.r2);assert.equal(f.a.collaborationEvaluationHistory.at(-1).reviewerId,'e2');
 ev=f.s.notificationEvents.find(e=>e.kind==='score_returned'&&e.recipientId==='e2');assert(eventCurrent(f.s,ev));card=JSON.stringify(appMessageCard(f.s,ev,'https://example.test/performance'));assert.match(card,/跨部门评分/);assert.match(card,/page=review/);assert.match(card,/collaborationAssessmentId=/);
 mutate(f.s,f.e2,'scoreMonthlyCollaboration',{id:f.id,values:vals(FORM_TEMPLATE.collaboration,7),comment:'重新评价',assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:sub});assert(!eventCurrent(f.s,ev));
 // Returning to the employee keeps the existing full-return behaviour.
 mutate(f.s,f.h,'returnToScorer',{id:f.id,target:'employee',reason:'请补充事例',submissionId:sub});assert.equal(f.a.monthlySubmission.status,'returned');assert.deepEqual(f.a.qualityEvaluations,{});
 // Published forms cannot be returned.
 const g=fixture();scores(g);mutate(g.s,g.admin,'publish',{id:g.id});assert.throws(()=>mutate(g.s,g.h,'returnToScorer',{id:g.id,target:'manager',reason:'x',submissionId:g.a.monthlySubmission.id}),e=>e.status===409);
});

test('员工本人在任何阶段都看不到跨部门评分人：表单、退回记录、计算明细、归档接口均以“跨部门评分人N”代替，分数照常可见',async()=>{
 const f=fixture();f.e2.name='钱评审';f.r2.name='孙评审';
 const leaks=()=>{const {people,reviewerCandidates,...rest}=view(f.s,f.e,false);const j=JSON.stringify(rest);return ['"e2"','"r2"','钱评审','孙评审','reviewer:e2','reviewer:r2'].filter(k=>j.includes(k));};
 scores(f);assert.deepEqual(leaks(),[]);
 const mine=()=>view(f.s,f.e,false).assessments.find(a=>a.id===f.id);
 assert.deepEqual(mine().collaborationReviewerIds,['跨部门评分人1','跨部门评分人2']);
 mutate(f.s,f.h,'returnToScorer',{id:f.id,target:'collab:r2',reason:'偏高',submissionId:f.a.monthlySubmission.id});assert.deepEqual(leaks(),[]);assert.equal(mine().scoreReturns.at(-1).recipientName,'跨部门评分人2');
 mutate(f.s,f.r2,'scoreMonthlyCollaboration',{id:f.id,values:vals(FORM_TEMPLATE.collaboration,7),comment:'重评',assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:f.a.monthlySubmission.id});
 mutate(f.s,f.admin,'publish',{id:f.id});assert.deepEqual(leaks(),[]);
 const pub=mine();assert.equal(pub.monthlyCollaborationEvaluations['跨部门评分人2'].values.c1,7,'scores remain visible');assert.equal(pub.monthlyCollaborationEvaluations['跨部门评分人2'].actorId,'跨部门评分人2');
 // Reviewers, HRBP and managers still see real identities.
 assert.deepEqual(view(f.s,f.h,false).assessments.find(a=>a.id===f.id).collaborationReviewerIds,['e2','r2']);
 mutate(f.s,f.admin,'archive',{id:f.id});const ar=f.s.archives.at(-1),env=await adapters(resolve('work/mask-'+crypto.randomUUID()));
 try{const row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,f.s);const get=async user=>{const j=await (await api(new Request('https://test.local/api/archive/'+ar.id),env,{key:'company',userId:user,demo:false})).json();return JSON.stringify(j);};
  const own=await get('e');for(const k of ['"e2"','"r2"','reviewer:e2','钱评审','孙评审']){const i=own.indexOf(k);assert(i<0,'archive leaks '+k+' @ '+own.slice(Math.max(0,i-150),i+30));}assert(own.includes('跨部门评分人1'));
  assert((await get('h')).includes('"collaborationReviewerIds":["e2","r2"]'));}finally{env.sql.close();}
});
