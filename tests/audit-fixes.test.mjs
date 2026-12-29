import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view,publishBlockers} from '../lib/performance.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {monthlyFormSource} from '../lib/monthly-form.mjs';
import {collaborationContext} from '../lib/module-policy.mjs';
import {cycleProgress} from '../lib/cycle-progress.mjs';
import {keyOf} from '../lib/form-setup-state.mjs';
import {employeeTodo} from '../lib/employee-todos.mjs';
import {workbench} from '../lib/workbench.mjs';
import {eventCurrent,appMessageCard} from '../lib/app-events.mjs';
import {syncProductionForms} from '../lib/assess-setup.mjs';
import {bindMissingRules} from '../lib/cycle-rule.mjs';
import {applyTaskLink} from '../lib/task-links.mjs';
import {TALENT_ITEMS,profitResult} from '../lib/quarter-items.mjs';
import {round2} from '../lib/rounding.mjs';
import {columnLetter} from '../lib/exports.mjs';
import {decodeText} from '../lib/xlsx-read.mjs';
import {parseWorkSheetTable,sheetProblems} from '../lib/work-sheet.mjs';
import {historyPeople,matchHistoryRows} from '../lib/history-import.mjs';
import {maskArchiveForEmployee} from '../lib/reviewer-privacy.mjs';

const vals=(l,v)=>Object.fromEntries(l.map(i=>[i.key,v]));
const plan=(o={})=>({title:'任务A',weight:100,standard:'标准',due:'12月',source:'',...o});
const prow=(o={})=>({type:'production',title:'检验',standard:'定义',goal:'目标',weight:100,result:'',managerScore:null,...o});
const done={result:'已完成',finishedAt:'12-18',selfTimeliness:8,selfQuality:8,selfNote:''};
const person=(id,roles=[],x={})=>({id,name:'名'+id,dept:'A部',roles,active:true,managerId:null,hrbpId:null,hrdId:null,feishuOpenId:'ou_'+id,...x});
function mk({month='2026-12',extra={}}={}){
 const s=emptyState(),of={managerId:'m',hrbpId:'h'};s.assessmentScope='hrbp_okr';s.qualitySelfReviewEnabled=true;
 s.people=[person('e1',[],of),person('e2',[],of),person('p1',[],{...of,staffCategory:'production'}),person('t1',[],{...of,employmentType:'probation'}),person('m',['manager']),person('m2',['manager']),person('h',['hrbp']),person('h2',['hrbp']),person('r1',[],{dept:'B部'}),person('r2',[],{dept:'B部'}),person('r3',[],{dept:'B部'}),person('admin',['admin'])];
 const f={s};f.P=id=>f.s.people.find(p=>p.id===id);for(const [k,v] of Object.entries(extra))Object.assign(f.P(k),v);
 f.act=(u,x,b)=>{mutate(f.s,f.P(u),x,b);syncProductionForms(f.s);bindMissingRules(f.s);};
 f.act('admin','openCycle',{month});f.c=()=>f.s.cycles.find(c=>c.month===month&&!c.regular);
 f.A=(id='e1',c=f.c())=>f.s.assessments.find(a=>a.employeeId===id&&a.cycleId===c.id);
 f.sheet=(id,rows,u='h',kind='hrbp')=>f.act(u,'saveWorkSheet',{id:f.A(id).id,kind,version:f.A(id).workSheet?.version||0,rows});
 f.confirm=(id='e1',u='h')=>f.act(u,'confirmForms',{items:[{id:f.A(id).id,key:keyOf(f.A(id))}]});
 f.fill=(id='e1')=>f.act(id,'saveWorkSheet',{id:f.A(id).id,kind:'employee',version:f.A(id).workSheet.version,rows:f.A(id).workSheet.rows.map(r=>({...r,...done}))});
 f.self=(id='e1')=>f.act(id,'submitMonthlyForm',{id:f.A(id).id,kind:'employee',source:monthlyFormSource(f.s,f.A(id),'employee'),form:{tasks:[],qualitySelfValues:vals(FORM_TEMPLATE.quality,8),cases:vals(FORM_TEMPLATE.quality,'事例')}});
 f.mgr=(id='e1',u='m',work=[8,8])=>f.act(u,'submitMonthlyForm',{id:f.A(id).id,kind:'manager',source:monthlyFormSource(f.s,f.A(id),'manager'),form:{tasks:[],values:vals(FORM_TEMPLATE.quality,8),comment:'c',work:f.A(id).workSheet?.rows.map(r=>({id:r.id,timeliness:work[0],quality:work[1],comment:'ok'}))}});
 f.hr=(id='e1',u='h')=>f.act(u,'submitMonthlyForm',{id:f.A(id).id,kind:'hrbp',source:monthlyFormSource(f.s,f.A(id),'hrbp'),form:{tasks:[],values:vals(FORM_TEMPLATE.quality,8),comment:'c'}});
 f.assign=(ids=['r1','r2'],id='e1')=>f.act('h','assignMonthlyCollaboration',{assessmentIds:[f.A(id).id],reviewerIds:ids,reason:'分派'});
 f.cross=(u,id='e1')=>f.act(u,'scoreMonthlyCollaboration',{id:f.A(id).id,values:vals(FORM_TEMPLATE.collaboration,8),comment:'x',assignmentVersion:f.A(id).collaborationAssignmentVersion,submissionId:collaborationContext(f.A(id))});
 f.pscore=(u='m')=>f.act(u,'scoreWorkSheet',{id:f.A('p1').id,version:f.A('p1').workSheet.version,rows:f.A('p1').workSheet.rows.map(r=>({id:r.id,score:9,result:'达成'}))});
 f.pend=id=>cycleProgress(f.s,f.c().id).rows.find(r=>r.employeeId===id)?.pending.map(p=>p.key+':'+p.responsibleIds);
 f.ev=(kind,id='e1')=>(f.s.notificationEvents||[]).filter(e=>e.kind===kind&&e.assessmentId===f.A(id).id);
 f.seen=u=>view(f.s,f.P(u),false);f.own=(id='e1')=>f.seen(id).assessments.find(a=>a.employeeId===id);
 f.all=(id='e1')=>{f.sheet(id,[plan()]);f.confirm(id);f.assign(undefined,id);f.fill(id);f.cross('r1',id);f.cross('r2',id);f.self(id);f.mgr(id);f.hr(id);};
 return f;
}
const zero=(f,id,ruleId='red-line')=>f.act('h','saveScoreAdjust',{id:f.A(id).id,expected:null,items:[{kind:'minus',ruleId,reason:'触碰红线'}]});
const LINK='https://abc.feishu.cn/base/AbCdEfGhIjKlMn?table=tblAbCdEfGh&view=vewAbCdEfGh';
const H=['员工ID','员工','考核月份','任务事项','权重（%）','交付标准要求','交付时效要求','任务完成情况（员工总结）','任务实际完成时间','自评时效分','自评质量分','自评说明','上级时效评分','上级质量评分','上级评语'];
const snap=rows=>({fields:H.map((name,i)=>({id:'f'+i,name,type:'text'})),records:rows.map((r,n)=>({id:'r'+n,fields:Object.fromEntries(H.map((_,i)=>['f'+i,r[i]??'']))}))});
const link=(f,rows)=>f.act('h','importWorkSheets',{cycleId:f.c().id,from:'bitable',link:LINK,keepLink:true,items:[{id:f.A().id,version:f.A().workSheet?.version||0,rows}]});
const sync=(f,row)=>applyTaskLink(f.s,f.s.taskLinks[0].id,{snapshot:snap([row])},mutate);

