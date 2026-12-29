import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {historyPeople,matchHistoryRows,normalizeMonth,historyTemplateRows,prepareSingleEntry,historyGrade,HISTORY_HEADERS} from '../lib/history-import.mjs';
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
// 旧模板（没有员工类型、考核周期）仍可导入。
const OLD_HEADERS=['员工ID','姓名','部门','考核月份（YYYY-MM）','总分','工作任务得分','综合素质得分','跨部门得分','等级','备注'],OLD_PRODUCTION=['员工ID','姓名','部门','考核月份（YYYY-MM）','总分','备注'];
const table=rows=>[OLD_HEADERS,...rows];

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
 const rows=matchHistoryRows([OLD_HEADERS,['','张三','','2026-10','85','','','','',''],['','李四','品牌事业部 > 客服组','2026-10','80','','','','','']],historyPeople(s,who('h1')),{s,today:at});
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
 const ok=prep({work:'90'});assert.deepEqual(ok.item,{personId:'e1',month:'2026-05',type:'regular',kind:'monthly',scores:{total:88,work:90,quality:null,collaboration:null},grade:'B',note:''});assert.equal(ok.previous,null);
 mutate(s,who('h1'),'importHistoryScores',{items:[ok.item]});
 assert.equal(prepareSingleEntry({personId:'e1',month:'2026-05',total:'90'},people,{s,today}).previous,88);
 assert(view(s,who('h1')).reports.cycles.find(c=>c.month==='2026-05').records.some(r=>r.employeeId==='e1'&&r.scores.total===88));
});

test('产线员工导入：只有总分，等级按产线标准自动判定，报告归入产线员工',async()=>{
 const {productionTemplateRows,productionGrade}=await import('../lib/history-import.mjs');
 const {performanceReports,reportFor}=await import('../lib/performance-report.mjs');
 const {s,who}=fixture();who('e1').staffCategory='production';const today='2026-12-18T02:00:00Z';
 const people=historyPeople(s,who('h1'));
 assert.deepEqual(productionTemplateRows(people).map(r=>r[1]),['姓名','张三'],'模板只列已标记的产线员工');
 assert.deepEqual([98,95,90,89.9].map(productionGrade),['优秀','良好','合格','不合格']);
 const rows=matchHistoryRows([OLD_PRODUCTION,['','张三','','2026-05','96',''],['','李四','品牌事业部 > 客服组','2026-05','89','补录'],['','张三','','2026-06','abc','']],people,{s,today,kind:'production'});
 assert.equal(rows[0].grade,'良好');assert.equal(rows[0].category,'production');assert.deepEqual(rows[0].scores,{total:96,work:null,quality:null,collaboration:null});
 assert.equal(rows[1].grade,'不合格');assert.equal(rows[1].note,'补录');assert.equal(rows[2].problem,'分数须为数字');
 // 服务器忽略客户端传来的等级和分项，按产线标准重新判定。
 mutate(s,who('h1'),'importHistoryScores',{items:[{personId:'e1',month:'2026-05',scores:{total:96,work:50},grade:'优秀',category:'production'},{personId:'e2',month:'2026-05',scores:{total:89},category:'production'}]});
 const e1=s.historyScores.find(e=>e.employeeId==='e1');assert.equal(e1.grade,'良好');assert.equal(e1.scores.work,null);assert.equal(e1.category,'production');
 const rep=performanceReports(s,who('admin')),may=c=>c.cycles.find(x=>x.month==='2026-05');
 assert.deepEqual(may(reportFor(rep,'production')).records.map(r=>r.name).sort(),['张三','李四'],'未标记为产线的李四按导入类别也进产线报告');
 assert.equal(may(reportFor(rep,'staff'))?.records.length||0,0);
 const one=prepareSingleEntry({personId:'e1',month:'2026-06',total:'98',category:'production'},people,{s,today});assert.equal(one.grade,'优秀');assert.equal(one.item.type,'production');
 assert.ok(view(s,who('h1')).history.records.find(r=>r.employeeId==='e1').category==='production');
});

