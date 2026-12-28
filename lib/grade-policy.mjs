export const GRADING_POLICY_ID='five-band-module-floor-v1';
export const GRADE_BANDS=[{minimum:90,label:'优秀'},{minimum:85,label:'良好'},{minimum:75,label:'合格'},{minimum:70,label:'待改进'},{minimum:0,label:'不合格'}];
const numeric=v=>typeof v==='number'&&Number.isFinite(v);
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
// redline：红线，或加减分中的严重违规（compliance）。两者都是总分0分。
export const zeroWhy=r=>r?.red?'触碰季度考核红线项（一票否决），直接判0分':r?.compliance?'绩效不合规（严重违规、失职），直接判0分':'触碰红线，最终得分归零';
export function gradeBand(total){if(!numeric(total))return null;const score=round(total);return GRADE_BANDS.find(b=>score>=b.minimum)?.label||'不合格';}
export function gradingRuleFields(){return {gradingPolicy:GRADING_POLICY_ID,gradeBands:structuredClone(GRADE_BANDS),gateEnabled:true,gateOutcome:'module_band',gradeOrder:'gate_first',gatePassScore:75,gateFailScore:70};}
export function evaluateGrade({total,work,quality,redline=false}){
 if(redline)return {grade:'不合格',gradeReason:zeroWhy(redline)+'，等级为不合格。',gateStatus:'redline'};
 if(!numeric(total)||!numeric(work)||!numeric(quality))return {grade:null,gradeReason:'评分尚未齐全，不将缺评分按0分判定。',gateStatus:'missing'};
 const modules=[['工作事项',round(work)],['核心素质',round(quality)]],lowest=Math.min(...modules.map(([,v])=>v)),lowNames=modules.filter(([,v])=>v<75).map(([name,v])=>`${name} ${v} 分`).join('、');
 if(lowest<70)return {grade:'不合格',gradeReason:lowNames+'；存在模块低于70分，最终等级为不合格。',gateStatus:'below_70'};
 if(lowest<75)return {grade:gradeBand(total)==='不合格'?'不合格':'待改进',gradeReason:lowNames+'；存在模块在70至不足75分，最终等级最多为待改进。',gateStatus:'below_75'};
 return {grade:gradeBand(total),gradeReason:'工作事项与核心素质均达到75分，按综合总分五档标准判定等级。',gateStatus:'passed'};
}
// 产线员工：只按当月总分定级，不执行双门槛；试用期的产线员工同样适用。
export const PRODUCTION_BANDS=[{minimum:98,label:'优秀'},{minimum:95,label:'良好'},{minimum:90,label:'合格'},{minimum:0,label:'不合格'}];
export function evaluateProductionGrade({total,redline=false}){
 if(redline)return {grade:'不合格',gradeReason:'产线员工：'+zeroWhy(redline)+'，等级为不合格。',gateStatus:'redline'};
 if(!numeric(total))return {grade:null,gradeReason:'评分尚未齐全，不将缺评分按0分判定。',gateStatus:'missing'};
 const score=round(total),band=PRODUCTION_BANDS.find(b=>score>=b.minimum);
 return {grade:band.label,gradeReason:`产线员工：按产线标准只看总分（≥98 优秀，95—97.99 良好，90—94.99 合格，<90 不合格），当月总分 ${score} 分，等级为${band.label}。`,gateStatus:'production'};
}
// 试用期员工：每月按当月总分单独判定，不执行工作事项 / 核心素质双门槛（正式员工仍按上面的五档 + 双门槛）。
export const PROBATION_BANDS=[{minimum:80,label:'达到转正分数线'},{minimum:75,label:'基本符合需改进'},{minimum:0,label:'试用期不合格'}];
export function evaluateProbationGrade({total,redline=false,previousTotal=null}){
 if(redline)return {grade:'试用期不合格',gradeReason:'试用期员工：'+zeroWhy(redline)+'，评定为试用期不合格。',gateStatus:'redline'};
 if(!numeric(total))return {grade:null,gradeReason:'评分尚未齐全，不将缺评分按0分判定。',gateStatus:'missing'};
 const score=round(total),grade=PROBATION_BANDS.find(b=>score>=b.minimum).label;
 let reason=grade==='达到转正分数线'?'试用期员工：当月总分达到80分（含）转正分数线；是否转正由公司综合评定。':grade==='基本符合需改进'?'试用期员工：当月总分在75分（含）至80分（不含），评定为基本符合需改进，需按6个月试用期严格执行。':'试用期员工：当月总分低于75分，评定为试用期不合格。';
 if(grade==='基本符合需改进'&&numeric(previousTotal)&&previousTotal>=75&&previousTotal<80)reason+=`上月试用期考核也在此区间（${round(previousTotal)}分），按制度连续两个月为此区间应评定为试用期不合格，请HRBP复核。`;
 return {grade,gradeReason:reason,gateStatus:'probation'};
}
