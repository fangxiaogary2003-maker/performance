import {test} from 'node:test';
import {buildReport} from '../lib/performance-report.mjs';
import assert from 'node:assert/strict';
import {emptyState,view,mutate} from '../lib/performance.mjs';
import {departmentTree} from '../lib/org-structure.mjs';
import {mergeDirectory} from '../lib/feishu-directory.mjs';
import {applyHrbpRules} from '../lib/hrbp-routing.mjs';
import {canReadFull} from '../lib/data-access.mjs';

// 研发中心(rd) > 前端组(fe) > 组件小组(cmp); 财务部(fin); 人力资源部(hr); 总经办(ceo).
function fixture(){
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const D={rd:[['rd'],'研发中心'],fe:[['fe','rd'],'研发中心 > 前端组'],cmp:[['cmp','fe','rd'],'研发中心 > 前端组 > 组件小组'],fin:[['fin'],'财务部'],hr:[['hr'],'人力资源部'],ceo:[['ceo'],'总经办']};
 const P=(id,name,d,roles,managerId=null)=>({id,name,dept:D[d][1].split(' > ').at(-1),departmentId:D[d][0][0],departmentPathIds:D[d][0],departmentPath:D[d][1],roles,active:true,managerId,feishuManagerId:managerId,hrbpId:null,hrdId:null,feishuOpenId:'ou_'+id});
 s.people=[P('admin','管理员','hr',['admin']),P('ceo','总经理','ceo',['viewer']),P('hrbpA','HRBP甲','hr',['hrbp'],'ceo'),P('hrbpB','HRBP乙','hr',['hrbp'],'ceo'),
  P('mgrR','研发负责人','rd',['manager'],'ceo'),P('feLead','前端组长','fe',['manager'],'mgrR'),P('e1','员工一','cmp',[],'feLead'),P('e2','员工二','fe',[],'feLead'),P('f1','财务一','fin',[],'ceo')];
 s.hrbpRules=[{departmentId:'rd',departmentName:'研发中心',hrbpId:'hrbpA'},{departmentId:'fin',departmentName:'财务部',hrbpId:'hrbpB'},{departmentId:'hr',departmentName:'人力资源部',hrbpId:'hrbpA'},{departmentId:'ceo',departmentName:'总经办',hrbpId:'hrbpB'}];
 s.people.find(p=>p.id==='hrbpA').hrbpId='hrbpB';s.people.find(p=>p.id==='hrbpA').hrbpAssignmentSource='manual';
 applyHrbpRules(s);
 const person=id=>s.people.find(p=>p.id===id);
 s.cycles=[{id:'c10',month:'2026-10',due:'2026-11-07'},{id:'c11',month:'2026-11',due:'2026-12-07'}];
 for(const c of s.cycles)mutate(s,person('admin'),'enrollCycle',{cycleId:c.id});
 const form=(id,c='c11')=>s.assessments.find(a=>a.cycleId===c&&a.employeeId===id);
 return {s,person,form};
}

test('架构：按飞书部门树生成一级/二级/三级部门及人数',()=>{
 const {s,person}=fixture(),org=view(s,person('admin'),false).org,d=id=>org.departments.find(x=>x.id===id);
 assert.deepEqual([d('rd').level,d('fe').level,d('cmp').level],[1,2,3]);assert.equal(d('cmp').levelName,'三级部门');
 assert.equal(d('rd').memberCount,4);assert.equal(d('fe').directCount,2);assert.equal(d('fe').parentId,'rd');
 assert.equal(d('fe').effectiveHrbpName,'HRBP甲');assert.equal(d('fe').hrbpInherited,true);
 assert.equal(view(s,person('e1'),false).org,null);
});

test('架构权限：管理员全部、HRBP只能设置自己负责的部门，主管和员工不能设置',()=>{
 const {s,person}=fixture(),nodes=departmentTree(s);
 const org=view(s,person('hrbpA'),false).org,can=id=>org.departments.find(x=>x.id===id).canManage;
 assert.equal(can('fe'),true);assert.equal(can('cmp'),true);assert.equal(can('fin'),false);assert(nodes.has('fin'));
 assert.throws(()=>mutate(s,person('hrbpA'),'setDepartment',{departmentId:'fin',headId:'f1'}),/仅管理员或该部门的HRBP/);
 assert.throws(()=>mutate(s,person('mgrR'),'setDepartment',{departmentId:'rd',headId:'mgrR'}),/仅管理员或该部门的HRBP/);
 assert.throws(()=>mutate(s,person('admin'),'setDepartment',{departmentId:'nope',headId:'mgrR'}),/部门不存在/);
 assert.throws(()=>mutate(s,person('admin'),'setDepartment',{departmentId:'rd',headId:null,hrbpId:'hrbpA'}),/没有变化/);
});

