import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {historyPeople,matchHistoryRows,normalizeMonth,historyTemplateRows,prepareSingleEntry,HISTORY_HEADERS} from '../lib/history-import.mjs';
import {buildReport} from '../lib/performance-report.mjs';
import {workspaceAccess} from '../lib/workspace-access.mjs';

function fixture(){
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const P=(id,name,roles=[],extra={})=>({id,name,dept:'客服组',departmentPath:'品牌事业部 > 客服组',roles,active:true,managerId:'m',hrbpId:'h1',hrdId:null,...extra});
 s.people=[P('admin','管理员',['admin'],{managerId:null,hrbpId:null,dept:'总经办',departmentPath:'总经办'}),P('m','主管',['manager'],{managerId:'admin'}),
  P('h1','HRBP一',['hrbp'],{managerId:'admin',hrbpId:null,dept:'人力',departmentPath:'人力'}),P('h2','HRBP二',['hrbp'],{managerId:'admin',hrbpId:null,dept:'人力',departmentPath:'人力'}),
  P('e1','张三'),P('e2','李四'),P('e3','王五',[],{hrbpId:'h2',dept:'设计部',departmentPath:'产品中心 > 设计部'}),P('e4','李四',[],{dept:'客服二组',departmentPath:'品牌事业部 > 客服二组'})];
 s.cycles=[{id:'c11',month:'2026-11',due:'2026-12-07'}];mutate(s,s.people[0],'enrollCycle',{cycleId:'c11'});
 const who=id=>s.people.find(p=>p.id===id);return {s,who};
}
const table=rows=>[HISTORY_HEADERS,...rows];

test('HRBP只能导入自己负责的员工；模板列出本人负责的在职员工',()=>{
 const {s,who}=fixture();
 assert.deepEqual(historyPeople(s,who('h1')).map(p=>p.id).sort(),['e1','e2','e4','m']);
 assert.deepEqual(historyPeople(s,who('h2')).map(p=>p.id),['e3']);
 assert.equal(historyPeople(s,who('e1')).length,0);
 assert.equal(historyTemplateRows(historyPeople(s,who('h2')))[1][1],'王五');
 assert(workspaceAccess(s,who('h1')).pages.includes('history'));assert(workspaceAccess(s,who('admin')).pages.includes('history'));assert(!workspaceAccess(s,who('m')).pages.includes('history'));
});

test('识别导入表：月份格式、同名需部门或ID、系统已有考核月份拒绝、重复行与超范围分数',()=>{
 const {s,who}=fixture(),people=historyPeople(s,who('h1'));
 assert.equal(normalizeMonth('2026/5/1'),'2026-05');assert.equal(normalizeMonth('2026年5月'),'2026-05');assert.equal(normalizeMonth('46143'),'2026-05');
 const rows=matchHistoryRows(table([
  ['','张三','','2026-05','88.5','90','85','80','B',''],
  ['','李四','','2026-05','80','','','','',''],
  ['','李四','品牌事业部 > 客服二组','2026-05','81','','','','',''],
  ['','张三','','2026-11','70','','','','',''],
  ['','张三','','2026-05','70','','','','',''],
  ['','王五','','2026-05','70','','','','',''],
  ['','张三','','2026-06','160','','','','',''],
  ['','张三','','2099-01','70','','','','',''],
  ['','张三','','','','','','','',''],
 ]),people,{s,today:'2026-12-15T00:00:00Z'});
 assert.deepEqual(rows.map(r=>r.problem||'ok'),['ok','有同名员工，请填写员工ID','ok','该月系统考核正在进行，不能导入','与前面的行重复（同一员工同一月份）','不在你可导入的人员范围内','总分须为 0—150 的数字','不能导入未来月份','未填写月份和总分，跳过']);
 assert.deepEqual(rows[0].scores,{total:88.5,work:90,quality:85,collaboration:80});assert.equal(rows[2].personId,'e4');
});

