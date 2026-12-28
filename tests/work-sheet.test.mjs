import {test} from 'node:test';
import assert from 'node:assert/strict';
import {confirmSetup,employeeSave} from './confirm-setup.mjs';
import {emptyState,demoState,mutate,view} from '../lib/performance.mjs';
import {enableHrbpOkr} from '../lib/assessment-scope.mjs';
import {enableQualitySelfReview} from '../lib/quality-self-review.mjs';
import {monthlyFormSource,monthlyFormValues} from '../lib/monthly-form.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {effectiveOkr} from '../lib/external-okr.mjs';
import {hrbpOkrSource} from '../lib/hrbp-okr-source.mjs';
import {cycleProgress} from '../lib/cycle-progress.mjs';
import {workbench} from '../lib/workbench.mjs';
import {assessmentSheet} from '../lib/assessment-sheet.mjs';
import {sheetsWorkbookBytes} from '../lib/exports.mjs';
import {readFirstSheet} from '../lib/xlsx-read.mjs';
import {parseWorkSheetTable,matchWorkSheets,workSheetForms,workSheetTemplate,workSheetTable,workSheetScore,fixPercentWeights,noteRequired,sheetFilled,normalizeSheet,WORK_SHEET_HEADERS} from '../lib/work-sheet.mjs';
const vals=(items,n)=>Object.fromEntries(items.map(i=>[i.key,n]));
const row=(x={})=>({title:'完成上新',weight:100,standard:'当月上新10款',due:'12月20日前',result:'上新12款',finishedAt:'12月18日',selfTimeliness:8,selfQuality:8,selfNote:'',source:'',...x});
const two=[row({title:'甲',weight:60}),row({title:'乙',weight:40})];
function fixture(month='2026-12'){const s=emptyState();s.people=demoState().people;const [e,m,h]=s.people;enableQualitySelfReview(s,monthlyFormSource);enableHrbpOkr(s,monthlyFormSource);mutate(s,h,'openCycle',{month});const c=s.cycles[0],id=s.assessments.find(a=>a.employeeId===e.id).id;mutate(s,h,'saveFormRule',{name:'测试规则',approvalReference:'沿用原表',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});mutate(s,h,'bindRule',{cycleId:c.id,ruleId:s.rules.at(-1).id});mutate(s,h,'confirmCalendar',{cycleId:c.id});return {s,e,m,h,c,id,r:s.rules.at(-1),get a(){return s.assessments.find(x=>x.id===id);}};}
const save=(f,u,kind,rows,version=f.a.workSheet?.version||0)=>kind==='employee'&&u===f.e?employeeSave(f.s,u,f.id,rows,version,mutate):mutate(f.s,u,'saveWorkSheet',{id:f.id,kind,version,rows});
const self=f=>confirmSetup(f.s,f.id)||mutate(f.s,f.e,'submitMonthlyForm',{id:f.id,kind:'employee',source:monthlyFormSource(f.s,f.a,'employee'),form:{tasks:[],qualitySelfValues:vals(FORM_TEMPLATE.quality,8),cases:vals(FORM_TEMPLATE.quality,'事例')}});
const manage=(f,work,q=8)=>mutate(f.s,f.m,'submitMonthlyForm',{id:f.id,kind:'manager',source:monthlyFormSource(f.s,f.a,'manager'),form:{...monthlyFormValues(f.s,f.a,'manager'),values:vals(FORM_TEMPLATE.quality,q),comment:'依据',...(work?{work:f.a.workSheet.rows.map((r,i)=>({id:r.id,timeliness:work[i][0],quality:work[i][1],comment:work[i][2]||''}))}:{})}});
const keys=f=>cycleProgress(f.s,f.c.id).rows.find(r=>r.id===f.id||r.assessmentId===f.id||r.name===f.e.name).pending.map(p=>p.key);

