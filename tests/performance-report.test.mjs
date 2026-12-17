import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildReport,departmentOptions,deptKey} from '../lib/performance-report.mjs';
// Report records as the server sends them: person × month with the department chain.
const rec=(id,emp,name,path,month,scores,status='published',grade='B')=>({id,employeeId:emp,name,path,status,grade:status==='active'?'':grade,scores:status==='active'?null:scores,_m:month});
const S=(total,work,quality,collaboration)=>({total,work,quality,collaboration});
const rows=[
 rec('a1','u1','甲',['研发中心','前端组','A小队'],'2026-10',S(90,92,88,85)),
 rec('a2','u2','乙',['研发中心','后端组'],'2026-10',S(70,72,68,60)),
 rec('a3','u3','丙',['销售中心','华南'],'2026-10',S(80,80,80,80)),
 rec('b1','u1','甲',['研发中心','前端组','A小队'],'2026-11',S(94,96,90,90)),
 rec('b2','u2','乙',['研发中心','后端组'],'2026-11',S(60,62,58,50)),
 rec('b3','u3','丙',['销售中心','华南'],'2026-11',null,'active'),
];
const rep={scope:'company',cycles:['2026-10','2026-11'].map(m=>({cycleId:'c'+m,month:m,due:'',excluded:1,records:rows.filter(r=>r._m===m)}))};
test('公司级、单月：汇总全部人员，并与前一个月对比',()=>{
 const r=buildReport(rep,{from:'2026-11',to:'2026-11'});
 assert.deepEqual(r.months,['2026-11']);assert.deepEqual(r.prevMonths,['2026-10']);
 assert.equal(r.people,3);assert.equal(r.published,2);assert.equal(r.inProgress,1);assert.equal(r.total.avg,77);assert.equal(r.prev.total.avg,80);assert.equal(r.excluded,1);
 assert.deepEqual(r.departments.map(d=>d.name).sort(),['研发中心','销售中心'].sort());
});
test('部门层级：一级部门列出各中心；选中研发中心后按二级部门对比',()=>{
 const recs=rep.cycles.flatMap(c=>c.records);
 assert.deepEqual(departmentOptions(recs,1).sort(),['研发中心','销售中心'].sort());
 assert.equal(departmentOptions(recs,3).length,1);
 assert.equal(deptKey(['研发中心','前端组','A小队'],2),'研发中心 > 前端组');
 const r=buildReport(rep,{from:'2026-10',to:'2026-11',level:1,dept:'研发中心'});
 assert.equal(r.people,2);assert.equal(r.forms,4);assert.equal(r.excluded,null);
 assert.deepEqual(r.departments.map(d=>d.name),['后端组','前端组']);
 assert.equal(r.items.work,Math.round((92+72+96+62)/4*10)/10);
 assert.equal(r.trend.length,2);assert.equal(r.trend[1].total,77);
});
test('员工选择与时间段：只统计所选员工、所选月份',()=>{
 const r=buildReport(rep,{from:'2026-10',to:'2026-11',employees:['u1']});
 assert.equal(r.people,1);assert.equal(r.forms,2);assert.equal(r.total.avg,92);assert.equal(r.top[0].month,'2026-11');
 assert.ok(r.records.every(x=>x.employeeId==='u1'));
 const none=buildReport(rep,{from:'2026-12',to:'2026-12'});assert.equal(none.forms,0);assert.equal(none.prev,null);
});
test('需关注名单：职员任何一项低于75分（总分、工作任务、综合素质、跨部门），按最低项从低到高',()=>{
 const r=buildReport(rep,{from:'2026-10',to:'2026-11'});
 assert.deepEqual(r.attention.map(x=>x.id),['b2','a2']);assert.equal(r.top[0].id,'b1');
 assert.deepEqual(r.attention[0].low.map(x=>x.label),['总分','工作任务得分','综合素质得分','跨部门得分']);
 assert.ok(r.attention[1].low.length>=1&&r.attention[1].low.every(x=>x.score<75));
 assert.ok(r.records.filter(x=>x.scores&&!r.attention.some(a=>a.id===x.id)).every(x=>Object.values(x.scores).every(v=>typeof v!=='number'||v>=75)));
 assert.deepEqual(buildReport(rep,{from:'2026-10',to:'2026-11',attentionBelow:70}).attention.map(x=>x.id),['b2'],'产线：只看总分阈值');
});

test('月份选择只显示到当前考核月份：12月工作要到1月才出现；已选中的月份保留',async()=>{
 const {visibleCycles}=await import('../lib/assessment-period.mjs');
 const cs=[{id:'c10',month:'2026-10'},{id:'c11',month:'2026-11'},{id:'c12',month:'2026-12'}];
 assert.deepEqual(visibleCycles(cs,'2026-11','c11').map(c=>c.id),['c11','c10']);
 assert.deepEqual(visibleCycles(cs,'2026-12','c12').map(c=>c.id),['c12','c11','c10']);
 assert.deepEqual(visibleCycles(cs,'2026-11','c12').map(c=>c.id),['c12','c11','c10']);
 assert.deepEqual(visibleCycles([{id:'c12',month:'2026-12'}],'2026-11','').map(c=>c.id),['c12']);
});
