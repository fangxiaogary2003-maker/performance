import test from 'node:test';import assert from 'node:assert/strict';
import {scoreExplanation,STAFF_BANDS} from '../lib/score-explain.mjs';
import {GRADING_POLICY_ID} from '../lib/grade-policy.mjs';
const base={gradingPolicy:GRADING_POLICY_ID,weights:{work:70,quality:30,okr:100,collaboration:0}};
test('正式职员：分档标准写明五档与双门槛，等级判定依据写出双门槛检查结果',()=>{
 const pass=scoreExplanation({p:{...base,work:86,quality:80,gateStatus:'passed'},finalScore:84.2,grade:'合格'});
 assert.equal(pass.bands,STAFF_BANDS);assert.match(STAFF_BANDS,/双门槛.*两项都要达到7.5分/);
 assert.equal(pass.gradeText,'84.2分，合格（双门槛：工作事项 8.6 分、核心素质 8 分，均达到7.5分，按总分定级）');
 const capped=scoreExplanation({p:{...base,work:95,quality:72,gateStatus:'below_75'},finalScore:88.1,grade:'待改进'});
 assert.equal(capped.gradeText,'88.1分，待改进（双门槛：核心素质 7.2 分，低于7.5分，等级最高为待改进）');
 // 旧快照没有记录门槛状态时，按两项得分判断。
 const old=scoreExplanation({p:{...base,work:68,quality:90},finalScore:74.6,grade:'不合格'});
 assert.equal(old.gradeText,'74.6分，不合格（双门槛：工作事项 6.8 分，低于7分，直接不合格）');
});
test('试用期与产线员工不显示双门槛',()=>{
 const pr=scoreExplanation({p:{...base,work:70,quality:70,employmentType:'probation',gateStatus:'probation'},finalScore:70,grade:'试用期不合格'});
 assert.doesNotMatch(pr.gradeText+pr.bands,/双门槛/);
 const pd=scoreExplanation({p:{...base,work:95,quality:96,staffCategory:'production',gateStatus:'production'},finalScore:95.3,grade:'良好'});
 assert.doesNotMatch(pd.gradeText+pd.bands,/双门槛/);
});
