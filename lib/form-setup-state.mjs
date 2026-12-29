// 考评表的设置内容与状态（页面和服务器共用）。
import {moduleEnabled,noCross,tasksOnly} from './module-policy.mjs';
import {formKind} from './assess-kind.mjs';
import {extraRules} from './score-adjust.mjs';
import {rowsType,sheetFilled,sheetProblems,sheetTypeProblem,workSheetMonth} from './work-sheet.mjs';
const direct=a=>!!(a.directScore||a.hrbpOkrEvaluation);
// 需要HRBP核对的内容；员工填写的完成情况、自评和上级评分不算修改。
const setupKey=a=>JSON.stringify([formKind(a),tasksOnly(a)?'tasks':noCross(a),!moduleEnabled(a,'okr')?'off':a.externalOkr?'external':a.workSheet?a.workSheet.rows.map(r=>[r.type||'okr',r.title,r.weight,r.goal||'',r.standard,r.due,r.criteria||'']):direct(a)?'direct':'',extraRules(a)]);
// 设置内容的短指纹，只用来判断有没有变化。
function digest(text){let x=0xdeadbeef,y=0x41c6ce57;for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);x=Math.imul(x^c,2654435761);y=Math.imul(y^c,1597334677);}x=Math.imul(x^(x>>>16),2246822507)^Math.imul(y^(y>>>13),3266489909);y=Math.imul(y^(y>>>16),2246822507)^Math.imul(x^(x>>>13),3266489909);return (y>>>0).toString(16).padStart(8,'0')+(x>>>0).toString(16).padStart(8,'0');}
export const keyOf=a=>digest(setupKey(a));
const NOT_YET={excel:'还没有导入考核表',online:'还没有录入工作任务',copy:'还没有引用考核表',bitable:'还没有读取多维表格'};
// 工作任务考评项是否设置好：没有内容、必填项缺失或权重合计不是100%时，返回原因，不能提交维护确认。
export function setupProblem(a){
 if(!moduleEnabled(a,'okr')||a.externalOkr||direct(a))return null;
 if(!a.workSheet)return NOT_YET[a.formPlan?.way]||'还没有设置工作任务';
 const mismatch=sheetTypeProblem(a,a.workSheet.rows);if(mismatch)return mismatch;
 const [first]=sheetProblems(a.workSheet.rows.map(({type,title,weight,goal,standard,due,criteria})=>({type,title,weight,goal,standard,due,criteria,result:'',selfNote:''})),{plan:true});
 return first?'考核表没有填好：'+first:null;
}
// 维护确认后员工才能填写自评。null 表示可以填写；unset 工作任务没有设置好，wait 待确认，changed 确认后又有修改。
export function setupGate(s,a){
 if(s.pilotWorkspace||a?.status!=='active'||a.monthlySubmission?.status==='submitted'||!workSheetMonth(s,a))return null;
 if(tasksOnly(a)&&!moduleEnabled(a,'okr'))return null;
 if(!tasksOnly(a)&&!moduleEnabled(a,'quality')&&(!moduleEnabled(a,'okr')||a.externalOkr||direct(a)||sheetFilled(a.workSheet)))return null;
 const problem=setupProblem(a);if(problem)return {state:'unset',problem};
 return !a.formConfirm?{state:'wait'}:a.formConfirm.key!==keyOf(a)?{state:'changed'}:null;
}
export const gateText=(gate,a)=>!gate?null:tasksOnly(a)?(gate.state==='changed'?'考评表有修改，请等待HRBP重新确认':'请等待HRBP确认考评表'):gate.state==='changed'?'考评表有修改，HRBP重新确认后才能填写自评':'HRBP还没有确认考评表，确认后才能填写自评';
// 考评表确认后，任务部分固定，员工只填写完成情况和自评。
export const taskPartLocked=(s,a)=>!!a?.workSheet&&!s.pilotWorkspace&&workSheetMonth(s,a)&&!setupGate(s,a);
// 当前的录入方式：excel / online / copy / bitable / direct，未选择为空。
export const wayOf=a=>{const plan=a.formPlan?.way||'';if(a.externalOkr)return '';if(a.workSheet)return a.workSheet.linkId||a.workSheet.from==='bitable'?'bitable':['excel','copy'].includes(plan)&&a.workSheet.kind==='hrbp'?plan:'online';return a.hrbpOkrEvaluation?.linkId?'bitable':direct(a)?'direct':plan;};
export const typeOf=a=>tasksOnly(a)?'production':a.workSheet?rowsType(a.workSheet.rows):a.formPlan?.type||'';