test('考核表从2026年12月起可用，11月仍只能由HRBP直接录分',()=>{const old=fixture('2026-11');assert.throws(()=>save(old,old.e,'employee',two),/2026年12月/);assert.equal(view(old.s,old.e,false).assessments[0].workSheetAccess,null);const f=fixture();save(f,f.e,'employee',two);assert.equal(f.a.workSheet.rows.length,2);assert.equal(view(f.s,f.e,false).assessments[0].workSheetAccess.kind,'employee');});
test('必填项、权重合计和说明规则逐条校验：9分及以上或小于7.5必须写说明，8.9分和7.5分不用',()=>{
 const f=fixture();for(const k of ['title','standard','due','result','finishedAt'])assert.throws(()=>save(f,f.e,'employee',[row({[k]:' '})]),/必填/);
 for(const k of ['selfTimeliness','selfQuality'])for(const v of [null,'8',-1,10.1,NaN])assert.throws(()=>save(f,f.e,'employee',[row({[k]:v})]),/0—10/);
 assert.throws(()=>save(f,f.e,'employee',[row({weight:90})]),/合计须为100%/);assert.throws(()=>save(f,f.e,'employee',[]),/1—100项/);
 for(const v of [9,9.1,10,7.4,0]){assert(noteRequired(v));assert.throws(()=>save(f,f.e,'employee',[row({selfQuality:v})]),/必须填写自评说明/);}
 for(const v of [8.9,7.5,8])assert(!noteRequired(v));
 save(f,f.e,'employee',[row({selfQuality:8.9,selfTimeliness:7.5})]);assert.equal(f.a.workSheet.rows[0].source,'');
});
test('员工导入时夹带的上级评分一律不采用；他人不能代填',()=>{const f=fixture();save(f,f.e,'employee',[row({managerTimeliness:10,managerQuality:10,managerComment:'自己写的'})]);assert.equal(f.a.workSheet.rows[0].managerTimeliness,undefined);assert.equal(workSheetScore(f.a.workSheet),null);assert.throws(()=>save(f,f.m,'employee',two),/仅员工本人/);assert.throws(()=>save(f,f.m,'hrbp',two),/不是你负责/);assert.throws(()=>save(f,f.e,'employee',two,0),/刚被更新/);});
test('上级一次提交同时评完工作任务和综合素质，得分按权重计算并进入总分',()=>{
 const f=fixture();save(f,f.e,'employee',two);assert(!keys(f).includes('manager_sheet'));self(f);assert(keys(f).includes('manager_sheet'));assert(!keys(f).includes('hrbp_okr'));
 assert.throws(()=>manage(f,[[8.9,8],[9,8]]),/第2项.*必须填写上级评语/);assert.throws(()=>manage(f,[[9,'','x'],[8,8]]),/0—10/);assert.equal(f.a.qualityEvaluations?.manager,undefined,'工作任务没评完时综合素质也不保存');
 manage(f,[[9,8,'提前两天完成'],[7,8,'交付晚了三天']]);assert.equal(workSheetScore(f.a.workSheet),8.1);assert.equal(effectiveOkr(f.a).score,81);assert(f.a.qualityEvaluations.manager);assert(!keys(f).includes('manager_sheet'));assert(!keys(f).includes('manager_quality'));assert.equal(formPreview(f.s,f.a,f.r).okr,8.1);
});
test('发布前员工看不到上级评分，发布后可见；跨部门评分人始终拿不到考核表',()=>{
 const f=fixture();save(f,f.e,'employee',two);self(f);manage(f,[[9,8,'提前两天完成'],[8,8]]);const own=()=>view(f.s,f.e,false).assessments.find(a=>a.id===f.id);
 assert(!JSON.stringify(own()).includes('managerTimeliness'));assert.equal(own().workSheet.scoredBy,undefined);assert.equal(own().workSheetHistory,undefined);
 mutate(f.s,f.h,'assignMonthlyCollaboration',{assessmentIds:[f.id],reviewerIds:['xu','he']});for(const id of ['xu','he']){const u=f.s.people.find(p=>p.id===id);assert(!JSON.stringify(view(f.s,u,false).assessments.find(a=>a.id===f.id)||{}).includes('workSheet'));mutate(f.s,u,'scoreMonthlyCollaboration',{id:f.id,values:vals(FORM_TEMPLATE.collaboration,8),comment:'依据',assignmentVersion:f.a.collaborationAssignmentVersion,submissionId:f.a.monthlySubmission.id});}
 mutate(f.s,f.h,'submitMonthlyForm',{id:f.id,kind:'hrbp',source:monthlyFormSource(f.s,f.a,'hrbp'),form:{...monthlyFormValues(f.s,f.a,'hrbp'),values:vals(FORM_TEMPLATE.quality,8),comment:'依据'}});
 mutate(f.s,f.h,'publish',{id:f.id});assert.equal(own().workSheet.rows[0].managerTimeliness,9);assert.throws(()=>save(f,f.h,'hrbp',two),/已发布/);
 const text=JSON.stringify(assessmentSheet(f.s,f.e,f.id));assert(text.includes('工作任务考核表'));assert(text.includes('上新12款'));
});
test('HRBP直接录分与考核表二选一，切换时原记录进历史',()=>{
 const f=fixture(),direct=score=>mutate(f.s,f.h,'saveHrbpOkr',{id:f.id,source:hrbpOkrSource(f.s,f.a),score,comment:'直接录入'});direct(88);assert.equal(effectiveOkr(f.a).score,88);assert.throws(()=>save(f,f.e,'employee',two),/HRBP直接录入/);
 save(f,f.h,'hrbp',two);assert.equal(f.a.hrbpOkrEvaluation,undefined);assert.equal(f.a.hrbpOkrHistory.at(-1).score,88);assert.equal(effectiveOkr(f.a).score,null);assert.throws(()=>direct(90),/考核表/);
 mutate(f.s,f.h,'removeWorkSheet',{id:f.id,version:f.a.workSheet.version});assert.equal(f.a.workSheet,undefined);assert.equal(f.a.workSheetHistory.length,1);direct(90);assert.equal(effectiveOkr(f.a).score,90);
});
test('HRBP可带上级评分导入；只改文字时仍记原评分人',()=>{const f=fixture(),full=two.map(r=>({...r,managerTimeliness:9,managerQuality:8,managerComment:'提前完成'}));assert.throws(()=>save(f,f.h,'hrbp',[full[0],two[1]]),/全部填写/);save(f,f.h,'hrbp',full);assert.equal(f.a.workSheet.scoredKind,'hrbp');assert.equal(effectiveOkr(f.a).score,85);assert.throws(()=>save(f,f.e,'employee',two),/已评分/);
 self(f);manage(f,[[8,8],[8,8]]);assert.equal(f.a.workSheet.scoredBy,f.m.id);save(f,f.h,'hrbp',f.a.workSheet.rows.map(r=>({...r,title:r.title+'（更正）'})));assert.equal(f.a.workSheet.scoredBy,f.m.id);save(f,f.h,'hrbp',full);assert.equal(f.a.workSheet.scoredBy,f.h.id);});