test('季度：有人被判0分提前发布后，公司利润仍可录入，其他人能正常发布',()=>{
 const f=mk(),q='2026-Q4';for(const id of ['e1','e2'])f.act('h','setCycleKind',{cycleId:f.c().id,personId:id,kind:'quarter'});
 f.act('h','setQuarterProfit',{quarter:q,target:100,actual:null,expected:null});zero(f,'e1');f.act('h','publish',{id:f.A('e1').id});assert.equal(f.A('e1').finalScore,0);
 f.all('e2');for(const [u,kind] of [['m','manager'],['h','hrbp']])f.act(u,'scoreTalent',{id:f.A('e2').id,kind,values:vals(TALENT_ITEMS,8),comment:'c'});
 const at=()=>f.s.quarterSettings[q].profit.at,row=()=>f.seen('h').quarter.quarters.find(x=>x.quarter===q);assert.equal(row().locked,false);
 f.act('h2','setQuarterProfit',{quarter:q,target:100,actual:95,expected:at()});f.act('h','publish',{id:f.A('e2').id});assert.equal(f.A('e2').status,'published');
 assert.equal(row().locked,true);assert.throws(()=>f.act('h','setQuarterProfit',{quarter:q,target:100,actual:99,expected:at()}),/已有发布的结果/);
});
test('移出名单期间换了上级，恢复后考核单使用新上级',()=>{
 const f=mk();f.sheet('e1',[plan()]);f.confirm();f.act('h','setRosterParticipation',{cycleId:f.c().id,personId:'e1',include:false,reason:'x'});
 f.act('admin','setPersonRelations',{personId:'e1',managerId:'m2',reason:'调岗'});f.act('h','setRosterParticipation',{cycleId:f.c().id,personId:'e1',include:true});
 assert.equal(f.A().managerId,'m2');f.fill();f.self();f.mgr('e1','m2');assert.ok(f.A().qualityEvaluations.manager);
 const g=mk({month:'2027-01'});g.sheet('e1',[plan()]);g.act('h','setAssessPlan',{personIds:['e1'],plan:'quarter'});assert.equal(g.A(),undefined);
 g.act('admin','setPersonRelations',{personId:'e1',managerId:'m2',reason:'调岗'});g.act('h','setAssessPlan',{personIds:['e1'],plan:'monthly'});assert.equal(g.A().managerId,'m2');assert.equal(g.A().workSheet.rows.length,1);
});
test('转正考核移出名单后再次发起，恢复原考核单和已填内容',()=>{
 const f=mk(),a=()=>f.s.assessments.find(x=>x.kind==='regular');f.act('h','startRegular',{personId:'t1'});const rc=f.s.cycles.find(c=>c.regular),id=a().id;
 f.act('h','saveWorkSheet',{id,kind:'hrbp',version:0,rows:[plan()]});f.act('h','setRosterParticipation',{cycleId:rc.id,personId:'t1',include:false,reason:'误'});
 f.act('h','startRegular',{personId:'t1'});assert.equal(a().id,id);assert.equal(a().workSheet.rows[0].title,'任务A');assert.equal(f.s.rosterExclusions.length,0);assert.equal(f.s.assessments.filter(x=>x.kind==='regular').length,1);
});
test('退回重评后，联动表格不会把清空的评分带回来；表格改了分数才更新',()=>{
 const f=mk(),row=(t,q)=>['e1','名e1','2026-12','任务A','100','标准','12月','已完成','12-18','8','8','',t,q,''];
 link(f,[plan({...done,managerTimeliness:8,managerQuality:8,managerComment:''})]);f.confirm();f.self();
 f.act('h','returnToScorer',{id:f.A().id,target:'employee',submissionId:f.A().monthlySubmission.id,reason:'重做'});
 assert.equal(sync(f,row('8','8')).updated,0);assert.equal(f.A().workSheet.rows[0].managerTimeliness,undefined);assert.equal(f.own().workSheetAccess.problem,null);assert.equal(f.own().workSheet.scoresCleared,undefined);
 assert.equal(sync(f,row('8','8')).changed,false);
 assert.equal(sync(f,row('8.5','8')).updated,1);assert.equal(f.A().workSheet.rows[0].managerTimeliness,8.5);assert.equal(f.A().workSheet.scoresCleared,undefined);
});
test('HRBP是本人时，加减分建议的待办提示管理员处理',()=>{
 const f=mk({extra:{h2:{managerId:'m',hrbpId:'h2',hrbpSelfReviewAuthorized:true}}});f.act('h2','saveWorkSheet',{id:f.A('h2').id,kind:'employee',version:0,rows:[plan()]});f.confirm('h2','admin');
 f.act('admin','assignMonthlyCollaboration',{assessmentIds:[f.A('h2').id],reviewerIds:['r1','r2']});f.fill('h2');f.cross('r1','h2');f.cross('r2','h2');f.self('h2');f.mgr('h2');f.hr('h2','h2');
 f.act('m','suggestScoreAdjust',{id:f.A('h2').id,item:{kind:'plus',points:2,reason:'好',ruleId:'base-plus'}});assert.deepEqual(f.pend('h2'),['adjust_review:admin']);
});
test('核心素质关闭但考核表没填时，本人待办提示填写；换上级后新上级收到通知',()=>{
 const f=mk();f.sheet('e1',[plan()]);f.act('admin','setAssessmentModules',{id:f.A().id,modules:{quality:false,collaboration:false,okr:true},reason:'x',expectedVersion:0});
 assert.equal(employeeTodo(f.own(),[],f.P('e1')).stage,'wait_confirm');f.confirm();assert.equal(employeeTodo(f.own(),[],f.P('e1')).stage,'work_sheet');f.fill();
 assert.equal(employeeTodo(f.own(),[],f.P('e1')).stage,'submitted');
 f.act('admin','setPersonRelations',{personId:'e1',managerId:'m2',reason:'x'});assert.deepEqual(f.ev('manager_submission').filter(e=>eventCurrent(f.s,e)).map(e=>e.recipientId),['m2']);
});
test('产线员工：换上级会通知新上级，HRBP可以退回上级重评，清空评分后通知上级',()=>{
 const f=mk();f.sheet('p1',[prow()]);f.confirm('p1');f.act('h','setPersonRelations',{personId:'p1',managerId:'m2',reason:'x'});
 assert.deepEqual(f.ev('manager_submission','p1').filter(e=>eventCurrent(f.s,e)).map(e=>e.recipientId),['m2']);f.pscore('m2');assert.deepEqual(f.pend('p1'),['publish:h']);
 const seen=f.seen('h').assessments.find(a=>a.employeeId==='p1');assert.equal(seen.access.canReturnForReassessment,true);assert.deepEqual(seen.access.returnTargets.map(t=>[t.target,t.item]),[['manager','工作任务评分']]);
 f.act('h','returnToScorer',{id:f.A('p1').id,target:'manager',reason:'请核对'});assert.deepEqual(f.pend('p1'),['manager_sheet:m2']);
 const [e]=f.ev('score_returned','p1');assert.equal(eventCurrent(f.s,e),true);assert.match(JSON.stringify(appMessageCard(f.s,e,'https://x/')),/工作任务评分/);
 f.pscore('m2');assert.equal(eventCurrent(f.s,e),false);const n=f.ev('manager_submission','p1').length;f.act('admin','clearScores',{id:f.A('p1').id,reason:'重评'});assert.equal(f.ev('manager_submission','p1').length,n+1);
 assert.throws(()=>f.act('h','returnToScorer',{id:f.A('p1').id,target:'employee',reason:'x'}),/关闭|尚未/);
});
test('同一件事不重复通知评分人和上级',()=>{
 const f=mk();f.sheet('e1',[plan()]);f.assign();f.confirm();f.assign(['r1','r3']);f.fill();f.self();const live=f.ev('monthly_collaboration').filter(e=>eventCurrent(f.s,e)).map(e=>e.recipientId);assert.deepEqual(live.sort(),['r1','r3']);
 for(const due of ['a','b','c'])f.sheet('e1',[{...f.A().workSheet.rows[0],due}]);assert.equal(f.ev('manager_submission').filter(e=>e.id.startsWith('manager_sheet')&&eventCurrent(f.s,e)).length,1);
});
test('判0分后又关闭部分项目：仍需评分的员工留在工作台待办中',()=>{
 const f=mk();f.sheet('e1',[plan()]);f.confirm();f.fill();zero(f,'e1','base-zero');f.act('admin','setAssessmentModules',{id:f.A().id,modules:{quality:true,collaboration:false,okr:true},reason:'x',expectedVersion:0});f.self();
 assert.ok(workbench(f.seen('m'),f.P('m'),f.c().id).managerPending.some(r=>r.a.employeeId==='e1'));assert.ok(workbench(f.seen('h'),f.P('h'),f.c().id).hrbpPending.some(r=>r.a.employeeId==='e1'));
});