test('导入后绩效报告可查（含历史月份），HRBP只看到本人负责范围；重复导入替换并保留旧值；可删除',()=>{
 const {s,who}=fixture();
 const items=[{personId:'e1',month:'2026-05',scores:{total:88.5,work:90,quality:85,collaboration:80},grade:'B',note:'线下表'},{personId:'e2',month:'2026-06',scores:{total:72}}];
 mutate(s,who('h1'),'importHistoryScores',{items});
 assert.equal(s.historyScores.length,2);
 assert.throws(()=>mutate(s,who('h2'),'importHistoryScores',{items:[{personId:'e1',month:'2026-07',scores:{total:80}}]}),/不是你负责的员工/);
 assert.throws(()=>mutate(s,who('h1'),'importHistoryScores',{items:[{personId:'e1',month:'2026-08',scores:{total:80}},{personId:'e1',month:'2026-08',scores:{total:81}}]}),/重复导入/);
 assert.equal(s.historyScores.length,2,'all-or-nothing');
 const rep=view(s,who('admin')).reports;
 assert.deepEqual(rep.cycles.map(c=>c.month),['2026-05','2026-06','2026-11']);
 const may=rep.cycles[0].records[0];assert.equal(may.status,'imported');assert.deepEqual(may.path,['品牌事业部','客服组']);assert.equal(may.scores.total,88.5);
 const r=buildReport(rep,{from:'2026-05',to:'2026-06'});assert.equal(r.published,2);assert.equal(r.total.avg,80.3);assert.equal(r.items.work,90);
 assert.equal(view(s,who('h2')).reports.cycles.filter(c=>c.history).length,0,'h2 sees none of h1 people');
 assert.equal(view(s,who('h1')).history.records.length,2);
 // Re-import replaces and keeps the old version.
 mutate(s,who('admin'),'importHistoryScores',{items:[{personId:'e1',month:'2026-05',scores:{total:90}}]});
 const e=s.historyScores.find(e=>e.employeeId==='e1');assert.equal(e.scores.total,90);assert.equal(e.replacedVersions[0].scores.total,88.5);
 assert.equal(s.audit.at(-1).details.count,1);assert(!('items' in s.audit.at(-1).details));
 assert.throws(()=>mutate(s,who('h2'),'deleteHistoryScores',{ids:[e.id]}),/无权删除/);
 mutate(s,who('h1'),'deleteHistoryScores',{ids:[e.id]});assert.equal(s.historyScores.length,1);
 assert(!view(s,who('admin')).reports.cycles.some(c=>c.month==='2026-05'));
});

test('系统未完成考核的过往月份（如测试用的2026年10月）可以导入，报告以导入结果代替进行中的考核单；已发布月份仍不能导入',()=>{
 const {s,who}=fixture();const admin=who('admin');
 s.cycles.push({id:'c10',month:'2026-10',due:'2026-11-06'});mutate(s,admin,'enrollCycle',{cycleId:'c10'});
 const oct=id=>s.assessments.find(a=>a.cycleId==='c10'&&a.employeeId===id);assert(oct('e1')&&oct('e1').status==='active');
 oct('e2').status='published';
 const at='2026-12-17T02:00:00.000Z';
 const rows=matchHistoryRows([HISTORY_HEADERS,['','张三','','2026-10','85','','','','',''],['','李四','品牌事业部 > 客服组','2026-10','80','','','','','']],historyPeople(s,who('h1')),{s,today:at});
 assert.deepEqual(rows.map(r=>r.problem||'ok'),['ok','该月系统考核已发布，以系统结果为准']);
 mutate(s,who('h1'),'importHistoryScores',{items:[{personId:'e1',month:'2026-10',scores:{total:85}}]});
 assert.throws(()=>mutate(s,who('h1'),'importHistoryScores',{items:[{personId:'e2',month:'2026-10',scores:{total:80}}]}),/已发布/);
 const c=view(s,admin).reports.cycles.find(c=>c.month==='2026-10');
 const e1=c.records.filter(r=>r.employeeId==='e1');assert.deepEqual(e1.map(r=>r.status),['imported'],'imported replaces the unfinished October form');assert.equal(e1[0].scores.total,85);
 assert(c.records.some(r=>r.employeeId==='e2'&&r.status==='published'));
 assert.equal(oct('e1').status,'active','the October form itself is untouched');
});

test('预览中删除单行：该行不导入，其余行重新校验（删除前一行后，原“重复”行变为可导入）',()=>{
 const {s,who}=fixture(),people=historyPeople(s,who('h1')),today='2026-12-17T00:00:00Z';
 const t=table([['','张三','','2026-05','60','','','','',''],['','张三','','2026-05','88','','','','',''],['','李四','品牌事业部 > 客服组','2026-05','80','','','','','']]);
 assert.deepEqual(matchHistoryRows(t,people,{s,today}).map(r=>r.problem||'ok'),['ok','与前面的行重复（同一员工同一月份）','ok']);
 const after=matchHistoryRows(t,people,{s,today,removed:[2]});
 assert.deepEqual(after.map(r=>[r.line,r.problem||'ok',r.scores?.total]),[[3,'ok',88],[4,'ok',80]]);
});

