import {test} from 'node:test';
import assert from 'node:assert/strict';

import {emptyState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE,formPreview} from '../lib/form-engine.mjs';
import {assessmentSheet,canExportAssessmentSheet} from '../lib/assessment-sheet.mjs';
import {sheetsWorkbookBytes} from '../lib/exports.mjs';
import {singleSheetWorkbookBytes,singleSheetLayout} from '../lib/single-sheet-xlsx.mjs';
// 单个员工绩效考核表导出：内容、明细与权限。
const values=(items,value)=>Object.fromEntries(items.map(i=>[i.key,value]));
function fixture(work=100,quality=63,month='2026-11'){
 const s=emptyState();s.people=[{id:'employee',name:'试用期测试员工',dept:'测试部门',managerId:'manager',hrbpId:'hb',hrdId:'hrd',roles:[],active:true},{id:'manager',name:'测试上级',roles:['manager'],active:true},{id:'admin',name:'测试管理员',roles:['admin','hrbp'],active:true},{id:'hrd',name:'测试HRD',roles:['hrd'],active:true},{id:'hb',name:'负责HRBP',roles:['hrbp'],active:true},{id:'hb2',name:'其他HRBP',roles:['hrbp'],active:true}];
 const [employee,manager,admin,hrd]=s.people;
 mutate(s,admin,'openCycle',{month});const c=s.cycles[0],a=s.assessments[0];a.collaborationMode='task';
 mutate(s,admin,'saveFormRule',{name:'本地测试规则',approvalReference:'本地测试',weights:{...FORM_TEMPLATE.referenceWeights},collaborationScorer:'reviewers',qualityScorer:'manager_hrbp',crossAggregation:'equal',noCross:'okr_only',bonusEnabled:true,gateEnabled:false,gateOutcome:'needs_improvement',gradeOrder:'total_first',confirmed:true});
 const rule=s.rules[0];mutate(s,admin,'bindRule',{cycleId:c.id,ruleId:rule.id});mutate(s,admin,'confirmCalendar',{cycleId:c.id});
 mutate(s,employee,'createTask',{assessmentId:a.id,title:'任务',objective:'O1',description:'说明',standard:'标准',due:month+'-25',weight:100,cross:false});const task=s.tasks[0];
 mutate(s,manager,'approveGoals',{id:a.id});mutate(s,employee,'confirmGoals',{id:a.id});mutate(s,employee,'submit',{id:task.id,result:'成果',selfTimeliness:8,selfQuality:8});mutate(s,manager,'review',{id:task.id,decision:'accepted',comment:'验收'});mutate(s,manager,'scoreTask',{id:task.id,timeliness:work/10,quality:work/10,comment:'评分'});
 mutate(s,employee,'saveQualityCases',{id:a.id,cases:values(FORM_TEMPLATE.quality,'事例')});mutate(s,manager,'scoreQuality',{id:a.id,kind:'manager',values:values(FORM_TEMPLATE.quality,quality/10),comment:'评价'});mutate(s,s.people[4],'scoreQuality',{id:a.id,kind:'hrbp',values:values(FORM_TEMPLATE.quality,quality/10),comment:'评价'});
 return {s,a,c,rule,employee,manager,admin,hb:s.people[4],hb2:s.people[5]};
}

const row=(sheets,name,key)=>sheets.find(([n])=>n===name)[1].find(r=>r[0]===key)?.[1];

