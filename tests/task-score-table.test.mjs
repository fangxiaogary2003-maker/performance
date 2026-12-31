import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {emptyState,mutate,api,readStore,writeStore} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {adapters} from '../local/adapter.mjs';
import {feishuClient} from '../local/feishu-client.mjs';
import {taskScoreTable} from '../local/task-score-table.mjs';
import {parseBaseLink,monthText,cellText,scoreRows,scaleUnclear,taskTablePreview} from '../lib/task-score-table.mjs';
import {parseWorkSheetTable,matchWorkSheets,workSheetForms,workSheetScore,WORK_SHEET_HEADERS} from '../lib/work-sheet.mjs';

const LINK='https://demo.feishu.cn/base/LdXbbbMZfafzQLsFoArcRBvfnjd?table=tblZaW9PUET9cELA';
function fixture(month='2026-12'){
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const person=(id,name,roles=[],extra={})=>({id,name,dept:'A部',roles,active:true,...extra});
 s.people=[person('e1','张三',[],{managerId:'m',hrbpId:'h',feishuOpenId:'ou_e1'}),person('e2','李四',[],{managerId:'m',hrbpId:'h'}),person('e3','王五',[],{managerId:'m',hrbpId:'h2',feishuOpenId:'ou_e3'}),person('m','主管',['manager']),person('h','HRBP甲',['hrbp']),person('h2','HRBP乙',['hrbp']),person('admin','管理员',['admin'])];
 const admin=s.people.at(-1);mutate(s,admin,'openCycle',{month});mutate(s,admin,'saveFormRule',{name:'规则',approvalReference:'测试批准',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 const c=s.cycles[0];mutate(s,admin,'bindRule',{cycleId:c.id,ruleId:s.rules[0].id});
 return {s,c,P:id=>s.people.find(p=>p.id===id),A:id=>s.assessments.find(a=>a.employeeId===id&&a.cycleId===c.id)};
}
const snap=(names,rows,types={})=>({fields:names.map((name,i)=>({id:'f'+i,name,type:types[name]||'text'})),records:rows.map((r,n)=>({record_id:'rec'+n,fields:Object.fromEntries(r.map((v,i)=>['f'+i,v]))}))});
const who=(id,name)=>[{id,name}];

test('链接只接受飞书多维表格的数据表地址',()=>{
 assert.deepEqual(parseBaseLink(LINK+'&view=vewAbCdEf12'),{kind:'base',token:'LdXbbbMZfafzQLsFoArcRBvfnjd',tableId:'tblZaW9PUET9cELA',viewId:'vewAbCdEf12'});
 assert.equal(parseBaseLink(LINK.replace('/base/','/wiki/')).kind,'wiki');
 for(const bad of ['','abc','http://demo.feishu.cn/base/LdXbbbMZfafzQLsFo?table=tblZaW9PUET9cELA','https://feishu.cn.evil.com/base/LdXbbbMZfafzQLsFo?table=tblZaW9PUET9cELA','https://evilfeishu.cn/base/LdXbbbMZfafzQLsFo?table=tblZaW9PUET9cELA','https://demo.feishu.cn/docx/LdXbbbMZfafzQLsFo'])assert.throws(()=>parseBaseLink(bad),/完整链接/);
 assert.throws(()=>parseBaseLink('https://demo.feishu.cn/base/LdXbbbMZfafzQLsFo?table=blkIcVTo4NZWZFme'),/数据表编号/);
});
test('月份与单元格：看不出年份的月份不猜',()=>{
 assert.deepEqual(['2026年12月','2026-12','2026/12/05','202612','2026.1','12月','', '2026-13'].map(monthText),['2026-12','2026-12','2026-12','2026-12','2026-01',null,'',null]);
 assert.equal(cellText(['2026年12月'],'select'),'2026年12月');assert.equal(cellText([{text:'完成'},{text:'上线'}]),'完成上线');assert.equal(cellText('2026-12-05 00:00:00','datetime'),'2026-12-05');assert.equal(cellText(Date.UTC(2026,11,4,16),'datetime'),'2026-12-05');assert.equal(cellText(0),'0');
});
test('每人一行总分：只返回本人负责的员工，按飞书身份、月份匹配，其他人只计数',()=>{
 const {s,c,P}=fixture();
 const x=taskTablePreview(s,P('h'),c.id,snap(['员工','考核月份','工作任务得分','评分说明'],[
  [who('ou_e1','改过名'),['2026年12月'],'88.5','目标达成'],[who('ou_unknown','李四'),['2026年12月'],76,''],[who('ou_e3','王五'),['2026年12月'],60,'机密'],[who('ou_e1','张三'),['2026年11月'],50,''],[who('ou_e1','张三'),['12月'],51,'']],{员工:'user'}));
 assert.equal(x.mode,'score');assert.deepEqual(x.rows.map(r=>[r.name,r.raw,r.comment,r.problem]),[['张三','88.5','目标达成',null],['李四','76','',null]]);
 assert.deepEqual([x.others,x.otherMonth,x.badMonth,x.missing],[1,1,1,[]]);assert(!JSON.stringify(x).includes('王五'));assert(!JSON.stringify(x).includes('机密'));
});
test('同名但飞书身份不同不匹配；员工ID与姓名不一致、同一人多行、多维表格已同步的都不能导入',()=>{
 const {s,c,P,A}=fixture();
 let x=taskTablePreview(s,P('h'),c.id,snap(['姓名','得分'],[[who('ou_other','张三'),90]],{姓名:'user'}));assert.equal(x.rows.length,0);assert.equal(x.others,1);assert.equal(x.hasMonth,false);assert.deepEqual(x.missing.sort(),['张三','李四'].sort());
 x=taskTablePreview(s,P('h'),c.id,snap(['员工ID','姓名','得分'],[['e1','李四',90]]));assert.match(x.rows[0].problem,/不一致/);
 x=taskTablePreview(s,P('h'),c.id,snap(['姓名','得分'],[['李四',90],['李四',80]]));assert(x.rows.every(r=>/2 行/.test(r.problem)));
 A('e2').externalOkr={sourceId:'x'};x=taskTablePreview(s,P('h'),c.id,snap(['姓名','得分'],[['李四',90]]));assert.match(x.rows[0].problem,/多维表格/);
 assert.throws(()=>taskTablePreview(s,P('h'),c.id,snap(['姓名','分类'],[])),/工作任务得分/);assert.throws(()=>taskTablePreview(s,P('m'),c.id,snap(['姓名','得分'],[])),/没有你负责/);
});
test('计分方式：全部不超过10分时要求选择，换算后超出范围不导入',()=>{
 const row=(raw,extra={})=>({raw,comment:'',problem:null,...extra});
 assert.equal(scaleUnclear([row('8.5'),row('9')]),true);assert.equal(scaleUnclear([row('8.5'),row('90')]),false);assert.equal(scaleUnclear([row('88%')]),false);
 assert.equal(scoreRows([row('8.475')],'10')[0].score,84.75);assert.equal(scoreRows([row('0.885')],'1')[0].score,88.5);assert.equal(scoreRows([row('88.5%')])[0].score,88.5);assert.equal(scoreRows([row('0')])[0].score,0);assert.equal(scoreRows([row('91分')])[0].score,91);
 assert.match(scoreRows([row('90')],'10')[0].problem,/0—100/);assert.match(scoreRows([row('-1')])[0].problem,/0—100/);assert.match(scoreRows([row('良好')])[0].problem,/不是数字/);assert.equal(scoreRows([row('')])[0].skip,true);
});
const TASK=['事项','60%','标准','12-20','完成','2026-12-19',8,8,'',8.5,8.5,'','',''];
test('每行一项任务：按考核表导入，得分由系统计算；12月之前与缺列时说明原因',()=>{
 const {s,c,P,A}=fixture(),names=['员工','考核月份',...WORK_SHEET_HEADERS];
 const second=[...TASK];second[1]='40%';
 const x=taskTablePreview(s,P('h'),c.id,snap(names,[[who('ou_e1','张三'),'2026-12',...TASK],[who('ou_e3','王五'),'2026-12',...TASK],[who('ou_e1','张三'),'2026-12',...second]]));
 assert.equal(x.mode,'sheet');assert.equal(x.others,1);
 const g=matchWorkSheets(parseWorkSheetTable(x.table),workSheetForms(s,P('h'),c.id));assert.equal(g.length,1);assert.deepEqual(g[0].problems,[]);
 mutate(s,P('h'),'importWorkSheets',{cycleId:c.id,from:'bitable',link:LINK,items:[{id:g[0].form.id,version:0,rows:g[0].rows}]});
 assert.equal(workSheetScore(A('e1').workSheet),8.5);assert.equal(A('e1').workSheet.from,'bitable');assert.equal(s.audit.at(-1).details.link,LINK);
 assert.throws(()=>taskTablePreview(s,P('h'),c.id,snap(['员工','任务事项','权重'],[])),/缺少列：交付标准要求/);
 const old=fixture('2026-11');assert.throws(()=>taskTablePreview(old.s,old.P('h'),old.c.id,snap(names,[])),/2026年12月/);
});

test('看板任务明细的百分制列不是员工月度总分，不建议改名，普通总分表仍可导入',()=>{
 const {s,c,P}=fixture(),fields=['负责人','OKR周期（自动）','权重','上级时效评分','上级质量评分'];
 for(const label of ['百分制绩效分','百分制分数']){
  const data=snap(fields.concat(label),[[who('ou_e1','张三'),'2026年12月',0.2,8,9,17]]);
  assert.throws(()=>taskTablePreview(s,P('h'),c.id,data),/任务明细表.*看板.*无需改列名/);
 }
 const normal=snap(['负责人','考核月份','工作任务得分'],[[who('ou_e1','张三'),'2026-12',89]]);
 assert.equal(taskTablePreview(s,P('h'),c.id,normal).rows[0].raw,'89');
 assert.throws(()=>parseBaseLink(LINK.replace('tblZaW9PUET9cELA','blkIcVTo4NZWZFme')),/看板链接/);
});
test('旧窗口遇到已关联的个人考核单只提示状态，按本人管辖范围与月份隔离',async()=>{
 const {s,c,P,A}=fixture(),target=A('e1'),link=LINK+'&view=vewAbCdEf12';
 target.externalOkr={sourceId:'demo',dashboardOrigin:'waiting',state:'incomplete',score:null};
 const before=structuredClone(s),body={cycleId:c.id,assessmentId:target.id,link};
 let calls=0;
 const service=taskScoreTable({client:{readReview:async()=>{calls++;throw Error('unexpected');}}});
 const reply=await service.preview(s,P('h'),body);
 assert.equal(reply.mode,'linked');assert.match(reply.message,/张三 2026-12.*已关联飞书绩效总分看板/);
 assert.deepEqual(Object.keys(reply).sort(),['message','mode']);
 for(const [u,b] of [['h2',body],['admin',body],['h',{...body,cycleId:'other'}],['h',{...body,assessmentId:'bogus'}]])
  await assert.rejects(service.preview(s,P(u),b),e=>e.status===403&&!e.message.includes('张三'));
 assert.equal(calls,0);assert.deepEqual(s,before);
});
async function server({deny,wiki}={}){
 const f=fixture(),env=await adapters(resolve('work/task-table-'+crypto.randomUUID())),row=await readStore(env.DB,'company',false);await writeStore(env.DB,'company',row.revision,f.s);
 const fields=[{id:'f_who',name:'员工',type:'user'},{id:'f_month',name:'考核月份',type:'select'},{id:'f_score',name:'工作任务得分',type:'number'},{id:'f_pay',name:'薪资',type:'number'}],calls=[];
 const transport=async(url,options)=>{const u=new URL(url);calls.push([options.method||'GET',u]);
  if(u.host==='accounts.feishu.cn')return Response.json({code:0,access_token:'t',scope:''});
  if(u.pathname.includes('/wiki/'))return wiki?Response.json({code:0,data:{node:{obj_type:'bitable',obj_token:'RealBaseToken1'}}}):Response.json({code:99991672},{status:400});
  if(deny)return Response.json({code:91403},{status:403});
  if(u.pathname.endsWith('/fields'))return Response.json({code:0,data:{fields,total:4}});
  const ids=u.searchParams.getAll('field_id');return Response.json({code:0,data:{fields:ids.map(i=>fields.find(f=>f.id===i).name),field_id_list:ids,field_type_list:ids.map(i=>fields.find(f=>f.id===i).type),record_id_list:['rec1','rec2'],data:[[who('ou_e1','张三'),['2026年12月'],88.5],[who('ou_e3','王五'),['2026年12月'],70]],rev:1,timezone:'Asia/Shanghai',has_more:false}});};
 env.TASK_TABLE=taskScoreTable({client:feishuClient({appId:'cli',appSecret:'s',transport,retryDelays:[]})});
 const post=async(path,body,id='h')=>{const {revision}=await readStore(env.DB,'company',false);const r=await api(new Request('https://example.test/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,...body})}),env,{key:'company',userId:id,demo:false});return {status:r.status,...await r.json()};};
 return {f,env,post,calls};
}
test('接口：读取→导入走通；只读必要的列、不写飞书、不改绩效数据；非HRBP不能读取',async()=>{
 const {f,env,post,calls}=await server(),cycleId=f.c.id,before=(await readStore(env.DB,'company',false)).revision;
 for(const id of ['e1','m','admin'])assert.equal((await post('task-table/preview',{cycleId,link:LINK},id)).status,403);assert.equal(calls.length,0);
 const x=await post('task-table/preview',{cycleId,assessmentId:f.A('e1').id,link:LINK});assert.equal(x.status,200,x.error);assert.deepEqual(x.rows.map(r=>[r.name,r.raw]),[['张三','88.5']]);assert.equal(x.others,1);
 assert.equal((await readStore(env.DB,'company',false)).revision,before);
 const open=calls.filter(([,u])=>u.host==='open.feishu.cn');assert(open.length&&open.every(([m])=>m==='GET'));assert(open.every(([,u])=>!u.searchParams.getAll('field_id').includes('f_pay')));
 const r=scoreRows(x.rows)[0],saved=await post('importHrbpOkr',{cycleId,from:'bitable',link:LINK,items:[{id:r.id,score:r.score,comment:r.comment}]});assert.equal(saved.status,200,saved.error);
 const s=(await readStore(env.DB,'company',false)).state,e=s.assessments.find(a=>a.id===r.id).hrbpOkrEvaluation;assert.equal(e.score,88.5);assert.equal(e.source,'bitable');
});
test('接口：没有权限、知识库链接、未接入飞书时给出可操作的提示',async()=>{
 const a=await server({deny:true}),cycleId=a.f.c.id;assert.match((await a.post('task-table/preview',{cycleId,link:LINK})).error,/添加文档应用/);
 const wikiLink=LINK.replace('/base/','/wiki/');assert.match((await a.post('task-table/preview',{cycleId,link:wikiLink})).error,/知识库/);
 const b=await server({wiki:true}),x=await b.post('task-table/preview',{cycleId:b.f.c.id,link:wikiLink});assert.equal(x.status,200,x.error);assert(b.calls.some(([,u])=>u.pathname.includes('/bases/RealBaseToken1/')));
 b.env.TASK_TABLE=null;assert.equal((await b.post('task-table/preview',{cycleId:b.f.c.id,link:LINK})).status,409);
});