test('单条在线录入：与文件导入同样校验，可保存并在报告中查看；重复录入提示替换',()=>{
 const {s,who}=fixture(),people=historyPeople(s,who('h1')),today='2026-12-17T00:00:00Z';
 const prep=e=>prepareSingleEntry({personId:'e1',month:'2026-05',total:'88',work:'',quality:'',collaboration:'',grade:'B',note:'',...e},people,{s,today});
 assert.equal(prep({personId:''}).problem,'请选择员工');assert.equal(prep({total:''}).problem,'请填写总分');assert.equal(prep({total:'200'}).problem,'总分须为 0—150 的数字');
 assert.equal(prep({work:'abc'}).problem,'分数须为数字');assert.equal(prep({month:'2026-11'}).problem,'该月系统考核正在进行，不能导入');assert.equal(prep({personId:'e3'}).problem,'请选择员工','not in this HRBP scope');
 const ok=prep({work:'90'});assert.deepEqual(ok.item,{personId:'e1',month:'2026-05',scores:{total:88,work:90,quality:null,collaboration:null},grade:'B',note:''});assert.equal(ok.previous,null);
 mutate(s,who('h1'),'importHistoryScores',{items:[ok.item]});
 assert.equal(prepareSingleEntry({personId:'e1',month:'2026-05',total:'90'},people,{s,today}).previous,88);
 assert(view(s,who('h1')).reports.cycles.find(c=>c.month==='2026-05').records.some(r=>r.employeeId==='e1'&&r.scores.total===88));
});

test('产线员工导入：只有总分，等级按产线标准自动判定，报告归入产线员工',async()=>{
 const {PRODUCTION_HEADERS,productionTemplateRows,productionGrade}=await import('../lib/history-import.mjs');
 const {performanceReports,reportFor}=await import('../lib/performance-report.mjs');
 const {s,who}=fixture();who('e1').staffCategory='production';const today='2026-12-18T02:00:00Z';
 const people=historyPeople(s,who('h1'));
 assert.deepEqual(productionTemplateRows(people).map(r=>r[1]),['姓名','张三'],'模板只列已标记的产线员工');
 assert.deepEqual([98,95,90,89.9].map(productionGrade),['优秀','良好','合格','不合格']);
 const rows=matchHistoryRows([PRODUCTION_HEADERS,['','张三','','2026-05','96',''],['','李四','品牌事业部 > 客服组','2026-05','89','补录'],['','张三','','2026-06','abc','']],people,{s,today,kind:'production'});
 assert.equal(rows[0].grade,'良好');assert.equal(rows[0].category,'production');assert.deepEqual(rows[0].scores,{total:96,work:null,quality:null,collaboration:null});
 assert.equal(rows[1].grade,'不合格');assert.equal(rows[1].note,'补录');assert.equal(rows[2].problem,'分数须为数字');
 // 服务器忽略客户端传来的等级和分项，按产线标准重新判定。
 mutate(s,who('h1'),'importHistoryScores',{items:[{personId:'e1',month:'2026-05',scores:{total:96,work:50},grade:'优秀',category:'production'},{personId:'e2',month:'2026-05',scores:{total:89},category:'production'}]});
 const e1=s.historyScores.find(e=>e.employeeId==='e1');assert.equal(e1.grade,'良好');assert.equal(e1.scores.work,null);assert.equal(e1.category,'production');
 const rep=performanceReports(s,who('admin')),may=c=>c.cycles.find(x=>x.month==='2026-05');
 assert.deepEqual(may(reportFor(rep,'production')).records.map(r=>r.name).sort(),['张三','李四'],'未标记为产线的李四按导入类别也进产线报告');
 assert.equal(may(reportFor(rep,'staff'))?.records.length||0,0);
 const one=prepareSingleEntry({personId:'e1',month:'2026-06',total:'98',category:'production'},people,{s,today});assert.equal(one.item.grade,'优秀');assert.equal(one.item.category,'production');
 assert.ok(view(s,who('h1')).history.records.find(r=>r.employeeId==='e1').category==='production');
});
