import {test} from 'node:test';
import assert from 'node:assert/strict';
import {confirmSetup} from './confirm-setup.mjs';
import {emptyState,mutate,view as project} from '../lib/performance.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {monthlyFormSource,monthlyFormEditSource} from '../lib/monthly-form.mjs';
import {noCross,formWeights,hasModuleExemptions} from '../lib/module-policy.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {effectiveOkr} from '../lib/external-okr.mjs';
import {sheetWaiting,managerSheetPending,sheetFilled} from '../lib/work-sheet.mjs';
import {assessmentSheet} from '../lib/assessment-sheet.mjs';
import {employeeTodo} from '../lib/employee-todos.mjs';
import {applyTaskLink} from '../lib/task-links.mjs';
import {sheetSources,copyPlan} from '../lib/sheet-sources.mjs';
import {taskScoreTable} from '../local/task-score-table.mjs';

const LINK='https://demo.feishu.cn/base/LdXbbbMZfafzQLsFoArcRBvfnjd?table=tblZaW9PUET9cELA';
function fixture(month='2026-12'){
 const s=emptyState();s.assessmentScope='hrbp_okr';s.qualitySelfReviewEnabled=true;
 const person=(id,name,roles=[],extra={})=>({id,name,dept:'A部',roles,active:true,...extra});
 s.people=[person('e1','张三',[],{managerId:'m',hrbpId:'h',coHrbpIds:['h2']}),person('e2','李四',[],{managerId:'m',hrbpId:'h'}),person('e3','王五',[],{managerId:'m',hrbpId:'h3'}),person('m','主管',['manager']),person('h','HRBP甲',['hrbp']),person('h2','HRBP乙',['hrbp']),person('h3','HRBP丙',['hrbp']),person('r1','评分一'),person('r2','评分二'),person('admin','管理员',['admin'])];
 const P=id=>s.people.find(p=>p.id===id);mutate(s,P('admin'),'openCycle',{month});mutate(s,P('admin'),'saveFormRule',{name:'规则',approvalReference:'测试批准',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 const c=s.cycles[0];mutate(s,P('admin'),'bindRule',{cycleId:c.id,ruleId:s.rules[0].id});
 // 保存会替换考核单对象，测试中始终读取最新的一份。
 const find=(id,cycleId)=>s.assessments.find(a=>a.employeeId===id&&a.cycleId===cycleId),A=(id,cycleId=c.id)=>new Proxy({},{get:(_,k)=>find(id,cycleId)[k],set:(_,k,v)=>{find(id,cycleId)[k]=v;return true;}});return {s,c,P,A};
}
const plan=(over={})=>({title:'上线客服系统',weight:100,standard:'全部功能可用',due:'12月20日前',result:'',finishedAt:'',selfTimeliness:null,selfQuality:null,selfNote:'',source:'',managerTimeliness:null,managerQuality:null,managerComment:'',...over});
const done={result:'已上线',finishedAt:'12月18日',selfTimeliness:8,selfQuality:8,selfNote:''};
const keys=list=>Object.fromEntries(list.map(i=>[i.key,8]));
function submitSelf(s,P,a){confirmSetup(s,a.id);const u=P(a.employeeId);mutate(s,u,'submitMonthlyForm',{id:a.id,kind:'employee',source:monthlyFormSource(s,a,'employee'),editSource:monthlyFormEditSource(s,a,'employee',u.id),form:{tasks:[],qualitySelfValues:keys(FORM_TEMPLATE.quality),cases:Object.fromEntries(FORM_TEMPLATE.quality.map(i=>[i.key,'当月事例']))}});}
const savePlan=(s,P,a,rows=[plan()],u='h')=>mutate(s,P(u),'saveWorkSheet',{id:a.id,kind:'hrbp',version:a.workSheet?.version||0,rows});
const fill=(s,P,a,over={})=>confirmSetup(s,a.id)||mutate(s,P(a.employeeId),'saveWorkSheet',{id:a.id,kind:'employee',version:a.workSheet.version,rows:a.workSheet.rows.map(r=>({...r,...done,...over}))});

test('不配置跨部门：权重并入工作任务，照常合成总分；重新配置后恢复',()=>{
 const {s,P,A}=fixture(),a=A('e1'),w=FORM_TEMPLATE.referenceWeights;
 mutate(s,P('h'),'setCrossReview',{ids:[a.id],enabled:false});
 assert(noCross(a));assert.equal(hasModuleExemptions(a),false);const fw=formWeights(a,w);assert.equal(fw.okr,w.okr+w.collaboration);assert.equal(fw.collaboration,0);
 mutate(s,P('h'),'setDirectScore',{id:a.id,source:hrbpOkrSource(s,a),score:90});
 a.qualityEvaluations={manager:{values:keys(FORM_TEMPLATE.quality)},hrbp:{values:keys(FORM_TEMPLATE.quality)}};
 const x=formPreview(s,a,s.rules[0]);assert.equal(x.work,90);assert.equal(x.finalScore,90*w.work/100+80*w.quality/100);assert(!x.blockers.some(m=>/跨部门/.test(m)));
 mutate(s,P('h'),'setCrossReview',{ids:[a.id],enabled:true});assert.equal(noCross(a),false);assert(formPreview(s,a,s.rules[0]).blockers.some(m=>/跨部门/.test(m)));
});
test('不配置跨部门：导出和考核表不出现跨部门；指定评分人时说明原因',()=>{
 const {s,P,A}=fixture(),a=A('e1');mutate(s,P('h'),'setCrossReview',{ids:[a.id],enabled:false});
 assert.throws(()=>mutate(s,P('h'),'assignMonthlyCollaboration',{assessmentIds:[a.id],reviewerIds:['r1','r2']}),/不配置跨部门评分/);
 const text=JSON.stringify(assessmentSheet(s,P('h'),a.id).sheets.map(x=>x.title||x[0]||x.name));assert(!/跨部门/.test(text),text);
});
test('选择沿用到以后的月份；季度考核不能取消跨部门；别的HRBP、员工和上级不能设置',()=>{
 const {s,P,A}=fixture(),a=A('e1');mutate(s,P('h2'),'setCrossReview',{ids:[a.id],enabled:false});
 mutate(s,P('admin'),'openCycle',{month:'2027-01'});const c2=s.cycles.find(c=>c.month==='2027-01');assert(noCross(A('e1',c2.id)));assert(!noCross(A('e2',c2.id)));
 mutate(s,P('h'),'setCrossReview',{ids:[a.id],enabled:true});assert(!noCross(A('e1',c2.id)));
 for(const u of ['h3','m','e1'])assert.throws(()=>mutate(s,P(u),'setCrossReview',{ids:[a.id],enabled:false}),/仅管理员|不能调整本人/);
 A('e2').kind='quarter';assert.throws(()=>mutate(s,P('h'),'setCrossReview',{ids:[A('e2').id],enabled:false}),/季度考核/);
 A('e2').noCross=true;assert.equal(noCross(A('e2')),false);
});
test('11月及以前不能设置跨部门',()=>{const {s,P,A}=fixture('2026-11');assert.throws(()=>mutate(s,P('h'),'setCrossReview',{ids:[A('e1').id],enabled:false}),/2026年12月起/);});
test('HRBP先设任务，员工补齐后才能提交，之后上级才能评分',()=>{
 const {s,P,A}=fixture(),a=A('e1');savePlan(s,P,a);
 assert(sheetWaiting(a));assert.equal(managerSheetPending(a),false);assert.equal(employeeTodo(a,[],P('e1')).stage,'work_sheet');assert.throws(()=>submitSelf(s,P,a),/工作任务考核表/);
 assert.throws(()=>mutate(s,P('m'),'scoreWorkSheet',{id:a.id,version:a.workSheet.version,rows:[{id:a.workSheet.rows[0].id,timeliness:8,quality:8,comment:''}]}),/员工填写|提交/);
 assert.throws(()=>fill(s,P,a,{result:''}),/完成情况/);assert.throws(()=>fill(s,P,a,{selfQuality:9.5}),/自评说明/);
 for(const over of [{title:'改名'},{weight:50},{standard:'降低要求'},{due:'随便'}])assert.throws(()=>fill(s,P,a,over),/不能再改/);fill(s,P,a);
 assert.deepEqual([a.workSheet.rows[0].title,a.workSheet.rows[0].weight,a.workSheet.rows[0].standard,a.workSheet.rows[0].due],['上线客服系统',100,'全部功能可用','12月20日前']);assert(sheetFilled(a.workSheet));
 submitSelf(s,P,a);assert(managerSheetPending(a));
 mutate(s,P('m'),'scoreWorkSheet',{id:a.id,version:a.workSheet.version,rows:[{id:a.workSheet.rows[0].id,timeliness:8,quality:9,comment:'资料齐全'}]});assert.equal(effectiveOkr(a).score,85);
});
test('HRBP必须填齐任务、权重、标准、时效；重新保存任务时保留员工已填内容',()=>{
 const {s,P,A}=fixture(),a=A('e1');
 for(const k of ['title','standard','due'])assert.throws(()=>savePlan(s,P,a,[plan({[k]:''})]));assert.throws(()=>savePlan(s,P,a,[plan({weight:60})]),/100/);
 savePlan(s,P,a);fill(s,P,a);mutate(s,P('h'),'importWorkSheets',{cycleId:a.cycleId,items:[{id:a.id,version:a.workSheet.version,rows:[plan({due:'12月25日前'})]}]});
 assert.equal(a.workSheet.rows[0].due,'12月25日前');assert.equal(a.workSheet.rows[0].result,'已上线');
});
test('提交后才下发任务，员工仍可补填',()=>{const {s,P,A}=fixture(),a=A('e1');submitSelf(s,P,a);savePlan(s,P,a);assert.equal(employeeTodo(a,[],P('e1')).stage,'work_sheet');fill(s,P,a);assert(managerSheetPending(a));assert.throws(()=>fill(s,P,a),/提交/);});
test('改为直接填分：一次完成，考核表进历史；共同HRBP的分数有效',()=>{
 const {s,P,A}=fixture(),a=A('e1');savePlan(s,P,a);const old=hrbpOkrSource(s,a);
 assert.throws(()=>mutate(s,P('h'),'setDirectScore',{id:a.id,source:old,score:120}));assert(a.workSheet);
 mutate(s,P('h2'),'setDirectScore',{id:a.id,source:old,score:88});assert(!a.workSheet);assert(a.workSheetHistory?.length);assert.equal(effectiveOkr(a).score,88);
 assert.throws(()=>mutate(s,P('h'),'setDirectScore',{id:a.id,source:old,score:70}),/刚被更新/);assert.throws(()=>mutate(s,P('h3'),'setDirectScore',{id:a.id,source:hrbpOkrSource(s,a),score:70}),/不是你负责/);
});
const snap=(names,rows)=>({fields:names.map((name,i)=>({id:'f'+i,name,type:'text'})),records:rows.map((r,n)=>({record_id:'rec'+n,fields:Object.fromEntries(r.map((v,i)=>['f'+i,v]))}))});
const SHEET=['员工ID','姓名','考核月份','任务事项','权重','交付标准要求','交付时效要求'];
test('多维表联动：表格变化才更新，手工改过的、上级已评的不覆盖，员工已填保留',()=>{
 const {s,c,P,A}=fixture(),a=A('e1'),b=A('e2'),rows=(due='12-20',t='任务甲')=>[['e1','张三','2026-12',t,'100%','标准',due],['e2','李四','2026-12','任务乙','100%','标准',due],['e3','王五','2026-12','别人的','100%','标准',due]];
 const clean=r=>{const {id,...x}=r;return x;};
 mutate(s,P('h'),'importWorkSheets',{cycleId:c.id,from:'bitable',link:LINK,keepLink:true,items:[a,b].map((x,i)=>({id:x.id,version:0,rows:[plan({title:i?'任务乙':'任务甲',standard:'标准',due:'12-20'})]}))});
 const l=s.taskLinks[0];assert.equal(s.taskLinks.length,1);assert.equal(a.workSheet.linkId,l.id);
 const v=a.workSheet.version;let r=applyTaskLink(s,l.id,{snapshot:snap(SHEET,rows())},mutate);assert.equal(r.error,'');assert.equal(r.changed,false);assert.equal(a.workSheet.version,v);
 fill(s,P,a);assert.equal(a.workSheet.linkId,l.id);savePlan(s,P,b,[plan({title:'手工改过'})]);
 r=applyTaskLink(s,l.id,{snapshot:snap(SHEET,rows('12-28'))},mutate);assert.equal(r.updated,1);assert.equal(a.workSheet.rows[0].due,'12-28');assert.equal(a.workSheet.rows[0].result,'已上线');assert.equal(b.workSheet.rows[0].title,'手工改过');assert(!A('e3').workSheet);
 submitSelf(s,P,a);mutate(s,P('m'),'scoreWorkSheet',{id:a.id,version:a.workSheet.version,rows:[{id:a.workSheet.rows[0].id,timeliness:8,quality:8,comment:''}]});
 r=applyTaskLink(s,l.id,{snapshot:snap(SHEET,rows('12-31'))},mutate);assert.equal(r.updated,0);assert.equal(a.workSheet.rows[0].due,'12-28');
 r=applyTaskLink(s,l.id,{error:new Error('x')},mutate);assert(r.changed);assert.match(s.taskLinks[0].error,/稍后自动重试/);assert.equal(applyTaskLink(s,l.id,{error:new Error('x')},mutate).changed,false);
 const seen=project(s,P('h3'),false);assert.equal(seen.taskLinks.length,0);assert.equal(project(s,P('h'),false).taskLinks.length,1);
 assert.throws(()=>mutate(s,P('h3'),'removeTaskLink',{id:l.id}),/仅设置人/);mutate(s,P('h'),'removeTaskLink',{id:l.id});assert.equal(s.taskLinks.length,0);assert(a.workSheet);
});
test('多维表联动任务得分：定时器每15分钟读取一次并写回',async()=>{
 const {s,c,P,A}=fixture(),a=A('e1');mutate(s,P('h'),'importHrbpOkr',{cycleId:c.id,from:'bitable',link:LINK,keepLink:true,scale:'100',items:[{id:a.id,score:80,comment:''}]});
 let t=1e9,score='91',reads=0,saves=0,state=s;
 const client={readReview:async()=>{throw Error('unused')}};const service=taskScoreTable({client,now:()=>t});
 service.tick;const l=s.taskLinks[0],r=applyTaskLink(s,l.id,{snapshot:snap(['员工ID','姓名','考核月份','工作任务得分'],[['e1','张三','2026-12',score]])},mutate);
 assert.equal(r.updated,1);assert.equal(effectiveOkr(a).score,91);assert.equal(a.hrbpOkrEvaluation.linkId,l.id);
 const io={load:async()=>{reads++;return {revision:1,state:structuredClone(state)};},save:async(_,x)=>{saves++;state=x;},mutate};
 const first=await service.tick(io);assert.equal(first.failed,1);assert.equal(saves,1);const n=reads;await service.tick(io);assert.equal(reads,n+1);t+=16*60000;await service.tick(io);assert.equal(saves,1);
});
test('考评表设置一次保存：跨部门、考核表、直接填分一起生效；有一项不通过则都不保存',()=>{
 const {s,P,A}=fixture(),a=A('e1'),send=(b,u='h')=>mutate(s,P(u),'saveFormSetup',{id:a.id,...b});
 send({cross:false,sheet:{version:0,rows:[plan()]},extra:{expected:null,rules:[{kind:'plus',effect:'points',max:3,name:'合理化建议',text:'被采纳'}]}});assert(noCross(A('e1')));assert.equal(a.workSheet.rows.length,1);assert.equal(a.extraAdjustRules.rules.length,1);
 const before=JSON.stringify(s);assert.throws(()=>send({cross:true,sheet:{version:a.workSheet.version,rows:[plan({weight:60})]}}),/100/);assert.throws(()=>send({cross:true,sheet:{version:0,rows:[plan()]}}),/刚被更新/);assert.throws(()=>send({cross:true,direct:{source:'旧'}}),/刚被更新/);assert.throws(()=>send({}),/没有需要保存/);assert.throws(()=>send({cross:true},'m'),/HRBP/);assert.equal(JSON.stringify(s),before);
 send({cross:true,direct:{source:hrbpOkrSource(s,a)}});assert(!noCross(A('e1')));assert(!a.workSheet);assert.equal(a.directScore.byName,'HRBP甲');assert.equal(a.workSheetHistory.length,1);
});
test('引用考核表：本人上周期、本期同岗位、上周期同岗位；只带任务内容，只能引用自己能查看的考核单',()=>{
 const {s,c,P,A}=fixture();for(const id of ['e1','e2','e3'])P(id).position='客服专员';for(const a of s.assessments)a.position=P(a.employeeId).position||'';
 savePlan(s,P,A('e1'),[plan({title:'十二月任务',source:'内部链接'})]);fill(s,P,A('e1'));savePlan(s,P,A('e2'),[plan({title:'李四的任务'})]);savePlan(s,P,A('e3'),[plan({title:'别的HRBP的任务'})],'h3');
 mutate(s,P('admin'),'openCycle',{month:'2027-01'});const c2=s.cycles.find(x=>x.month==='2027-01'),now=id=>A(id,c2.id);savePlan(s,P,now('e2'),[plan({title:'一月任务'})]);
 const see=(u,id)=>{const d=project(s,P(u),false);return sheetSources(d,d.assessments.find(a=>a.employeeId===id&&a.cycleId===c2.id));},names=l=>l.map(x=>x.name+x.cycle.month+x.sheet.rows[0].title);
 const x=see('h','e1');assert.equal(x.position,'客服专员');assert.deepEqual(names(x.own),['张三2026-12十二月任务']);assert.deepEqual(names(x.peers),['李四2027-01一月任务']);assert.deepEqual(names(x.past),['李四2026-12李四的任务']);
 const [row]=copyPlan(x.own[0].sheet);assert.deepEqual(row,{title:'十二月任务',weight:100,standard:'全部功能可用',due:'12月20日前'});savePlan(s,P,now('e1'),[plan(row)]);assert.equal(now('e1').workSheet.rows[0].title,'十二月任务');assert.equal(now('e1').workSheet.rows[0].result,'');
 P('e2').position='设计师';const z=see('h','e1');assert.deepEqual([z.peers.length,z.past.length],[0,1]);
 P('e1').position='';now('e1').position='';const y=see('h','e1');assert.equal(y.position,'');assert.equal(y.own.length,1);assert.deepEqual([y.peers.length,y.past.length],[0,0]);
 const k=copyPlan({rows:[{id:'w1',type:'kpi',title:'准时率',weight:100,goal:'95%',standard:'标准',due:'月底',criteria:'每低1%扣1分',result:'96%',selfScore:9,managerScore:9,source:'评分说明',extra:[['备注','x']]}]})[0];assert.deepEqual(Object.keys(k).sort(),['criteria','due','goal','standard','title','type','weight']);
});
test('多维表联动按单个员工：表里的其他人不会带入；停止一人不影响另一人，停止后上级可以修改',()=>{
 const {s,c,P,A}=fixture(),a=A('e1'),b=A('e2'),table=due=>snap(SHEET,[['e1','张三','2026-12','任务甲','100%','标准',due],['e2','李四','2026-12','任务乙','100%','标准',due]]),put=(x,title)=>mutate(s,P('h'),'importWorkSheets',{cycleId:c.id,from:'bitable',link:LINK,keepLink:true,items:[{id:x.id,version:0,rows:[plan({title,standard:'标准',due:'12-20'})]}]});
 put(a,'任务甲');const id=s.taskLinks[0].id;let r=applyTaskLink(s,id,{snapshot:table('12-25')},mutate);assert.equal(r.updated,1);assert.equal(a.workSheet.rows[0].due,'12-25');assert(!b.workSheet);
 put(b,'任务乙');assert.equal(s.taskLinks.length,1);assert.deepEqual(s.taskLinks[0].formIds,[a.id,b.id]);
 mutate(s,P('h'),'removeTaskLink',{id,formId:a.id});assert.equal(a.workSheet.linkId,undefined);assert.equal(b.workSheet.linkId,id);assert.throws(()=>mutate(s,P('h'),'removeTaskLink',{id,formId:a.id}),/已停止/);
 r=applyTaskLink(s,id,{snapshot:table('12-30')},mutate);assert.equal(r.updated,1);assert.equal(a.workSheet.rows[0].due,'12-25');assert.equal(b.workSheet.rows[0].due,'12-30');
 mutate(s,P('m'),'saveWorkSheet',{id:a.id,kind:'manager',version:a.workSheet.version,rows:[plan({title:'上级修改'})]});assert.equal(a.workSheet.rows[0].title,'上级修改');mutate(s,P('h'),'removeTaskLink',{id,formId:b.id});assert.equal(s.taskLinks.length,0);
});
test('名单里选择录入方式和指标类型：只记住选择；选直接填分和选考核表可以互换；已有内容的要在设置里更换',()=>{
 const {s,c,P,A}=fixture(),a=A('e1'),pick=(b,u='h')=>mutate(s,P(u),'setFormPlan',{id:a.id,...b}),row=()=>project(s,P('h'),false).roster.find(r=>r.assessmentId===a.id).setup;
 assert.deepEqual([row().way,row().type,row().problem],['','','还没有设置工作任务']);pick({type:'kpi'});pick({way:'excel'});assert.deepEqual([row().way,row().type],['excel','kpi']);assert(!a.workSheet);assert.equal(row().problem,'还没有导入考核表');
 mutate(s,P('h'),'setDirectScore',{ids:[a.id]});assert.equal(row().way,'direct');assert.equal(row().problem,null);pick({way:'online'});assert.equal(a.directScore,undefined);assert.equal(row().way,'online');
 for(const u of ['h3','m','e1'])assert.throws(()=>pick({way:'excel'},u),/不是你负责/);assert.throws(()=>pick({way:'direct'}),/录入方式/);assert.throws(()=>pick({way:'other'}),/录入方式/);assert.throws(()=>pick({type:'constructor'}),/指标类型/);assert.throws(()=>pick({}),/没有需要/);
 mutate(s,P('h'),'saveFormSetup',{id:a.id,sheet:{version:0,rows:[plan()],way:'excel'}});assert.equal(row().way,'excel');assert.equal(row().type,'okr');assert.throws(()=>pick({type:'kpi'}),/已设置工作任务/);assert.throws(()=>pick({way:'online'}),/已设置工作任务/);
});
test('维护确认：按人员或按部门提交；设置有修改要重新确认，员工填写和评分不算修改；整批一起校验',()=>{
 const {s,c,P,A}=fixture(),a=A('e1'),b=A('e2'),row=id=>project(s,P('admin'),false).roster.find(r=>r.assessmentId===id).setup,send=(ids,u='h',key)=>mutate(s,P(u),'confirmForms',{items:ids.map(id=>({id,key:key||row(id).key}))});
 savePlan(s,P,a);assert.throws(()=>send([a.id,b.id]),/李四：还没有设置工作任务/);assert.equal(row(a.id).state,'none');
 mutate(s,P('h'),'setDirectScore',{ids:[b.id]});send([a.id,b.id]);assert.deepEqual([row(a.id).state,row(b.id).state,row(a.id).byName],['confirmed','confirmed','HRBP甲']);
 assert(s.audit.some(e=>e.action==='confirmForms'));
 fill(s,P,a);submitSelf(s,P,a);assert.equal(row(a.id).state,'confirmed');mutate(s,P('h'),'setDirectScore',{id:b.id,source:hrbpOkrSource(s,s.assessments.find(x=>x.id===b.id)),score:88});assert.equal(row(b.id).state,'confirmed');
 mutate(s,P('h'),'setCrossReview',{ids:[a.id],enabled:false});assert.equal(row(a.id).state,'changed');send([a.id],'h2');assert.equal(row(a.id).byName,'HRBP乙');
 const old=row(a.id).key;mutate(s,P('h'),'saveExtraRules',{id:a.id,expected:null,rules:[{kind:'plus',effect:'points',max:3,name:'额外',text:'说明'}]});assert.equal(row(a.id).state,'changed');assert.throws(()=>send([a.id],'h',old),/刚被修改/);send([a.id],'admin');assert.equal(row(a.id).state,'confirmed');
 for(const u of ['h3','m','e1'])assert.throws(()=>send([a.id],u),/仅管理员|不能确认本人/);assert.throws(()=>send([a.id,a.id]),/请选择/);
 for(const u of ['e1','h','m']){const x=project(s,P(u),false).assessments.find(x=>x.id===a.id);assert.equal(x.formConfirm,undefined);}
 const early=fixture('2026-11');assert.equal(project(early.s,early.P('h'),false).roster.find(r=>r.assessmentId===early.A('e1').id).setup,undefined);assert.throws(()=>mutate(early.s,early.P('h'),'confirmForms',{items:[{id:early.A('e1').id,key:'x'}]}),/2026年12月/);
});
