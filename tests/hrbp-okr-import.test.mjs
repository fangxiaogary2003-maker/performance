import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate,view} from '../lib/performance.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {okrImportForms,okrTemplateRows,parseTableText,matchOkrRows,OKR_IMPORT_HEADERS} from '../lib/hrbp-okr-import.mjs';
import {readFirstSheet} from '../lib/xlsx-read.mjs';
import {sheetsWorkbookBytes} from '../lib/exports.mjs';

function fixture(){
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const person=(id,name,dept,roles=[],extra={})=>({id,name,dept,roles,active:true,...extra});
 s.people=[person('e1','张三','A部',[],{managerId:'m',hrbpId:'h'}),person('e2','李四','A部',[],{managerId:'m',hrbpId:'h'}),person('e3','王五','B部',[],{managerId:'m',hrbpId:'h2'}),person('m','主管','A部',['manager']),person('h','HRBP','人力',['hrbp']),person('h2','HRBP2','人力',['hrbp']),person('admin','管理员','总经办',['admin'])];
 const admin=s.people.at(-1);mutate(s,admin,'openCycle',{month:'2026-11'});mutate(s,admin,'saveFormRule',{name:'原表规则',approvalReference:'测试批准',weights:FORM_TEMPLATE.referenceWeights,qualityScorer:'manager_hrbp',bonusEnabled:false,confirmed:true});
 const c=s.cycles[0];mutate(s,admin,'bindRule',{cycleId:c.id,ruleId:s.rules[0].id});
 const P=id=>s.people.find(p=>p.id===id),A=id=>s.assessments.find(a=>a.employeeId===id&&a.cycleId===c.id);
 return {s,c,P,A,admin};
}

test('批量导入OKR：模板只含本人负责员工；按员工ID或姓名匹配，分数、重复、名单外逐行提示',()=>{
 const {s,c,P}=fixture(),forms=okrImportForms(s,P('h'),c.id);
 assert.deepEqual(forms.map(f=>f.name).sort(),['张三','李四'].sort());
 const tpl=okrTemplateRows(forms);assert.deepEqual(tpl[0],OKR_IMPORT_HEADERS);
 const text=[OKR_IMPORT_HEADERS.join('\t'),'e1\t张三\tA部\t\t88.5\t目标达成','\t李四\tA部\t\t101\t','\t王五\tB部\t\t80\t','e1\t张三\tA部\t\t90\t','\t赵六\t\t\t\t'].join('\n');
 const rows=matchOkrRows(parseTableText(text),forms);
 assert.equal(rows[0].score,88.5);assert.equal(rows[0].comment,'目标达成');
 assert.match(rows[1].problem,/0—100/);assert.match(rows[2].problem,/名单/);assert.match(rows[3].problem,/重复/);assert.equal(rows[4].skip,true);
 // Two-column paste without a header falls back to the template order only when the header is missing; a simple 姓名/得分 header works.
 const simple=matchOkrRows(parseTableText('姓名,OKR得分\n李四,76\n张三,"91"'),forms);assert.deepEqual(simple.map(r=>[r.name,r.score]),[['李四',76],['张三',91]]);
});

test('批量导入OKR：整批写入与拒绝',()=>{
 const {s,c,P,A}=fixture(),h=P('h');
 assert.throws(()=>mutate(s,h,'importHrbpOkr',{cycleId:c.id,items:[{id:A('e1').id,score:80},{id:A('e3').id,score:70}]}),e=>e.status===403&&/王五/.test(e.message));
 assert.equal(A('e1').hrbpOkrEvaluation,undefined,'nothing written when any row fails');
 assert.throws(()=>mutate(s,h,'importHrbpOkr',{cycleId:c.id,items:[{id:A('e1').id,score:120}]}),/0—100/);
 assert.throws(()=>mutate(s,h,'importHrbpOkr',{cycleId:c.id,items:[{id:A('e1').id,score:80},{id:A('e1').id,score:81}]}),/重复/);
 mutate(s,h,'importHrbpOkr',{cycleId:c.id,items:[{id:A('e1').id,score:80,comment:'达成'},{id:A('e2').id,score:72.5}]});
 assert.equal(A('e1').hrbpOkrEvaluation.score,80);assert.equal(A('e1').hrbpOkrEvaluation.source,'import');assert.equal(A('e2').hrbpOkrEvaluation.score,72.5);
 mutate(s,h,'importHrbpOkr',{cycleId:c.id,items:[{id:A('e1').id,score:85}]});assert.equal(A('e1').hrbpOkrEvaluation.score,85);assert.equal(A('e1').hrbpOkrHistory.at(-1).score,80);
 const audit=s.audit.find(e=>e.action==='importHrbpOkr');assert(audit);
 // Employees do not see the OKR import in their activity before publication.
 assert(!view(s,P('e1'),false).audit.some(e=>e.action==='importHrbpOkr'));
 // A published form cannot be overwritten.
 A('e2').status='published';assert.throws(()=>mutate(s,h,'importHrbpOkr',{cycleId:c.id,items:[{id:A('e2').id,score:60}]}),e=>e.status===409&&/李四/.test(e.message));assert.equal(A('e2').hrbpOkrEvaluation.score,72.5);
});

test('Excel 模板可被读取回来（含中文与数字），用于上传导入',async()=>{
 const rows=[OKR_IMPORT_HEADERS,['e1','张三','A部 > 一组','',88,'达成 & 超额'],['e2','李四','A部','',70.5,'']];
 const bytes=sheetsWorkbookBytes([['OKR得分导入',rows]]);
 const back=await readFirstSheet(bytes);
 assert.deepEqual(back[0],OKR_IMPORT_HEADERS);assert.deepEqual(back[1],['e1','张三','A部 > 一组','','88','达成 & 超额']);assert.equal(back[2][4],'70.5');
});
