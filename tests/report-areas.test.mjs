import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildReport,personSummaries,personReport,rankBy,monthStats,itemStats,deptMonthMatrix} from '../lib/performance-report.mjs';
// 绩效报告四个区域的统计：员工报告、均值分析、单项得分（部门报告见 performance-report.test.mjs）。
const S=(total,work=null,quality=null,collaboration=null)=>({total,work,quality,collaboration});
const r=(id,emp,name,path,scores,status='published')=>({id,employeeId:emp,name,path,status,grade:status==='active'?'':'B',scores:status==='active'?null:scores});
const rep={scope:'company',cycles:[
 {cycleId:'c10',month:'2026-10',records:[r('a1','u1','甲',['研发中心','前端组'],S(90,92,88,80)),r('a2','u2','乙',['研发中心','后端组'],S(70,70,70,70)),r('a3','u3','丙',['销售中心','华南'],S(80,80,80,null)),r('a4','u4','丁',['研发中心','前端组'],null,'active')]},
 {cycleId:'c11',month:'2026-11',records:[r('b1','u1','甲',['研发中心','前端组'],S(94,96,90,90)),r('b2','u2','乙',['研发中心','后端组'],S(60,60,60,60)),r('b3','u3','丙',['销售中心','华南'],S(80,80,80,null),'imported'),r('b4','u4','丁',['研发中心','前端组'],S(70,70,70,70))]}]};
const all=buildReport(rep,{from:'2026-10',to:'2026-11'}).records;

test('员工汇总：按人平均各项，进行中的考核单不计入；排名并列同名次',()=>{
 const ps=personSummaries(all),get=id=>ps.find(p=>p.employeeId===id);
 assert.deepEqual(get('u1').avg,{total:92,work:94,quality:89,collaboration:85});assert.equal(get('u1').months,2);assert.equal(get('u4').months,1,'only the finished November form');
 assert.equal(get('u3').avg.collaboration,null);assert.equal(get('u1').best,94);assert.equal(get('u1').worst,90);
 const {rank,count}=rankBy(ps);assert.equal(count,4);assert.deepEqual(['u1','u3','u4','u2'].map(id=>rank.get(id)),[1,2,3,4]);
 const tie=rankBy([{employeeId:'x',avg:{total:80}},{employeeId:'y',avg:{total:80}},{employeeId:'z',avg:{total:70}}]);assert.deepEqual(['x','y','z'].map(i=>tie.rank.get(i)),[1,1,3]);
});

test('员工报告：逐月得分附部门均值与全员均值，部门内与全员排名',()=>{
 const p=personReport(all,'u1');
 assert.equal(p.department,'研发中心 > 前端组');assert.deepEqual(p.months.map(m=>[m.month,m.scores?.total,m.deptAvg,m.allAvg]),[['2026-10',90,90,80],['2026-11',94,82,76]]);
 assert.deepEqual(p.rank,{overall:1,overallOf:4,dept:1,deptOf:2});assert.equal(p.deptAvg.total,84.7);
 const d=personReport(all,'u4');assert.equal(d.months.length,2);assert.equal(d.months[0].status,'active');assert.equal(d.rank.dept,2);
 assert.equal(personReport(all,'nobody'),null);
});

test('均值分析：每月均值 / 中位数 / 最高 / 最低；部门 × 月份矩阵',()=>{
 const m=monthStats(all);
 assert.deepEqual(m.map(x=>[x.month,x.people,x.finished,x.avg,x.median,x.max,x.min]),[['2026-10',4,3,80,80,90,70],['2026-11',4,4,76,75,94,60]]);
 assert.equal(m[0].items.collaboration,75);
 const top=deptMonthMatrix(all,0);assert.deepEqual(top.months,['2026-10','2026-11']);
 assert.deepEqual(top.rows.map(x=>[x.name,x.cells['2026-10'],x.cells['2026-11'],x.avg,x.count]),[['销售中心',80,80,80,2],['研发中心',80,74.7,76.8,5]],'sorted by pinyin');
 assert.deepEqual(deptMonthMatrix(all,1).rows.map(x=>x.name),['后端组','华南','前端组']);
});

test('单项得分：分布、部门均值从高到低、员工排名；无数据的人不排名',()=>{
 const t=itemStats(all,'total',1);
 assert.equal(t.count,7);assert.equal(t.max,94);assert.deepEqual(t.bins.map(b=>b.label+':'+b.count),['60—69:1','70—79:2','80—89:2','90+:2']);
 assert.deepEqual(t.departments.map(d=>[d.name,d.avg]),[['销售中心',80],['研发中心',76.8]]);
 assert.deepEqual(t.ranking.map(p=>[p.name,p.rank,p.value]),[['甲',1,92],['丙',2,80],['丁',3,70],['乙',4,65]]);
 const c=itemStats(all,'collaboration',2);assert.equal(c.count,5);assert(!c.ranking.some(p=>p.employeeId==='u3'),'丙 has no 跨部门 score');
 assert.deepEqual(c.departments.map(d=>d.name),['前端组','后端组']);
 assert.equal(itemStats([], 'total').count,0);assert.deepEqual(itemStats([],'total').bins,[]);
});

test('员工报告：进行中考核单的部门路径与已出结果不同时，按最近已出结果的部门排名',()=>{
 const x={cycles:[{month:'2026-10',records:[r('a','u1','甲',['前端组'],S(90)),r('b','u2','乙',['前端组'],S(80))]},{month:'2026-11',records:[r('c','u1','甲',['研发中心','前端组'],null,'active')]}]};
 const p=personReport(buildReport(x).records,'u1');assert.equal(p.department,'前端组');assert.deepEqual(p.rank,{overall:1,overallOf:2,dept:1,deptOf:2});assert.equal(p.deptAvg.total,85);
});