test('HRBP 导出进行中的考核表：概览标注未发布测算，含考核内容与各项打分明细',()=>{
 const f=fixture(100,63),out=assessmentSheet(f.s,f.hb,f.a.id,new Date('2026-12-17T08:00:00Z'));
 assert.equal(out.fileName,'2026-11_试用期测试员工_绩效考核表（未发布）.xlsx');
 const names=out.sheets.map(([n])=>n);assert.deepEqual(names.slice(0,2),['考核表概览','原表OKR明细']);for(const n of ['核心素质六项','加分与审批','计算依据'])assert(names.includes(n),n);
 assert.match(row(out.sheets,'考核表概览','考核状态'),/进行中/);assert.equal(row(out.sheets,'考核表概览','总分（百分制）'),88.9);assert.equal(row(out.sheets,'考核表概览','等级'),'不合格');
 assert.equal(row(out.sheets,'考核表概览','员工类型'),'正式员工');assert.equal(row(out.sheets,'考核表概览','HRBP'),'负责HRBP');assert.equal(row(out.sheets,'考核表概览','导出人'),'负责HRBP');
 const tasks=out.sheets.find(([n])=>n==='原表OKR明细')[1];assert.equal(tasks[1][1],'任务');assert.equal(tasks[1][6],'成果');assert.equal(tasks[1][12],'评分');
 const quality=out.sheets.find(([n])=>n==='核心素质六项')[1];assert.deepEqual(quality[1].slice(3),['事例','未采集',6.3,6.3]);
 assert.equal(f.a.calculationSnapshot,undefined,'exporting must not write into the live form');
 assert(sheetsWorkbookBytes(out.sheets,true).length>1000);
});

test('已发布的考核表使用发布时冻结的结果，文件名不带“未发布”',()=>{
 const f=fixture(100,72);mutate(f.s,f.admin,'publish',{id:f.a.id});const out=assessmentSheet(f.s,f.admin,f.a.id);
 assert.equal(out.fileName,'2026-11_试用期测试员工_绩效考核表.xlsx');assert.equal(row(out.sheets,'考核表概览','考核状态'),'已发布');
 assert.equal(row(out.sheets,'考核表概览','总分（百分制）'),91.6);assert.equal(row(out.sheets,'考核表概览','等级'),'待改进');assert.equal(row(out.sheets,'考核表概览','总分（百分制）'),91.6);
});

test('只有管理员和该员工的HRBP能导出；HRBP 不能导出本人的考核表',()=>{
 const f=fixture();
 assert.equal(canExportAssessmentSheet(f.s,f.admin,f.a),true);assert.equal(canExportAssessmentSheet(f.s,f.hb,f.a),true);
 for(const u of [f.hb2,f.manager])assert.throws(()=>assessmentSheet(f.s,u,f.a.id),/仅管理员或该员工的HRBP/);
 assert.throws(()=>assessmentSheet(f.s,f.employee,f.a.id),/考核结果发布后才能查看本人考核表/);
 assert.equal(canExportAssessmentSheet(f.s,f.hb,{employeeId:'hb',hrbpId:'hb'}),false);
 assert.throws(()=>assessmentSheet(f.s,f.admin,'missing'),/仅管理员或该员工的HRBP/);
});

test('导出文件只有一张工作表：标题、各部分依次排列，项目—内容与明细表都在同一页',()=>{
 const f=fixture(100,63),out=assessmentSheet(f.s,f.hb,f.a.id,new Date('2026-12-17T08:00:00Z'));
 assert.equal(out.title,'试用期测试员工 · 2026年11月 绩效考核表');assert.match(out.note,/测试部门 · 正式员工 · 进行中/);
 const bytes=singleSheetWorkbookBytes({title:out.title,note:out.note,sections:out.sheets}),text=new TextDecoder().decode(bytes);
 assert.equal((text.match(/<sheet name=/g)||[]).length,1);assert(!text.includes('xl/worksheets/sheet2.xml'));
 const {rows,merges,cols}=singleSheetLayout({title:out.title,note:out.note,sections:out.sheets}),all=rows.join('');
 for(const name of ['考核表概览','原表OKR明细','核心素质六项','加分与审批','计算依据'])assert(all.includes('>'+name+'<'),name);
 for(const v of ['试用期测试员工 · 2026年11月 绩效考核表','核心素质 6.3 分','整体目标导向','成果'])assert(all.includes(v)||all.includes(v.replace(/&/g,'&amp;')),v);
 // every merge is a valid range within the 12 printable columns, and no cell is merged twice
 const seen=new Set();for(const m of merges){const [a,b]=m.split(':'),[ca,ra]=[a.charCodeAt(0)-65,+a.slice(1)],[cb,rb]=[b.charCodeAt(0)-65,+b.slice(1)];assert(ra===rb&&ca<cb&&cb<cols,m);for(let c=ca;c<=cb;c++){const k=c+':'+ra;assert(!seen.has(k),'overlap '+m);seen.add(k);}}
 assert(bytes.length>3000);
});

