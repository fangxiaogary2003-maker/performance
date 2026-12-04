import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewerSelectionState} from '../lib/reviewer-selection.mjs';
const person=(id,name,dept,active=true)=>({id,name,dept,active});
function fixture(){
 const people=[person('employee','被考核员工','研发'),person('same','同部门同事','研发'),person('one','李婷婷','人力资源部'),person('two','另一位评分人','生产'),person('inactive','已停用评分人','采购',false),person('third','ALICE','财务')];
 return {people,reviewerCandidates:people.filter(p=>p.active).map(p=>({...p}))};
}
const subjects=[{id:'assessment',employeeId:'employee',department:'研发'}];
test('搜索只改变候选名单，两个已选评分人的顺序、位置和有效状态保持不变',()=>{
 const data=fixture(),ids=['two','one'],before=JSON.stringify({data,ids});const result=reviewerSelectionState(data,subjects,ids,'李婷婷');
 assert.deepEqual(result.entries.map(p=>p.id),ids);assert.deepEqual(result.entries.map(p=>p.index),[0,1]);assert.deepEqual(result.candidates.map(p=>p.id),['one']);assert(result.canSave);assert.equal(JSON.stringify({data,ids}),before);
});
test('隐藏在搜索结果之外的停用评分人仍作为已选项显示并阻止保存',()=>{
 const result=reviewerSelectionState(fixture(),subjects,['inactive','one'],'李婷婷');
 assert.equal(result.entries.length,2);assert.equal(result.entries[0].name,'已停用评分人');assert.equal(result.entries[0].problem,'inactive');assert(result.issues.some(x=>x.includes('已停用评分人')&&x.includes('停用')));assert(!result.canSave);assert.deepEqual(result.candidates.map(p=>p.id),['one']);
});
test('不存在的已分派编号不会被自动删除或替换，明确标记后阻止保存',()=>{
 const ids=['missing','one'],result=reviewerSelectionState(fixture(),subjects,ids);
 assert.deepEqual(result.entries.map(p=>p.id),ids);assert.equal(result.entries[0].name,'未找到人员');assert.equal(result.entries[0].problem,'missing');assert(result.issues.some(x=>x.includes('人员不存在')));assert(!result.canSave);
});
test('仅供展示的人员引用不能扩大可选名单或被当成有效候选',()=>{
 const data=fixture();data.reviewerCandidates=data.reviewerCandidates.filter(p=>p.id!=='two');const result=reviewerSelectionState(data,subjects,['two','one']);
 assert.equal(result.entries[0].name,'另一位评分人');assert.equal(result.entries[0].problem,'unavailable');assert(!result.canSave);assert(!result.candidates.some(p=>p.id==='two'));
});
test('重复的两个位置保留供用户明确移除，但不满足两位不同评分人要求',()=>{
 const ids=['one','one'],result=reviewerSelectionState(fixture(),subjects,ids);
 assert.deepEqual(result.entries.map(p=>p.id),ids);assert.equal(result.entries.length,2);assert(result.issues.some(x=>x.includes('重复')));assert(!result.canSave);
});
test('本人、同部门和未配置部门的人员不成为有效候选',()=>{
 const data=fixture();data.people.push(person('no-dept','待维护人员',''));data.reviewerCandidates.push(person('no-dept','待维护人员',''));
 for(const [id,problem]of [['employee','self'],['same','same_department'],['no-dept','department_missing']]){const result=reviewerSelectionState(data,subjects,[id,'one']);assert.equal(result.entries[0].problem,problem);assert(!result.canSave);assert(!result.candidates.some(p=>p.id===id));}
});
test('批量分派必须对每个考核对象均来自异部门，不能只检查第一个员工',()=>{
 const batch=[...subjects,{id:'other',employeeId:'another-employee',department:'生产'}],result=reviewerSelectionState(fixture(),batch,['two','one']);
 assert.equal(result.entries[0].problem,'same_department');assert(!result.canSave);assert(reviewerSelectionState(fixture(),batch,['third','one']).canSave);
});
test('名单刷新后的停用状态立即阻止保存，不改写已选结果或原分派',()=>{
 const data=fixture(),ids=['one','two'];assert(reviewerSelectionState(data,subjects,ids).canSave);data.people.find(p=>p.id==='two').active=false;
 const result=reviewerSelectionState(data,subjects,ids);assert(!result.canSave);assert.equal(result.entries[1].problem,'inactive');assert.deepEqual(ids,['one','two']);
});
test('明确的空候选目录不回退到展示人员，旧部署未提供目录时兼容有效人员名单',()=>{
 const data=fixture();assert(!reviewerSelectionState({...data,reviewerCandidates:[]},subjects,['one','two']).canSave);assert(reviewerSelectionState({people:data.people},subjects,['one','two']).canSave);
});
test('有效考核对象和恰好两个有效评分人同时满足才允许保存',()=>{
 const data=fixture();for(const ids of [[],['one'],['one','two','third']])assert(!reviewerSelectionState(data,subjects,ids).canSave);assert(!reviewerSelectionState(data,[],['one','two']).canSave);assert(reviewerSelectionState(data,subjects,['one','two']).canSave);
});
test('无匹配搜索仍保留已选项，姓名搜索支持大小写和全角输入',()=>{
 const data=fixture(),none=reviewerSelectionState(data,subjects,['one','two'],'不存在的姓名');assert.equal(none.candidates.length,0);assert.equal(none.entries.length,2);assert(none.canSave);assert.deepEqual(reviewerSelectionState(data,subjects,[],' ａｌｉｃｅ ').candidates.map(p=>p.id),['third']);
});
