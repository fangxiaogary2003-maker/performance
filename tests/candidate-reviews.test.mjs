import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {api,emptyState,mutate} from '../lib/performance.mjs';
import {candidateReviews} from '../local/candidate-reviews.mjs';
import {tenPointStandard} from '../lib/candidate-sheet.mjs';
import {okrEntryProblem} from '../lib/hrbp-okr-import.mjs';
import {effectiveOkr,okrSourceLabel} from '../lib/external-okr.mjs';
import {workSheetProblem} from '../lib/work-sheet.mjs';
import {appMessageCard,eventCurrent} from '../lib/app-events.mjs';
import {CANDIDATE_NUDGE_KIND} from '../lib/manual-nudges.mjs';

function fixture(t){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec('CREATE TABLE workspaces(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL)');
 const s=emptyState(),month='2026-12';
 s.assessmentScope='hrbp_okr';
 const person=(id,roles=[],props={})=>({id,name:'名'+id,dept:'A部',active:true,roles,...props});
 s.people=[person('e',[],{managerId:'m',hrbpId:'h'}),person('m',['manager']),person('h',['hrbp']),person('admin',['admin']),person('r')];
 const user=id=>s.people.find(x=>x.id===id);
 mutate(s,user('admin'),'openCycle',{month});
 const put=()=>sql.prepare("INSERT OR REPLACE INTO workspaces VALUES('company',1,?,?)").run(JSON.stringify(s),'now');
 put();
 const board=candidateReviews(sql);board.setRater('r');
 const current=()=>JSON.parse(sql.prepare("SELECT payload FROM workspaces WHERE id='company'").get().payload);
 const get=(id='admin')=>board.list(current(),user(id),month).reviews;
 const save=(id,body)=>board.save(id,{month,...body});
 const rows=[['工作周报'],['一、工作完成'],['工作项目','执行情况','完成状态'],['核对','完成','已交付']];
 const upload=()=>save('admin',{action:'import',personId:'e',rows}).ids[0];
 const submit=(id,version=1,score=8.6)=>save('r',{action:'rate',id,version,submit:true,ratings:{w1:{score}}}).review;
 const env={sql,DB:{prepare(q){return {bind(...args){return {async first(){return sql.prepare(q).get(...args);}};}};}},CANDIDATE_REVIEWS:board};
 const request=(userId,path)=>api(new Request('https://example.test/api/'+path),env,{key:'company',userId,demo:false});
 return {s,month,user,board,get,current,save,upload,submit,put,request};
}
test('候选打分沿用线上十分制，已有十分制标准保持原样',()=>{
 const text='优秀（9-10分）良好（8-8.9分）一般（0-7.9分）';
 assert.equal(tenPointStandard('优秀（90-100分）良好（80-89分）一般（0-79分）'),text);
 assert.equal(tenPointStandard(text),text);
});
test('候选打分按身份展示，关闭后不出现在待办，不能从旧页面提交',async t=>{
 const {s,month,get,board,save,upload,submit,request}=fixture(t);
 const id=upload();
 for(const u of ['admin','r','e','m','h']){
  const state=await (await request(u,'state')).json();
  assert.equal(state.workspace.pages.includes('candidates'),['admin','r'].includes(u));
 }
 assert.equal((await request('e','candidate-reviews?month='+month)).status,403);
 assert.throws(()=>save('admin',{action:'rate',id,version:1}),/只有打分人/);
 assert.deepEqual(board.pending(s,month),['名e']);
 save('admin',{action:'switch',id,open:false});
 assert.equal(get('r').length,0);assert.equal(get().length,1);
 assert.deepEqual(board.pending(s,month),[]);
 assert.throws(()=>submit(id),/已关闭/);
 save('admin',{action:'switch',id,open:true});
 assert.equal(get('r').length,1);
 const event={kind:CANDIDATE_NUDGE_KIND,requestedBy:'admin',recipientId:'r',month,names:board.pending(s,month)};
 assert.equal(eventCurrent(s,event),true);
 const card=appMessageCard(s,event,'https://example.test/performance');
 assert.match(JSON.stringify(card),/page=candidates/);
 assert.match(JSON.stringify(card),/名e/);
});
test('候选分数同步至当月 OKR，防止手工和导入覆盖，移出时保留版本',t=>{
 const {upload,submit,current,user,save,board,month}=fixture(t);
 const id=upload(),saved=submit(id);
 assert.equal(saved.okr.score,86);assert.equal(saved.okr.current,true);
 const state=current(),a=state.assessments.find(x=>x.employeeId==='e');
 assert.equal(effectiveOkr(a).score,86);assert.equal(okrSourceLabel(a),'候选打分OKR');
 assert.deepEqual(board.pending(state,month),[]);
 assert.match(okrEntryProblem(user('h'),a,state),/候选打分/);
 assert.match(workSheetProblem(state,user('h'),a,'hrbp'),/候选打分/);
 assert.throws(()=>mutate(state,user('h'),'saveHrbpOkr',{id:a.id,score:66}),/候选打分/);
 assert.throws(()=>submit(id),/已更新/);
 assert.equal(submit(id,2,0).okr.score,0);
 save('admin',{action:'remove',id,version:3});
 const after=current().assessments.find(x=>x.id===a.id);
 assert.equal(after.hrbpOkrEvaluation,undefined);
 assert.deepEqual(after.hrbpOkrHistory.map(x=>x.score),[86,0]);
});
test('已有工作任务考核表时，候选打分只保存结果，不能覆盖工作任务',t=>{
 const {s,user,put,upload,submit,current}=fixture(t);
 const a=s.assessments.find(x=>x.employeeId==='e');
 mutate(s,user('h'),'saveWorkSheet',{id:a.id,kind:'hrbp',version:0,rows:[{title:'项目',weight:100,standard:'标准',due:'12月',source:''}]});
 put();
 const saved=submit(upload());
 assert.equal(saved.okr.recorded,false);assert.match(saved.okr.problem,/已有工作任务考核表/);
 assert.equal(current().assessments.find(x=>x.id===a.id).hrbpOkrEvaluation,undefined);
});