test('单页布局不截断宽表：OKR 明细 15 列全部保留（含评分人、备注）',()=>{
 const f=fixture(),out=assessmentSheet(f.s,f.hb,f.a.id),{rows,cols}=singleSheetLayout({title:out.title,sections:out.sheets});
 assert.equal(cols,15);const all=rows.join('');for(const h of ['上级评分依据','评分人','备注'])assert(all.includes('>'+h+'<'),h);
});

test('导出中的时间戳显示为北京时间',()=>{
 const f=fixture(),out=assessmentSheet(f.s,f.hb,f.a.id),all=JSON.stringify(out.sheets);
 assert(!/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(all),'no raw ISO timestamps');
});

test('考核表不写跨部门评分人姓名和评分时间，直属上级照常显示',()=>{
 const f=fixture(),t=f.s.tasks[0],v=values(FORM_TEMPLATE.collaboration,8);
 t.collaborationEvaluations={r1:{kind:'reviewer',actorId:'hb2',values:v,comment:'配合好',at:'2026-11-20T02:00:00Z'},r2:{kind:'reviewer',actorId:'hrd',values:v,comment:'及时',at:'2026-11-21T02:00:00Z'},m:{kind:'manager',actorId:'manager',values:v,comment:'上级',at:'2026-11-22T02:00:00Z'}};
 const out=assessmentSheet(f.s,f.hb,f.a.id),all=JSON.stringify(out.sheets),table=out.sheets.find(([n])=>n==='协作五项评价')[1];
 for(const n of ['其他HRBP','测试HRD'])assert(!all.includes(n),n+' must not appear');
 assert(!table[0].includes('提交时间'));assert(!all.includes('2026-11-20'));
 assert.deepEqual(table.slice(1).map(r=>r[2]).sort(),['测试上级','跨部门评分人1','跨部门评分人2']);
 assert(table.slice(1).some(r=>r.includes('配合好')),'scores and comments stay');
});

test('考核表：各项为10分制，总分写出百分制换算公式，等级依据写成“分数，等级”',()=>{
 const f=fixture(100,63),out=assessmentSheet(f.s,f.hb,f.a.id);
 assert.equal(row(out.sheets,'计算依据','核心素质'),6.3);assert.equal(row(out.sheets,'计算依据','工作事项'),10);assert.equal(row(out.sheets,'考核表概览','核心素质（10分制）'),undefined,'item scores are only in 计算依据');
 assert.equal(row(out.sheets,'考核表概览','总分计算'),'（工作事项 × 70% + 核心素质 × 30%）× 10 + 加分 = （10 × 70% + 6.3 × 30%）× 10 + 0 = 88.9 分');
 assert.equal(row(out.sheets,'考核表概览','等级判定依据'),'88.9分，不合格（双门槛：核心素质 6.3 分，低于7分，直接不合格）');
 const basis=out.sheets.find(([n])=>n==='计算依据')[1];assert.deepEqual(basis[0],['项目','得分（10分制）','怎么算']);assert(!basis.some(r=>/^总分|^等级$/.test(r[0])),'总分 and 等级 only in the overview');
 assert(!JSON.stringify(basis).match(/权重：|manager_hrbp|gate_first|批准依据|规则名称/),'no rule parameter dump');
 assert.equal(basis.find(r=>r[0]==='核心素质')[2],'直属上级评分 × 60% + HRBP评分 × 40% = 6.3 × 60% + 6.3 × 40%');
 const g=fixture(100,90);mutate(g.s,g.admin,'setStaffCategory',{personIds:['employee'],category:'production'});
 const prod=assessmentSheet(g.s,g.admin,g.a.id);assert.equal(row(prod.sheets,'考核表概览','等级判定依据'),'97分，良好');assert.match(prod.sheets.find(([n])=>n==='计算依据')[1].find(r=>r[0]==='分档标准')[2],/产线员工/);
 const task=out.sheets.find(([n])=>n==='工作任务得分');assert.equal(task[2],'说明：评分来源于部门负责人根据您本考核周期的实际工作任务结果评分。');assert.equal(task[1][1][2],10);
 const names=out.sheets.map(([n])=>n);assert(names.indexOf('工作任务得分')<names.indexOf('协作五项评价'),'listed next to the collaboration scores');
});