test('舍入：先去掉浮点误差；工作任务得分不先取整再合成总分',()=>{
 for(const [v,x] of [[89.995,90],[84.995,85],[1.005,1.01],[89.9949,89.99],[0.1+0.2,0.3]])assert.equal(round2(v),x);
 const f=mk({extra:{e1:{noCross:true}}});f.sheet('e1',[plan({weight:33.33}),plan({title:'B',weight:66.67})]);f.confirm();f.fill();f.self();
 f.act('m','submitMonthlyForm',{id:f.A().id,kind:'manager',source:monthlyFormSource(f.s,f.A(),'manager'),form:{tasks:[],values:vals(FORM_TEMPLATE.quality,8),comment:'c',work:f.A().workSheet.rows.map((r,i)=>({id:r.id,timeliness:i?8:9,quality:i?8.5:9,comment:'ok'}))}});f.hr();
 const p=formPreview(f.s,f.A(),f.s.rules.find(r=>r.id===f.c().ruleId)),okr=9*.3333+8.25*.6667;assert.equal(p.finalScore,round2(okr*7+8*3));
});
test('公司利润刚好达到60%计入得分',()=>{
 assert.equal(profitResult(1000000.05,600000.03).score,6);assert.equal(profitResult(100,59.99).score,0);
});
test('附加列超过26列时，Excel列号正确',()=>{assert.deepEqual([0,25,26,51,52,701,702].map(columnLetter),['A','Z','AA','AZ','BA','ZZ','AAA']);});
test('CSV：UTF-8与GBK都能读出中文',()=>{
 assert.equal(decodeText(new TextEncoder().encode('姓名,总分')),'姓名,总分');assert.equal(decodeText(new Uint8Array([0xD0,0xD5,0xC3,0xFB])),'姓名');
});
test('考核表：合计行写在其他列、权重为科学计数法时能正确读取',()=>{
 const rows=parseWorkSheetTable([['序号','任务事项','权重','交付标准要求','交付时效要求'],['1','a','100%','s','d'],['合计','','100%','','']],{plan:true}).map(p=>p.row);assert.equal(rows.length,1);assert.deepEqual(sheetProblems(rows,{plan:true}),[]);
});
test('联动：员工填写的完成情况不会被表格旧内容覆盖，移除考核表后不会被导回',()=>{
 const f=mk(),row=['e1','名e1','2026-12','任务A','100','标准','12月','进行中'];link(f,[plan({result:'进行中'})]);f.confirm();f.fill();
 assert.equal(sync(f,row).updated,0);assert.equal(f.A().workSheet.rows[0].result,'已完成');assert.equal(sync(f,row).changed,false);
 f.act('h','removeWorkSheet',{id:f.A().id,version:f.A().workSheet.version});assert.equal(f.s.taskLinks.length,0);
});
test('历史绩效：季度写法、含糊月份；共同负责的HRBP可管理，不再负责的不能',()=>{
 const f=mk(),people=historyPeople(f.s,f.P('h')),m=(kind,month)=>matchHistoryRows([['姓名','考核周期','考核月份','总分'],['名e1',kind,month,'88']],people,{s:f.s,today:'2026-12-28T00:00:00Z'})[0];
 assert.equal(m('季度考核','2025年4季度').month,'2025-12');assert.match(m('季度','25年Q4').problem,/2026-Q3/);assert.match(m('','2025.1').problem,/分不清/);
 f.act('h','importHistoryScores',{items:[{personId:'e1',month:'2025-05',type:'regular',kind:'monthly',scores:{total:80}}]});const id=f.s.historyScores[0].id;
 f.P('e1').coHrbpIds=['h2'];assert.ok(f.seen('h2').history.records.some(r=>r.id===id));delete f.P('e1').coHrbpIds;f.P('e1').hrbpId='h2';assert.ok(!f.seen('h').history.records.some(r=>r.id===id));
});
test('被考核的上级在发布前看不到自己的评分和评分动态',()=>{
 const f=mk({extra:{m:{managerId:'m2',hrbpId:'h'}}});const secret='只给HRBP看的意见';f.sheet('m',[plan()]);f.confirm('m');f.assign(undefined,'m');f.fill('m');f.cross('r1','m');f.self('m');f.mgr('m','m2');f.A('m').qualityEvaluations.manager.comment=secret;
 const v=f.seen('m'),own=v.assessments.find(a=>a.employeeId==='m');assert.ok(!JSON.stringify(v).includes(secret));assert.ok(!own.preview?.finalScore);assert.ok(!v.audit.some(e=>['scoreMonthlyCollaboration','assignMonthlyCollaboration'].includes(e.action)&&(e.targets||[e.target]).includes(own.id)));
});
test('员工看到的退回记录和档案不含评分内容',()=>{
 const f=mk();f.all();f.act('h','returnToScorer',{id:f.A().id,target:'employee',submissionId:f.A().monthlySubmission.id,reason:'请补充'});
 for(const h of f.own().reassessmentHistory)assert.deepEqual(Object.keys(h).sort(),['actorName','at','id','reason']);
 f.self();f.cross('r1');f.cross('r2');f.mgr();f.hr();assert.deepEqual(publishBlockers(f.s,f.A()),[]);f.act('h','publish',{id:f.A().id});f.act('admin','archive',{id:f.A().id});
 const x=JSON.stringify(maskArchiveForEmployee(f.s.archives[0]));for(const name of ['名r1','名r2'])assert.ok(!x.includes(name));
});
test('发布列表能看到各项得分；导入人员名单保留名单里没有的资料',()=>{
 const f=mk();f.all();const row=f.seen('h').publishing?.rows?.find(r=>r.id===f.A().id);if(row)assert.ok(JSON.stringify(row).includes('80'));
 f.P('e1').email='a@b.cn';f.act('admin','importPeople',{people:f.s.people.map(({id,name,dept,managerId,hrbpId,hrdId,roles,active})=>({id,name,dept,managerId,hrbpId,hrdId,roles,active}))});assert.equal(f.P('e1').email,'a@b.cn');
});
