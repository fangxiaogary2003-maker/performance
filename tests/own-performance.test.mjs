import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {dimensionGuide,ownPeriodText,periodWord} from '../lib/dimension-guide.mjs';
import {workspaceAccess,workspaceEntry} from '../lib/workspace-access.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
const base={id:'a',status:'active',collaborationMode:'monthly',okrMode:'hrbp'},weights={weights:{work:70,quality:30,okr:70,collaboration:30}};
const shape=g=>g.items.map(i=>[i.name,i.share]);
test('月度考核列月度维度，季度考核列季度维度，占比合计100%',()=>{
 const m=dimensionGuide(base,weights),q=dimensionGuide({...base,kind:'quarter',quarter:'2026-Q4'},weights);
 assert.equal(m.kindLabel,'月度考核');assert.deepEqual(shape(m),[['工作任务',49],['综合素质',30],['跨部门评分',21]]);
 assert.equal(q.kindLabel,'季度考核');assert.deepEqual(shape(q),[['工作任务',60],['价值观',10],['跨部门评分',10],['公司季度利润',10],['人才建设',10]]);
 for(const g of [m,q])assert.equal(g.items.reduce((n,i)=>n+i.share,0),100);
 assert(!JSON.stringify(m).includes('人才建设'));assert(!JSON.stringify(q).includes('综合素质'));
 assert.equal(q.items[1].items[0].weight,'占总分 2%');assert.equal(q.items[4].items.length,3);
});
test('转正考核与月度相同；不配置跨部门评分时只列两项；没有考核表不显示',()=>{
 const r=dimensionGuide({...base,kind:'regular'},weights);assert.equal(r.kindLabel,'转正考核');assert.equal(r.items.length,3);
 assert.deepEqual(shape(dimensionGuide({...base,noCross:true},weights)),[['工作任务',70],['综合素质',30]]);
 assert.equal(dimensionGuide(null),null);
});
test('考核期说法和说明按考核类型变化',()=>{
 assert.equal(periodWord({kind:'quarter'}),'本季度');assert.equal(periodWord({}),'本月');
 assert.match(ownPeriodText({month:'2026-12'},{...base,kind:'quarter'}),/整个季度/);assert.doesNotMatch(ownPeriodText({month:'2026-12'},base),/季度/);
});
const world=()=>({people:[{id:'e',roles:[],active:true},{id:'r',roles:[],active:true},{id:'n',roles:[],active:true}],cycles:[{id:'c',month:'2026-12'}],tasks:[],archives:[],assessments:[{...base,cycleId:'c',employeeId:'e',managerId:'m',collaborationReviewerIds:['r','x'],collaborationAssignmentVersion:1,monthlySubmission:{id:'s',status:'submitted'},monthlyCollaborationEvaluations:{}}]});
test('普通员工被指定为跨部门评分人时才有绩效考核工作台入口，评完仍保留到结果发布',()=>{
 const s=world(),r=s.people[1],a=s.assessments[0];
 assert.deepEqual(workspaceAccess(s,s.people[2]).pages,['mine']);assert.deepEqual(workspaceAccess(s,s.people[0]).pages,['mine'],'被评人不会因此看到入口');
 const x=workspaceAccess(s,r);assert.deepEqual(x.pages,['overview','mine','review']);assert.equal(x.defaultPage,'overview');for(const p of ['team','settings','people','assign','report'])assert.equal(workspaceEntry(x,p),'overview');
 a.monthlyCollaborationEvaluations.r={assignmentVersion:1,submissionId:'s',values:Object.fromEntries(FORM_TEMPLATE.collaboration.map(i=>[i.key,8]))};
 const done=workspaceAccess(s,r);assert.deepEqual(done.pages,['overview','mine']);assert.equal(done.defaultPage,'mine');
 a.status='published';assert.equal(workspaceAccess(s,r).mode,'employee');
});
test('我的绩效页面不再列跨部门评分待办',()=>{const t=fs.readFileSync(new URL('../app/employee-home.tsx',import.meta.url),'utf8');assert(!/跨部门评分|monthlyRatings/.test(t));});
test('我的绩效结果只取本人，他人的结果放在绩效报告',()=>{const read=f=>fs.readFileSync(new URL('../app/'+f,import.meta.url),'utf8'),t=read('performance-results.tsx'),body=t.slice(t.indexOf('function ResultsBody('),t.indexOf('export function PersonResults('));assert(body.includes('r.employeeId===data.user.id'));assert(!/选择人员|筛选部门/.test(t));assert(read('performance-report.tsx').includes('<PersonResults'));});