test('提交后员工不能再改考核表；整月退回清空上级评分但保留员工填写',()=>{const f=fixture();save(f,f.e,'employee',two);self(f);assert.throws(()=>save(f,f.e,'employee',two),/已提交/);manage(f,[[8,8],[8,8]]);mutate(f.s,f.h,'returnToScorer',{id:f.id,target:'employee',submissionId:f.a.monthlySubmission.id,reason:'补充说明'});assert.equal(workSheetScore(f.a.workSheet),null);assert.equal(f.a.workSheet.rows[0].result,'上新12款');save(f,f.e,'employee',two);});
test('只退回直属上级时，工作任务和综合素质两部分一起重评',()=>{const f=fixture();save(f,f.e,'employee',two);self(f);manage(f,[[8,8],[8,8]]);mutate(f.s,f.h,'returnToScorer',{id:f.id,target:'manager',submissionId:f.a.monthlySubmission.id,reason:'请核对'});assert.equal(workSheetScore(f.a.workSheet),null);assert.equal(f.a.qualityEvaluations.manager,undefined);assert(keys(f).includes('manager_sheet'));});
test('更换直属上级后，原上级的工作任务评分作废，由新上级重评',()=>{const f=fixture();save(f,f.e,'employee',two);self(f);manage(f,[[8,8],[8,8]]);const to=f.s.people.find(p=>p.active&&![f.e.id,f.m.id,f.h.id].includes(p.id));mutate(f.s,f.h,'setPersonRelations',{personId:f.e.id,managerId:to.id,hrbpId:f.e.hrbpId,reason:'调整',expectedVersion:f.e.relationVersion||0});assert.equal(f.a.managerId,to.id);assert.equal(workSheetScore(f.a.workSheet),null);assert.equal(f.a.workSheetHistory.length,1);});
test('员工提交后才导入考核表，直属上级会收到待办通知',()=>{const f=fixture();self(f);manage(f,null);const n=f.s.notificationEvents.length;save(f,f.h,'hrbp',two);assert(f.s.notificationEvents.slice(n).some(e=>e.recipientId===f.m.id&&e.kind==='manager_submission'));assert.equal(workbench(view(f.s,f.m,false),f.m,f.c.id).managerQualityPending.length,1);});
test('综合素质关闭时，上级可以单独评工作任务',()=>{const f=fixture();save(f,f.e,'employee',two);mutate(f.s,f.h,'setAssessmentModules',{id:f.id,ids:[f.id],assessmentIds:[f.id],modules:{okr:true,quality:false,collaboration:true},participation:{okr:true,quality:false,collaboration:true},reason:'本月不评',expectedVersion:f.a.moduleParticipationVersion||0,version:f.a.moduleParticipationVersion||0});mutate(f.s,f.m,'scoreWorkSheet',{id:f.id,version:f.a.workSheet.version,rows:f.a.workSheet.rows.map(r=>({id:r.id,timeliness:8,quality:9,comment:'资料齐全'}))});assert.equal(effectiveOkr(f.a).score,85);assert.throws(()=>mutate(f.s,f.h,'scoreWorkSheet',{id:f.id,version:f.a.workSheet.version,rows:[]}),/直属上级/);});
test('模板写出再读回，多名员工按行分组，百分比权重与日期自动换算',async()=>{
 const f=fixture(),forms=workSheetForms(f.s,f.h,f.c.id);assert(forms.some(x=>x.id===f.id));const line=(id,name,title,w)=>[id,name,'',title,w,'标准',46010,'完成了',46008,'8','8分','','','','','',''];
 const table=[workSheetTemplate(forms)[0],line(f.e.id,f.e.name,'甲',0.6),line('','','乙',0.4),line('','不存在的人','丙',1)];
 const parsed=parseWorkSheetTable(await readFirstSheet(sheetsWorkbookBytes([['考核表',table]]).buffer)),groups=matchWorkSheets(parsed,forms);
 assert.equal(groups.length,2);assert.deepEqual(groups[0].problems,[]);assert.deepEqual(groups[0].rows.map(r=>r.weight),[60,40]);assert.equal(groups[0].rows[0].due,'2025-12-19');assert.equal(groups[0].rows[0].selfQuality,8);assert(groups[1].problems[0].includes('名单'));
 mutate(f.s,f.h,'importWorkSheets',{items:[{id:f.id,version:0,rows:groups[0].rows}]});assert.equal(f.a.workSheet.rows.length,2);
 assert.throws(()=>parseWorkSheetTable([['姓名','分数']]),/表头/);assert.throws(()=>parseWorkSheetTable([['任务事项','权重']]),/缺少列/);
 assert.deepEqual(workSheetTable(f.a.workSheet)[0],WORK_SHEET_HEADERS);assert.deepEqual(fixPercentWeights([{weight:1}]),[{weight:100}]);assert.equal(normalizeSheet(two).length,2);
});
test('批量导入有一人不合格时整批不落库',()=>{const f=fixture(),before=JSON.stringify(f.s.assessments),other=f.s.assessments.find(a=>a.id!==f.id&&a.hrbpId===f.h.id&&a.employeeId!==f.h.id);assert.throws(()=>mutate(f.s,f.h,'importWorkSheets',{items:[{id:f.id,version:0,rows:two},{id:other.id,version:0,rows:[row({weight:50})]}]}),/合计/);assert.equal(JSON.stringify(f.s.assessments),before);});
test('百分制得分由原始加权直接换算，不因先取整而偏高',()=>{const f=fixture();save(f,f.h,'hrbp',[row({title:'a',weight:50,managerTimeliness:9.5,managerQuality:9,managerComment:'超目标'}),row({title:'b',weight:30,managerTimeliness:7,managerQuality:8,managerComment:'晚两天'}),row({title:'c',weight:20,managerTimeliness:8,managerQuality:8,managerComment:''})]);assert.equal(effectiveOkr(f.a).score,84.75);});
test('以前正好9分、没写说明的记录仍算完成，得分不变；重新保存时才要求补说明',()=>{
 const f=fixture();save(f,f.e,'employee',[row({selfQuality:9,selfNote:'超出标准'})]);self(f);manage(f,[[9,8,'提前完成']]);const r=f.a.workSheet.rows[0];r.selfNote='';r.managerComment='';
 assert(sheetFilled(f.a.workSheet));assert.equal(workSheetScore(f.a.workSheet),8.5);assert.throws(()=>manage(f,[[9,8]]),/必须填写上级评语/);
});
