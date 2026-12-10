import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deptTree} from '../lib/department-tree.mjs';
test('考核进度名单按一级部门、二级部门、员工分组；一级直属员工排在前，三级部门保留在员工行',()=>{
 const rows=[{name:'丙',departmentPath:'产品中心 > 品牌市场部 > 内容组',published:false},{name:'甲',departmentPath:'产品中心 > 产品设计部',published:true},{name:'乙',departmentPath:'产品中心 > 产品设计部',published:false},{name:'丁',departmentPath:'产品中心',published:false},{name:'戊',department:'人力资源部',published:false},{name:'己',published:false}];
 const tree=deptTree(rows);
 assert.deepEqual(tree.map(d=>d.name),['产品中心','人力资源部','未设置部门']);
 const p=tree[0];assert.deepEqual(p.direct.map(x=>x.name),['丁']);assert.deepEqual(p.subs.map(s=>s.name),['产品设计部','品牌市场部']);
 assert.deepEqual(p.subs[0].list.map(x=>x.name),['乙','甲'],'unfinished first');assert.equal(p.subs[1].list[0].subPath,'内容组');assert.equal(p.all.length,4);
});