const NOW='2026-12-28T02:00:00Z';
const row=o=>[HISTORY_HEADERS,...o].map((r,i)=>i?[r.id||'',r.name||'',r.dept||'',r.type||'',r.kind||'',r.month||'',r.total??'',r.work??'',r.quality??'',r.cross??'',r.profit??'',r.talent??'',r.grade||'',r.note||'']:r);
test('员工类型、考核周期、考核项目与系统内考核一致：带出类型，季度记在季末月，项目不符时提示',()=>{
 const {s,who}=fixture();who('e2').employmentType='probation';who('e4').staffCategory='production';who('m').assessPlan='quarter';
 const people=historyPeople(s,who('h1')),tpl=historyTemplateRows(people),line=n=>tpl.find(r=>r[0]===n);
 assert.deepEqual([line('e1')[3],line('e2')[3],line('e4')[3],line('m')[4],line('e1')[4]],['正式员工','试用期员工','产线员工','季度考核','月度考核']);assert.equal(line('e1').length,HISTORY_HEADERS.length);
 const go=list=>matchHistoryRows(row(list),people,{s,today:NOW}),one=o=>go([{id:'e1',month:'2026-05',total:80,...o}])[0];
 assert.equal(go([{id:'e1',type:'正式员工',kind:'月度考核'}])[0].skip,true,'模板里没有填的人跳过');
 assert.deepEqual([one({}).type,one({}).kind],['regular','monthly']);assert.equal(go([{id:'e2',month:'2026-05',total:80}])[0].type,'probation');
 const q=one({kind:'季度考核',month:'2026-Q3',total:88,work:90,quality:85,cross:80,profit:100,talent:85});assert.equal(q.problem,undefined);assert.equal(q.month,'2026-09');assert.deepEqual(q.scores,{total:88,work:90,quality:85,collaboration:80,profit:100,talent:85});assert.equal(q.grade,'良好');
 for(const month of ['2026Q3','2026年第三季度','2026-07'])assert.equal(one({kind:'季度考核',month}).month,'2026-09',month);assert.equal(one({month:'2026-Q3'}).kind,'quarter','没有填考核周期时按月份识别');
 assert.match(one({kind:'月度考核',month:'2026-Q3'}).problem,/须为 YYYY-MM/);assert.match(one({kind:'季度考核',month:'2027-Q1'}).problem,/未来/);
 assert.match(one({profit:90}).problem,/没有公司季度利润/);assert.match(one({type:'外包'}).problem,/员工类型须为/);assert.match(one({kind:'年度'}).problem,/考核周期须为/);
 assert.match(one({kind:'转正考核',type:'正式员工'}).problem,/只用于试用期/);assert.equal(one({kind:'转正考核'}).type,'probation');
 assert.match(go([{id:'e4',month:'2026-05',total:96,quality:90}])[0].problem,/只填总分/);const p=go([{id:'e4',month:'2026-05',total:96,work:96}])[0];assert.equal(p.category,'production');assert.equal(p.scores.work,null);assert.equal(p.grade,'良好');
 // 同一个月只能有月度或季度一条；转正考核单独记录。
 assert.deepEqual(go([{id:'e2',month:'2026-09',total:80},{id:'e2',kind:'季度考核',month:'2026-Q3',total:80},{id:'e2',kind:'转正考核',month:'2026-09',total:80}]).map(r=>!!r.problem),[false,true,false]);
});
test('等级留空时按员工类型和考核周期判定；填了的保留并提示差异',()=>{
 const g=(type,kind,total,o={})=>historyGrade({type,kind,month:'2026-05',scores:{total,...o}});
 assert.deepEqual([g('regular','monthly',86),g('probation','monthly',86),g('probation','regular',78),g('production','monthly',86),g('probation','quarter',86)],['良好','达到转正分数线','基本符合需改进','不合格','良好']);
 assert.equal(g('regular','monthly',86,{work:95,quality:72}),'待改进');assert.equal(g('regular','monthly',86,{work:69,quality:95,collaboration:95}),'良好','工作事项按工作任务和跨部门合成');assert.equal(g('regular','monthly',86,{work:69,quality:95}),'不合格');
 const {s,who}=fixture(),people=historyPeople(s,who('h1')),r=matchHistoryRows(row([{id:'e1',month:'2026-05',total:86,grade:'B'},{id:'e1',month:'2026-06',total:86}]),people,{s,today:NOW});
 assert.deepEqual([r[0].grade,r[0].gradeHint,r[0].gradeAuto],['B','良好',false]);assert.deepEqual([r[1].grade,r[1].gradeAuto],['良好',true]);
});
test('导入季度、转正考核后：季度进入报告并带特有项目，转正单独列出不计入月度均值',()=>{
 const {s,who}=fixture(),put=items=>mutate(s,who('h1'),'importHistoryScores',{items}),q={personId:'e1',month:'2026-09',type:'regular',kind:'quarter',scores:{total:88,work:90,quality:85,collaboration:80,profit:100,talent:85}};
 put([q,{personId:'e2',month:'2026-09',type:'probation',kind:'regular',scores:{total:82}},{personId:'e2',month:'2026-09',type:'probation',scores:{total:76}}]);
 assert.deepEqual(s.historyScores.map(e=>[e.type,e.kind,e.grade,e.gradeAuto]),[['regular','quarter','良好',true],['probation','regular','达到转正分数线',true],['probation','monthly','基本符合需改进',true]]);
 const rep=view(s,who('h1')).reports,sep=rep.cycles.find(c=>c.month==='2026-09').records;assert.equal(sep.length,2);const x=sep.find(r=>r.employeeId==='e1');assert.equal(x.kind,'quarter');assert.equal(x.scores.profit,100);assert.equal(sep.find(r=>r.employeeId==='e2').etype,'probation');
 assert.equal(buildReport(rep,{from:'2026-09',to:'2026-09'}).total.avg,82);assert.deepEqual(rep.regulars.map(r=>[r.name,r.month,r.scores.total]),[['李四','2026-09',82]]);assert.equal(view(s,who('h2')).reports.regulars.length,0);
 // 月度替换同月的季度，不影响转正考核；员工类型以后改变，已导入的不变。
 put([{personId:'e1',month:'2026-09',type:'regular',kind:'monthly',scores:{total:70}}]);assert.equal(s.historyScores.length,3);const e=s.historyScores.find(e=>e.employeeId==='e1');assert.equal(e.kind,'monthly');assert.equal(e.replacedVersions[0].kind,'quarter');
 who('e2').staffCategory='production';assert.equal(view(s,who('h1')).reports.regulars[0].category,'staff');
 for(const [bad,why] of [[{...q,month:'2026-08'},/季度最后一个月/],[{...q,type:'x'},/员工类型无效/],[{...q,kind:'x'},/考核周期无效/],[{...q,kind:'monthly'},/没有公司季度利润/],[{personId:'e1',month:'2026-05',type:'regular',kind:'regular',scores:{total:80}},/只用于试用期/]])assert.throws(()=>put([bad]),why);
});
test('转正考核导入不影响当月的月度考核；系统已发布的转正考核以系统为准',()=>{
 const {s,who}=fixture(),item={personId:'e1',month:'2026-11',type:'probation',kind:'regular',scores:{total:82}};mutate(s,who('h1'),'importHistoryScores',{items:[item]});
 assert(view(s,who('h1')).reports.cycles.find(c=>c.month==='2026-11').records.some(r=>r.employeeId==='e1'&&r.status==='active'),'进行中的月度考核仍在报告中');
 s.cycles.push({id:'reg',month:'2026-11',regular:true});const m=s.assessments.find(a=>a.employeeId==='e2');s.assessments.push({...structuredClone(m),id:'r1',cycleId:'reg',kind:'regular',status:'published',finalScore:85});
 assert.throws(()=>mutate(s,who('h1'),'importHistoryScores',{items:[{...item,personId:'e2'}]}),/已发布/);
});