test('员工本人：结果发布后可查看、下载自己的考核表；他人不能看；上级评分人保留姓名',()=>{
 const f=fixture(100,72);assert.throws(()=>assessmentSheet(f.s,f.employee,f.a.id),/发布后才能查看/);
 mutate(f.s,f.admin,'publish',{id:f.a.id});const out=assessmentSheet(f.s,f.employee,f.a.id);
 assert.equal(row(out.sheets,'考核表概览','总分（百分制）'),91.6);assert.equal(row(out.sheets,'考核表概览','导出人'),'试用期测试员工');
 assert.equal(out.sheets.find(([n])=>n==='原表OKR明细')[1][1][13],'测试上级');
 for(const u of [f.manager,f.hb2])assert.throws(()=>assessmentSheet(f.s,u,f.a.id),/仅管理员或该员工的HRBP/);
 const r=view(f.s,f.employee).results.find(x=>x.id===f.a.id);assert.equal(r.sheet,true);
 f.a.status='archived';assert.ok(assessmentSheet(f.s,f.employee,f.a.id));
});
test('原表OKR明细里非上级、非HRBP的评分人也匿名',()=>{
 const f=fixture(100,72);mutate(f.s,f.admin,'publish',{id:f.a.id});
 const tk=f.s.tasks[0];assert.equal(tk.managerEvaluation.actorId,'manager');tk.managerEvaluation.actorId='hrd';
 const okr=assessmentSheet(f.s,f.employee,f.a.id).sheets.find(([n])=>n==='原表OKR明细')[1];
 assert.ok(!JSON.stringify(okr).includes('测试HRD'),'cross scorer leaked');assert.equal(okr[1][13],'跨部门评分人1');
});
test('发布结果邮件与飞书卡片的链接直接打开本人考核表',async()=>{
 const {resultMailContent}=await import('../lib/result-publishing.mjs');const f=fixture(100,72);mutate(f.s,f.admin,'publish',{id:f.a.id});
 const m=resultMailContent(f.s,f.a,{base:'https://example.test/performance',publisher:'管理员'});
 assert.match(m.text,new RegExp('查看本月绩效考核表：https://example.test/performance/\\?page=mine.*sheet='+f.a.id));assert.match(m.html,/查看本月绩效考核表/);
});
test('飞书“结果已发布”卡片按钮直接打开本人考核表',async()=>{
 const {appMessageCard}=await import('../lib/app-events.mjs');const f=fixture(100,72);mutate(f.s,f.admin,'publish',{id:f.a.id});
 const card=appMessageCard(f.s,{kind:'result_published',assessmentId:f.a.id,recipientId:'employee'},'https://example.test/performance');
 const btn=card.elements[1].actions[0];assert.equal(btn.text.content,'查看我的考核表');assert.match(btn.url,new RegExp('page=mine.*sheet='+f.a.id));
});
