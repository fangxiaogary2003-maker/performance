import {test} from 'node:test';
import assert from 'node:assert/strict';
import {completedResults} from '../lib/completed-results.mjs';
// 考核进度与汇总 → 已完成考核
const row=(id,o={})=>({id,name:id,department:'部',departmentPath:o.path||'部',published:false,scoringReady:false,status:'流程未完成',score:null,grade:'',metrics:{},...o});
const rows=[row('甲',{published:true,status:'已发布',score:92,grade:'优秀',metrics:{work:95,quality:88,okr:9.5,collaboration:8,bonus:0},publishedAt:'2026-12-05T02:00:00Z',path:'B部'}),
 row('乙',{scoringReady:true,status:'评分齐全待发布',score:78,grade:'合格',metrics:{work:80,quality:75},path:'A部'}),
 row('丙'),row('丁',{scoringReady:true,participationStatus:'本月免考'})];
test('只列出评分齐全或已发布的员工，并汇总人数、平均分和等级分布',()=>{
 const {stats,rows:list}=completedResults(rows);
 assert.deepEqual(list.map(r=>r.name),['甲','乙']);
 assert.deepEqual(stats,{count:2,published:1,pending:1,average:85,grades:{优秀:1,合格:1}});
 assert.equal(list[0].work,95);assert.equal(list[1].okr,null);assert.equal(list[1].status,'评分齐全待发布');
});
test('按发布状态筛选、搜索与排序',()=>{
 assert.deepEqual(completedResults(rows,{view:'published'}).rows.map(r=>r.name),['甲']);
 assert.deepEqual(completedResults(rows,{view:'pending'}).rows.map(r=>r.name),['乙']);
 assert.deepEqual(completedResults(rows,{query:'A部'}).rows.map(r=>r.name),['乙']);
 assert.deepEqual(completedResults(rows,{sort:'score_asc'}).rows.map(r=>r.name),['乙','甲']);
 assert.deepEqual(completedResults(rows,{sort:'dept'}).rows.map(r=>r.name),['乙','甲']);
});
