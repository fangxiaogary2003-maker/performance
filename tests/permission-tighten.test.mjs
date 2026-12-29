import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {canReadFull,canReadArchive} from '../lib/data-access.mjs';
import {departmentTree,canManageDepartment} from '../lib/org-structure.mjs';
import {suggestProblem} from '../lib/score-adjust.mjs';
// 研发部(rd) > 前端组(fe)。boss 管 lead、peer；lead 管 dev；dev 管 junior；peer 管 other。
function fixture(rules=[]){
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const D={rd:[['rd'],'研发部'],fe:[['fe','rd'],'研发部 > 前端组'],hr:[['hr'],'人力部'],top:[['top'],'总经办']};
 const P=(id,d,roles,managerId,hrbpId=null)=>({id,name:'名'+id,dept:D[d][1].split(' > ').at(-1),departmentId:D[d][0][0],departmentPathIds:D[d][0],departmentPath:D[d][1],roles,active:true,managerId,feishuManagerId:managerId,hrbpId,hrbpAssignmentSource:'manual',hrdId:null,feishuOpenId:'ou_'+id});
 s.people=[P('admin','top',['admin'],null),P('boss','rd',['manager'],'admin','h1'),P('lead','rd',['manager'],'boss','h1'),P('peer','rd',['manager'],'boss','h2'),P('dev','fe',['manager'],'lead','h1'),P('junior','fe',[],'dev','h1'),P('other','rd',[],'peer','h2'),P('h1','hr',['hrbp'],'admin','h2'),P('h2','hr',['hrbp'],'admin','h1'),P('clerk','hr',[],'admin','h1')];
 s.hrbpRules=rules;const person=id=>s.people.find(p=>p.id===id);mutate(s,person('admin'),'openCycle',{month:'2026-12'});
 const form=id=>s.assessments.find(a=>a.employeeId===id);return {s,person,form,sees:(u,id)=>canReadFull(s,person(u),form(id)),act:(u,x,b)=>mutate(s,person(u),x,b)};
}
test('同部门的上级和平级：看不到对方的考核，只看自己管辖的人',()=>{
 const f=fixture();assert.deepEqual(['boss','peer','other','dev','junior'].map(id=>f.sees('lead',id)),[false,false,false,true,true]);
 assert.deepEqual(['lead','peer','dev','junior','other'].map(id=>f.sees('boss',id)),[true,true,true,true,true]);
 const v=view(f.s,f.person('lead'),false);assert.deepEqual(v.assessments.map(a=>a.employeeId).sort(),['dev','junior','lead']);
 for(const id of ['boss','peer','other'])assert.ok(!v.reports?.cycles?.some(c=>c.records?.some(r=>r.employeeId===id)),id);
 // 发布后同样看不到。
 f.form('boss').status='published';f.form('peer').status='archived';assert.equal(f.sees('lead','boss'),false);assert.equal(f.sees('lead','peer'),false);
 assert.equal(canReadArchive(f.s,f.person('lead'),{employeeId:'peer',snapshot:{assessment:f.form('peer')}}),false);
 assert.equal(view(f.s,f.person('lead'),false).results.some(r=>['boss','peer'].includes(r.employeeId)),false);
});
test('担任部门负责人：看得到本部门的人，但不含本人的上级，也不能给上级提加减分建议',()=>{
 const f=fixture();f.s.departmentSettings=[{departmentId:'rd',departmentName:'研发部',headId:'lead'}];
 assert.deepEqual(['peer','other','dev','boss'].map(id=>f.sees('lead',id)),[true,true,true,false]);
 assert.equal(suggestProblem(f.s,f.person('lead'),f.form('peer')),null);assert.match(suggestProblem(f.s,f.person('lead'),f.form('boss')),/仅该员工/);
});
test('员工调到别的部门、换了上级后，原来隔级的上级仍能看任上的考核',()=>{
 const f=fixture();Object.assign(f.person('junior'),{dept:'人力部',departmentId:'hr',departmentPathIds:['hr'],departmentPath:'人力部',managerId:'h1'});assert.equal(f.form('junior').managerId,'dev');
 assert.equal(f.sees('lead','junior'),true);assert.equal(f.sees('peer','junior'),false);
});
test('部门没有设置HRBP时，负责全部人员的HRBP才能设置',()=>{
 const f=fixture(),can=(u,id)=>canManageDepartment(f.s,f.person(u),departmentTree(f.s),id);
 assert.deepEqual([can('h1','rd'),can('h2','rd'),can('h1','fe'),can('h1','hr'),can('admin','rd')],[false,false,true,false,true]);
 assert.throws(()=>f.act('h1','setDepartment',{departmentId:'rd',headId:'lead',hrbpIds:['h1']}),/须负责部门全部人员/);
 f.act('h1','setDepartment',{departmentId:'fe',headId:'dev',hrbpIds:['h1']});assert.equal(f.person('junior').managerId,'dev');
 assert.equal(view(f.s,f.person('h1'),false).org.departments.find(d=>d.id==='rd').canManage,false);
});
test('HRBP的部门设置不能影响本人；管理员不受限制',()=>{
 const f=fixture([{departmentId:'hr',departmentName:'人力部',hrbpId:'h1'},{departmentId:'fe',departmentName:'前端组',hrbpId:'h1'}]),before=JSON.stringify(f.s);
 assert.throws(()=>f.act('h1','setDepartment',{departmentId:'fe',headId:'h1',hrbpIds:['h1']}),/不能把自己设为部门负责人/);
 assert.throws(()=>f.act('h1','setDepartment',{departmentId:'hr',headId:'h2',hrbpIds:['h1']}),/改变你本人的直属上级/);
 assert.equal(JSON.stringify(f.s),before);
 f.person('h1').hrbpAssignmentSource='department_rule';f.person('clerk').roles=['hrbp'];
 assert.throws(()=>f.act('h1','setDepartment',{departmentId:'hr',headId:null,hrbpIds:['clerk']}),/改变你本人的HRBP/);
 f.act('admin','setDepartment',{departmentId:'hr',headId:'h2',hrbpIds:['h1']});assert.equal(f.person('h1').managerId,'h2');
});
