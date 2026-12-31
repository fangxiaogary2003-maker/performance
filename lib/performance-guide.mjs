import template from './form-template.json' with {type:'json'};
import {formWeights} from './module-policy.mjs';
import {QUARTER_ITEMS} from './quarter-review.mjs';
import {PROFIT_RULE} from './quarter-items.mjs';
import {gradeGuide} from './grade-guide.mjs';
import {WORK_SHEET_RULE,SHEET_FORMULA,SCORE_LEVELS} from './work-sheet.mjs';
import {adjustRules,ADJUST_RULE} from './score-adjust.mjs';
// “绩效管理说明”页面的内容。占比、等级和加减分规则取自系统正在使用的规则，规则变了说明跟着变。
const r2=n=>Math.round(n*100)/100,pc=n=>n===null?'—':r2(n)+'%';
export const GUIDE_FLOW=[
 ['发起考核','HRBP发起自己负责的部门，管理员可发起全员。','考核周期启动'],
 ['维护人员','核对员工类别、考核周期、直属上级，指定跨部门评分人。本次不考核的人员在这里移出。','考核人员维护'],
 ['维护考评表','员工、直属上级或HRBP填报、修改工作任务，权重合计100%。HRBP确认后各方开始考评，任务只能由HRBP修改。','考评表维护'],
 ['员工自评','填写任务完成情况、自评分和说明，然后提交。','我的绩效'],
 ['各方评分','跨部门评分人在考评表确认后即可评分；直属上级和HRBP在员工提交后评分。','考评任务'],
 ['确认并发布','HRBP核对后发布，管理员可以代办。发布后员工收到通知，可以查看结果和考核表。','发布考核结果']];
export const GUIDE_CYCLES=[
 ['月度考核','每月一次，考核当月工作，次月第5个工作日前完成。'],
 ['季度考核','经理级及以上管理岗位，在3、6、9、12月进行，替代当月的月度考核。'],
 ['转正考核','试用期员工，HRBP随时发起，默认7天内完成，内容与月度考核相同。'],
 ['本次不考核','由HRBP在“考核人员维护”中设置，当期不生成考评任务。']];
export const GUIDE_ROLES=[
 ['员工','在“我的绩效”填报工作任务、自评，查看本人结果。'],
 ['直属上级','在“绩效考核工作台”给下属评分、提加减分建议；在“绩效报告”看管辖范围内的结果。不能发布结果。'],
 ['跨部门评分人','在“绩效考核工作台”给指定的同事评分。员工看不到是谁评的。'],
 ['HRBP','负责发起、人员和考评表维护、HRBP评分、加减分审批、确认发布。一名员工可以有多位HRBP，任何一位都可以处理。HR负责人的HRBP默认是本人：本人的考评不发起HRBP评分，综合素质、人才建设全部由直属上级评；设置、指定评分人和发布由其他管理员代办。'],
 ['管理员','可以代办以上事项，并维护账号、部门架构、工作日历和飞书接入。']];
export function dimensionTable(weights=template.referenceWeights){
 const share=noCross=>{const w=formWeights({noCross},weights);return {okr:w.work*w.okr/100,quality:w.quality,collaboration:noCross?null:w.work*w.collaboration/100};},on=share(false),off=share(true),q=Object.fromEntries(QUARTER_ITEMS.map(i=>[i.key,i.weight]));
 return [['okr','工作任务','直属上级按考核表评分，或由HRBP录入'],['quality','综合素质（季度为价值观）',`直属上级${pc(weights.managerQuality)}，HRBP${pc(weights.hrQuality)}`],['collaboration','跨部门评分','HRBP指定的跨部门同事'],['profit','公司季度利润','HRBP统一录入，自动算分'],['talent','人才建设','直属上级和HRBP']]
  .map(([key,name,by])=>({key,name,by,monthly:key in on?pc(on[key]):'—',noCross:key in off?pc(off[key]):'—',quarter:pc(q[key]??null)}));
}
export function gradeTables(rule=null){
 const base={status:'active',assessmentScope:'hrbp_okr',collaborationMode:'monthly'};
 return [['正式员工',{}, {...base}],['试用期员工（含转正考核）',{employmentType:'probation'},{...base}],['产线员工',{staffCategory:'production'},{...base}],['季度考核',{}, {...base,kind:'quarter'}]]
  .map(([title,person,a])=>{const g=gradeGuide(person,a,rule);return {title,basis:g.basis,bands:g.bands,notes:g.notes};});
}
export function performanceGuide({rule=null,adjust=null}={}){
 return {flow:GUIDE_FLOW,cycles:GUIDE_CYCLES,roles:GUIDE_ROLES,dimensions:dimensionTable(rule?.weights),grades:gradeTables(rule),levels:SCORE_LEVELS.map(l=>[l.range,l.name]),
  scoring:['所有评分项按10分制打分，0.5分一档，最后换算成百分制总分。','OKR任务：'+SHEET_FORMULA.okr+'。','KPI指标：'+SHEET_FORMULA.kpi+'。','产线员工：只考核工作任务，占总分100%，没有综合素质和跨部门评分，员工不用自评。工作任务得分 = '+SHEET_FORMULA.production+'。',WORK_SHEET_RULE+'综合素质和跨部门评分都要填写评分说明。','员工自评分仅供参考，不计入总分。CEO、品牌事业部总经理授权下属直接打分的，下属的打分经上级确认或修改后，作为上级评分。','公司季度利润：'+PROFIT_RULE],
  adjust:adjust||adjustRules({}),adjustNotes:['HRBP可以直接填写加减分。','上级或部门负责人可以提建议，直属上级评分完成后由HRBP审批，同意后计入总分。',ADJUST_RULE]};
}