test('部门负责人成为默认直属上级，本期未发布考核单同步，原评分进入历史；手动上级不受影响',()=>{
 const {s,person,form}=fixture();
 form('e1').qualityEvaluations={manager:{scores:{a:5},actorId:'feLead'}};
 person('e2').managerAssignmentSource='manual';
 form('e1','c10').status='published';
 mutate(s,person('hrbpA'),'setDepartment',{departmentId:'fe',headId:'mgrR',hrbpId:null,note:'组织调整'});
 assert.equal(person('e1').managerId,'mgrR');assert.equal(person('e1').managerAssignmentSource,'department_head');
 assert.equal(person('feLead').managerId,'mgrR');assert.equal(person('e2').managerId,'feLead');assert.equal(person('mgrR').managerId,'ceo');
 assert.equal(form('e1').managerId,'mgrR');assert.equal(form('e1').managerSource,'department_head');assert.deepEqual(form('e1').qualityEvaluations,{});assert.equal(form('e1').qualityEvaluationHistory.length,1);
 assert.equal(form('e1','c10').managerId,'feLead');
 // A Feishu sync keeps the department head; removing the head restores the Feishu leader.
 mergeDirectory(s,s.people.map(p=>({openId:p.feishuOpenId,name:p.name,dept:p.dept,departmentId:p.departmentId,departmentPathIds:p.departmentPathIds,departmentPath:p.departmentPath,active:true,leaderOpenId:p.feishuManagerId?'ou_'+p.feishuManagerId:null})));
 assert.equal(person('e1').managerId,'mgrR');
 mutate(s,person('admin'),'setDepartment',{departmentId:'fe',headId:null,hrbpId:null});
 assert.equal(person('e1').managerId,'feLead');assert.equal(person('e1').managerAssignmentSource,undefined);assert.equal(form('e1').managerId,'feLead');
});

test('部门HRBP按规则生效（含下级部门），本期考核单同步；负责人可查看本部门及下级结果',()=>{
 const {s,person,form}=fixture();
 mutate(s,person('admin'),'setDepartment',{departmentId:'fe',headId:'hrbpB',hrbpId:'hrbpB'});
 assert.equal(person('e1').hrbpId,'hrbpB');assert.equal(person('e2').hrbpId,'hrbpB');assert.equal(person('mgrR').hrbpId,'hrbpA');
 assert.equal(form('e1').hrbpId,'hrbpB');assert.equal(form('mgrR').hrbpId,'hrbpA');
});

test('部门负责人可查看本部门及下级部门结果（即使不是直属上级或HRBP）',()=>{
 const {s,person,form}=fixture();
 person('e1').managerAssignmentSource='manual';
 const f1={id:'f1',roles:[]};
 assert.equal(canReadFull(s,f1,form('e1')),false);
 mutate(s,person('admin'),'setDepartment',{departmentId:'fe',headId:'f1',hrbpId:null});
 assert.equal(form('e1').managerId,'feLead');assert.equal(form('e1').hrbpId,'hrbpA');
 assert.equal(canReadFull(s,f1,form('e1')),true);assert.equal(canReadFull(s,f1,form('mgrR')),false);
});

test('绩效报告：全员查看看全公司，HRBP只看管辖范围，员工与主管无报告',()=>{
 const {s,person}=fixture();
 for(const a of s.assessments.filter(a=>a.cycleId==='c10')){const v=a.employeeId==='e1'?65:a.employeeId==='f1'?92:80;a.status='published';a.finalScore=v;a.grade=v>=90?'A':v>=70?'B':'C';a.calculationSnapshot={hrbpOkr:v,quality:v-5,collaboration:8,finalScore:v,grade:a.grade};}
 const company=view(s,person('ceo'),false).reports,c10=buildReport(company,{from:'2026-10',to:'2026-10'});
 assert.equal(company.scope,'company');assert.equal(c10.forms,s.assessments.filter(a=>a.cycleId==='c10').length);assert.equal(c10.published,c10.forms);
 assert.equal(c10.total.max,92);assert.equal(c10.total.min,65);assert.equal(c10.items.collaboration,80);
 assert.equal(c10.bands.find(b=>b.label==='≥90').count,1);assert.equal(c10.bands.find(b=>b.label==='<60').count,0);
 assert.equal(c10.top[0].name,'财务一');assert.deepEqual(c10.attention.map(p=>p.name),['员工一']);
 assert.equal(c10.departments.find(d=>d.name==='研发中心').forms,4);
 const hr=view(s,person('hrbpA'),false).reports,h10=buildReport(hr,{from:'2026-10',to:'2026-10'});
 assert.equal(hr.scope,'hrbp');assert(h10.departments.every(d=>['研发中心','人力资源部'].includes(d.name)));assert(!h10.departments.some(d=>d.name==='财务部'));
 assert.equal(view(s,person('e1'),false).reports,null);assert.equal(view(s,person('mgrR'),false).reports,null);
 const c11=buildReport(company,{from:'2026-11',to:'2026-11'});assert.equal(c11.published,0);assert.equal(c11.total.avg,null);
});

test('绩效报告：部门可展开人员明细，进行中的不显示分数，HRBP只见管辖人员',()=>{
 const {s,person}=fixture();
 for(const a of s.assessments.filter(a=>a.cycleId==='c10'&&a.employeeId!=='e2')){a.status='published';a.finalScore=80;a.grade='B';a.calculationSnapshot={hrbpOkr:80,quality:75,collaboration:8,finalScore:80,grade:'B'};}
 const rd=buildReport(view(s,person('ceo'),false).reports,{from:'2026-10',to:'2026-10'}).departments.find(d=>d.name==='研发中心');
 assert.equal(rd.people.length,4);assert.equal(rd.people.find(p=>p.name==='员工二').scores,null);assert.equal(rd.people.find(p=>p.name==='员工一').scores.total,80);
 const names=buildReport(view(s,person('hrbpA'),false).reports,{from:'2026-10',to:'2026-10'}).departments.flatMap(d=>d.people.map(p=>p.name));
 assert(!names.includes('财务一'));assert(names.includes('员工一'));
});
