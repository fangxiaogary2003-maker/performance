import {SHEET_FORMULA} from './work-sheet.mjs';
import {round2,roundTo} from './rounding.mjs';
import {GRADING_POLICY_ID} from './grade-policy.mjs';
import {QUARTER_BANDS,QUARTER_ITEMS} from './quarter-review.mjs';
import {PROFIT_RULE,yuan} from './quarter-items.mjs';
// 考核表上的分数说明：各项一律用10分制，总分用百分制，公式写出实际数字，等级写成“88.9分，不合格（原因）”。
const num=v=>typeof v==='number'&&Number.isFinite(v);
export const fmt=v=>num(v)?String(round2(v)):'—';
// 算式里的得分最多写四位小数，照着算能得到所写的总分。
const f4=v=>num(v)?String(roundTo(v,4)):'—';
const ten=v=>num(v)?v/10:null;
// workSheet：考核表的指标类型（okr / kpi），没有考核表时为 false。
const sheetHow=t=>t==='production'?'产线员工考核表：'+SHEET_FORMULA.production:t==='kpi'?'工作任务考核表（KPI指标）：'+SHEET_FORMULA.kpi:'工作任务考核表：'+SHEET_FORMULA.okr;
const pct=v=>fmt(v)+'%';
const zeroTotal=r=>r.red?'触碰季度考核红线项，一票否决，直接判 0 分':r.compliance?'绩效不合规，不计其他得分，直接判 0 分':'触碰红线，总分归零 = 0 分',zeroGrade=(r,grade)=>`0分，${r.compliance&&grade||'不合格'}（${r.red?'触碰季度考核红线项':r.compliance?'绩效不合规':'触碰红线'}${r.reason?'：'+r.reason:''}）`;
const minusRow=adj=>['减分项（百分制）',adj.zero?'判0分':adj.minus,adj.zero||adj.minus?'HRBP填写，明细见“加分项与减分项”':'无'];
// 正式职员的分档标准：五档 + 双门槛（工作事项、核心素质两项都要合格，才按总分定级）。
export const STAFF_BANDS='职员按总分分五档：90分及以上优秀，85分及以上良好，75分及以上合格，70分及以上待改进，70分以下不合格。同时执行双门槛：工作事项和核心素质两项都要达到7.5分（10分制，即75分）才按总分定级；任一项低于7.5分，等级最高为待改进；任一项低于7分，直接定为不合格。';
// 季度考核：五项加权，只看总分。
function quarterExplanation({p,rule,finalScore,grade,redline,workSheet}){
 const e={...p,...p.exact},w=p.weights||{},v=x=>num(x)?f4(x):'未评',quality=ten(e.quality),val={okr:e.okr,quality,collaboration:e.collaboration,profit:p.profit,talent:e.talent},adj=p.adjust,managerOnly=rule?.qualityScorer==='manager_only';
 const how={okr:workSheet?sheetHow(workSheet):num(p.hrbpOkr)?`工作任务得分（百分制）÷ 10 = ${fmt(p.hrbpOkr)} ÷ 10`:'工作任务得分（百分制）÷ 10，尚未录入',
  quality:managerOnly?'价值观六项，直属上级评分':`价值观六项：直属上级评分 × ${pct(w.managerQuality)} + HRBP评分 × ${pct(w.hrQuality)} = ${v(e.managerQuality)} × ${pct(w.managerQuality)} + ${v(e.hrQuality)} × ${pct(w.hrQuality)}`,
  collaboration:'两位跨部门评分人五项评分（每项占20%）的平均',profit:p.profitDetail?`完成率 = 实际达成 ÷ 利润目标 = ${yuan(p.profitDetail.actual)} ÷ ${yuan(p.profitDetail.target)} = ${num(p.profitDetail.rate)?pct(p.profitDetail.rate):'未录入'}；${PROFIT_RULE}`:'公司季度利润，全体相同',
  talent:managerOnly?'人才建设三项（占比 4 : 3 : 3），直属上级评分':`人才建设三项（占比 4 : 3 : 3）：直属上级评分 × ${pct(w.managerQuality)} + HRBP评分 × ${pct(w.hrQuality)} = ${v(e.managerTalent)} × ${pct(w.managerQuality)} + ${v(e.hrTalent)} × ${pct(w.hrQuality)}`};
 const parts=QUARTER_ITEMS.map(i=>`${v(val[i.key])} × ${pct(i.weight)}`).join(' + '),raw=QUARTER_ITEMS.reduce((n,i)=>n+(val[i.key]??0)*i.weight/10,0)+(adj?.plus||0)-(adj?.minus||0);
 const total=redline?zeroTotal(redline):!num(finalScore)?'评分尚未齐全，暂不计算总分':`（${QUARTER_ITEMS.map(i=>i.name+' × '+pct(i.weight)).join(' + ')}）× 10${adj?' + 加分 - 减分':''} = （${parts}）× 10${adj?` + ${fmt(adj.plus)} - ${fmt(adj.minus)}`:''} = ${fmt(finalScore)} 分${raw>100.005?'（超过100分按100分计）':raw<-0.005?'（低于0分按0分计）':''}`;
 const gradeText=redline?zeroGrade(redline,grade):!num(finalScore)||!grade?'评分尚未齐全，暂不定级':`${fmt(finalScore)}分，${grade}`;
 return {work:null,quality,okr:num(p.okr)?p.okr:null,collab:num(p.collaboration)?p.collaboration:null,bonus:0,total,gradeText,bands:QUARTER_BANDS,rows:[['项目','得分（10分制）','怎么算'],...QUARTER_ITEMS.map(i=>[`${i.name}（${pct(i.weight)}）`,num(val[i.key])?Number(fmt(val[i.key])):'未评',how[i.key]]),...(adj?[['加分项（百分制）',adj.plus,adj.plus?'HRBP填写，明细见“加分项与减分项”':'无'],minusRow(adj)]:[]),['分档标准','',QUARTER_BANDS]]};
}
export function scoreExplanation({p:snap={},rule={},finalScore=null,grade='',redline=null,gradedAs='',workSheet=false}){
 if(snap.kind==='quarter')return quarterExplanation({p:snap,rule,finalScore,grade,redline,workSheet});
 const p={...snap,...snap.exact};
 const separate=['selected_modules','independent_modules'].includes(p.scoringMode),w=p.weights||rule?.weights||{},monthly=p.collaborationMode==='monthly',direct=p.workItemsEnabled===false;
 const okr=num(p.okr)?p.okr:null,collab=num(p.collaboration)?p.collaboration:null,work=ten(p.work),quality=ten(p.quality),bonus=num(p.bonus)?p.bonus:0;
 const okrOnly=!monthly&&!(p.crossScores||[]).length&&rule?.noCross==='okr_only',managerOnly=rule?.qualityScorer==='manager_only';
 const v=x=>num(x)?f4(x):'未评';
 const byShare=monthly&&!p.noCross&&!p.tasksOnly&&num(w.okr)&&Math.abs(w.okr-Math.round(w.okr))>0.001,sOkr=pct(w.work*w.okr/100),sCross=pct(w.work*w.collaboration/100);
 const lines={
  okr:direct&&workSheet?`${sheetHow(workSheet)}${num(okr)?' = '+f4(okr)+' 分':'，评分未齐'}`:direct?(num(p.hrbpOkr)?`部门负责人评分（百分制，HRBP录入）÷ 10 = ${fmt(p.hrbpOkr)} ÷ 10 = ${f4(okr)} 分`:'部门负责人评分（百分制，HRBP录入）÷ 10，尚未录入'):`每项任务（时效分 + 质量分）÷ 2，再按任务权重加权${num(okr)?' = '+f4(okr)+' 分':'，评分未齐'}`,
  collaboration:monthly?`两位跨部门评分人五项评分（每项占20%）的平均${num(collab)?' = '+f4(collab)+' 分':'，评分未齐'}`:`跨部门任务五项评分的平均${num(collab)?' = '+f4(collab)+' 分':'，评分未齐'}`,
  work:p.tasksOnly?'':p.noCross?`该岗位不配置跨部门评分，工作事项 = 工作任务得分${num(work)?' = '+f4(work)+' 分':'，尚未评分'}`:byShare?`（工作任务得分 × ${sOkr} + 跨部门协作 × ${sCross}）÷ ${pct(w.work)}${num(work)?` = （${v(okr)} × ${sOkr} + ${v(collab)} × ${sCross}）÷ ${pct(w.work)} = ${f4(work)} 分`:'，评分未齐'}`:!num(work)&&!okrOnly?`工作任务得分 × ${pct(w.okr)} + 跨部门协作 × ${pct(w.collaboration)}，评分未齐`:okrOnly?`本月没有跨部门任务，工作事项 = 工作任务得分 = ${num(work)?f4(work)+' 分':'尚未评分'}`:`工作任务得分 × ${pct(w.okr)} + 跨部门协作 × ${pct(w.collaboration)} = ${v(okr)} × ${pct(w.okr)} + ${v(collab)} × ${pct(w.collaboration)} = ${num(work)?f4(work)+' 分':'尚未评分'}`,
  quality:!num(quality)?(managerOnly?'直属上级评分，尚未评分':`直属上级评分 × ${pct(w.managerQuality)} + HRBP评分 × ${pct(w.hrQuality)}，评分未齐`):managerOnly?`直属上级评分 = ${num(quality)?f4(quality)+' 分':'尚未评分'}`:`直属上级评分 × ${pct(w.managerQuality)} + HRBP评分 × ${pct(w.hrQuality)} = ${v(p.managerQuality)} × ${pct(w.managerQuality)} + ${v(p.hrQuality)} × ${pct(w.hrQuality)} = ${num(quality)?f4(quality)+' 分':'尚未评分'}`,
  bonus:bonus?`经上级和HRD审批的特殊加分 ${fmt(bonus)} 分`:'无'};
 // 总分公式：数字能对上时写出完整算式，否则（本月部分项目关闭等）只写结果。
 let total;
 if(redline)total=zeroTotal(redline);
 else if(separate)total=p.enabledModules&&!p.enabledModules.length?'本月免考，不计算总分':'本月有项目关闭，保留项目分别展示，不合成总分';
 else if(!num(finalScore))total='评分尚未齐全，暂不计算总分';
 else if(p.tasksOnly){const adj=p.adjust,after=(okr??0)*10+(adj?.plus||0)-(adj?.minus||0);total=`工作任务得分 × 10${adj?' + 加分 - 减分':''} = ${v(okr)} × 10${adj?` + ${fmt(adj.plus)} - ${fmt(adj.minus)}`:''} = ${fmt(finalScore)} 分${after>100.005?'（超过100分按100分计）':after<-0.005?'（低于0分按0分计）':''}`;}
 else if(byShare&&num(okr)&&num(collab)&&num(quality)){const adj=p.adjust,plus=(adj?.plus||0)+bonus,minus=adj?.minus||0,after=(okr*w.work*w.okr/1e4+collab*w.work*w.collaboration/1e4+quality*w.quality/100)*10+plus-minus;total=`（工作任务 × ${sOkr} + 跨部门 × ${sCross} + 核心素质 × ${pct(w.quality)}）× 10 + 加分${adj?' - 减分':''} = （${f4(okr)} × ${sOkr} + ${f4(collab)} × ${sCross} + ${f4(quality)} × ${pct(w.quality)}）× 10 + ${fmt(plus)}${adj?` - ${fmt(minus)}`:''} = ${fmt(finalScore)} 分${after>100.005?'（超过100分按100分计）':after<-0.005?'（低于0分按0分计）':''}`;}
 else{const raw=((work??0)*(w.work??0)/100+(quality??0)*(w.quality??0)/100)*10+bonus;
  const adj=p.adjust,after=raw+(adj?.plus||0)-(adj?.minus||0);
  if(adj)total=num(work)&&num(quality)&&Math.abs(Math.min(100,Math.max(0,after))-finalScore)<0.06?`（工作事项 × ${pct(w.work)} + 核心素质 × ${pct(w.quality)}）× 10 + 加分 - 减分 = （${f4(work)} × ${pct(w.work)} + ${f4(quality)} × ${pct(w.quality)}）× 10 + ${fmt(adj.plus+bonus)} - ${fmt(adj.minus)} = ${fmt(finalScore)} 分${after>100.005?'（超过100分按100分计）':after<-0.005?'（低于0分按0分计）':''}`:`按本月参加考核的项目折算为百分制，再加减分 = ${fmt(finalScore)} 分`;
  else total=num(work)&&num(quality)&&Math.abs(Math.min(100,raw)-finalScore)<0.06?`（工作事项 × ${pct(w.work)} + 核心素质 × ${pct(w.quality)}）× 10 + 加分 = （${f4(work)} × ${pct(w.work)} + ${f4(quality)} × ${pct(w.quality)}）× 10 + ${fmt(bonus)} = ${fmt(finalScore)} 分${raw>100.005?'（超过100分按100分计）':''}`:`按本月参加考核的项目折算为百分制 = ${fmt(finalScore)} 分`;}
 const production=p.gateStatus==='production'||p.staffCategory==='production',probation=!production&&(p.gateStatus==='probation'||p.employmentType==='probation');
 const standard=!production&&!probation&&(p.gradingPolicy||rule?.gradingPolicy)===GRADING_POLICY_ID;
 // 等级：分数 + 等级；正式职员一律写出双门槛的检查结果，其他情况等级不是只由总分决定时在括号里写一句原因。
 const g=String(grade||'').replace(/（双门槛）|（红线）/,'');
 let gradeText;
 if(redline)gradeText=zeroGrade(redline,g);
 else if(separate)gradeText=p.enabledModules&&!p.enabledModules.length?'本月免考，不定级':'不合成总分，不定级';
 else if(!num(finalScore)||!g)gradeText='评分尚未齐全，暂不定级';
 else{const low=limit=>[['工作事项',work],['核心素质',quality]].filter(([,x])=>num(x)&&x<limit).map(([n,x])=>`${n} ${f4(x)} 分`).join('、');
  gradeText=`${fmt(finalScore)}分，${g}`;
  const gate=p.gateStatus==='below_70'||p.gateStatus==='below_75'||p.gateStatus==='passed'?p.gateStatus:standard&&num(work)&&num(quality)?(Math.min(work,quality)<7?'below_70':Math.min(work,quality)<7.5?'below_75':'passed'):p.gateStatus;
  if(standard&&gate==='below_70')gradeText+=`（双门槛：${low(7)}，低于7分，直接不合格）`;
  else if(standard&&gate==='below_75')gradeText+=`（双门槛：${low(7.5)}，低于7.5分，等级最高为待改进）`;
  else if(standard&&gate==='passed'&&num(work)&&num(quality))gradeText+=`（双门槛：工作事项 ${f4(work)} 分、核心素质 ${f4(quality)} 分，均达到7.5分，按总分定级）`;
  else if(p.gateStatus==='below_70')gradeText+=`（${low(7)}，低于7分，定为不合格）`;
  else if(p.gateStatus==='below_75')gradeText+=`（${low(7.5)}，低于7.5分，最多为待改进）`;
  else if(/双门槛/.test(grade))gradeText+=`（${low(7.5)||'工作事项或核心素质'}，低于7.5分）`;
  else if(p.gateStatus==='probation'&&/连续两个月/.test(p.gradeReason||''))gradeText+='（上月也在75至80分之间，请HRBP复核是否为试用期不合格）';}
 const bands=production?'产线员工只看总分：98分及以上优秀，95分及以上良好，90分及以上合格，90分以下不合格'
  // 按员工当前类型显示分档（评分未齐、尚未定级时也一样）。
  :probation?(p.kind==='regular'?'转正考核按试用期标准，只看总分：':'试用期员工只看总分：')+'80分及以上达到转正分数线，75分及以上基本符合需改进，75分以下试用期不合格'
  :standard?STAFF_BANDS
  :'90分及以上优秀，75分及以上合格，70分及以上待改进，70分以下不合格'+(rule?.gateEnabled?`；工作事项或核心素质低于7.5分最多为${rule.gateOutcome==='unqualified'?'不合格':'待改进'}`:'');
 // 计算依据：每项一行“得分 + 怎么算”，算式末尾的结果放在得分列，不重复；总分和等级只在概览中显示。
 const how=s=>String(s).replace(/ = [\d.]+ 分$/,'').replace(/^(.*) = ([\d.]+) ÷ 10$/,'$1 = $2 ÷ 10'),sc=x=>num(x)?Number(fmt(x)):'未评';
 const rows=[['项目','得分（10分制）','怎么算'],...(w.okr>0||direct?[['工作任务得分',sc(okr),how(lines.okr)]]:[]),...(w.collaboration>0&&!okrOnly?[['跨部门协作',sc(collab),how(lines.collaboration)]]:[]),
  ...(p.tasksOnly?[]:[['工作事项',sc(work),how(lines.work)],['核心素质',sc(quality),how(lines.quality)]]),...(p.adjust?[...(bonus?[['特殊加分（百分制）',Number(fmt(bonus)),'经上级和HRD审批的特殊加分']]:[]),['加分项（百分制）',p.adjust.plus,p.adjust.plus?'HRBP填写，明细见“加分项与减分项”':'无'],minusRow(p.adjust)]:[['加分（百分制）',bonus?Number(fmt(bonus)):0,bonus?'经上级和HRD审批的特殊加分':'无']]),['分档标准','',(gradedAs?`本月结果发布时按${gradedAs}标准定级：`:'')+bands]];
 return {work,quality,okr,collab,bonus,total,gradeText,bands,rows};
}
