import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,mutate} from '../lib/performance.mjs';
import {cycleProgress} from '../lib/cycle-progress.mjs';
import {rosterView} from '../lib/cycle-roster.mjs';

test('考核进度名单与人员管理“本期考核名单”的参加考核人员一致：移出名单、停用账号不列入',()=>{
 const s=emptyState();s.assessmentScope='hrbp_okr';
 const P=(id,name,roles=[],extra={})=>({id,name,dept:'客服部',roles,active:true,managerId:'m',hrbpId:'h',hrdId:null,feishuOpenId:'ou_'+id,...extra});
 s.people=[P('admin','管理员',['admin'],{managerId:null,hrbpId:null,dept:'总经办'}),P('m','主管',['manager'],{managerId:'admin'}),P('h','HRBP',['hrbp'],{managerId:'admin',hrbpId:null,dept:'人力'}),P('e1','在职一'),P('e2','在职二'),P('e3','将离职'),P('e4','移出名单')];
 const admin=s.people[0],person=id=>s.people.find(p=>p.id===id);
 s.cycles=[{id:'c11',month:'2026-11',due:'2026-12-07'}];mutate(s,admin,'enrollCycle',{cycleId:'c11'});
 mutate(s,admin,'setRosterParticipation',{cycleId:'c11',personId:'e4',include:false,reason:'本月不考核'});
 person('e3').active=false;
 const roster=rosterView(s,admin).filter(r=>r.cycleId==='c11'&&r.state==='included'&&r.active!==false).map(r=>r.personId).sort();
 const report=cycleProgress(s,'c11'),rows=report.rows.map(r=>r.employeeId).sort();
 assert.deepEqual(rows,roster);assert(!rows.includes('e3')&&!rows.includes('e4'));assert(rows.includes('e1')&&rows.includes('e2'));
 assert.equal(report.counts.inactive,1);assert.equal(report.counts.total,rows.length);
});
