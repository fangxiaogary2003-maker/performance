// 考评表的设置内容与状态（页面和服务器共用）。
import {moduleEnabled,noCross} from './module-policy.mjs';
import {formKind} from './assess-kind.mjs';
import {extraRules} from './score-adjust.mjs';
import {rowsType} from './work-sheet.mjs';
const direct=a=>!!(a.directScore||a.hrbpOkrEvaluation);
// 需要HRBP核对的内容；员工填写的完成情况、自评和上级评分不算修改。
const setupKey=a=>JSON.stringify([formKind(a),noCross(a),!moduleEnabled(a,'okr')?'off':a.externalOkr?'external':a.workSheet?a.workSheet.rows.map(r=>[r.type||'okr',r.title,r.weight,r.goal||'',r.standard,r.due,r.criteria||'']):direct(a)?'direct':'',extraRules(a)]);
// 设置内容的短指纹，只用来判断有没有变化。
function digest(text){let x=0xdeadbeef,y=0x41c6ce57;for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);x=Math.imul(x^c,2654435761);y=Math.imul(y^c,1597334677);}x=Math.imul(x^(x>>>16),2246822507)^Math.imul(y^(y>>>13),3266489909);y=Math.imul(y^(y>>>16),2246822507)^Math.imul(x^(x>>>13),3266489909);return (y>>>0).toString(16).padStart(8,'0')+(x>>>0).toString(16).padStart(8,'0');}
export const keyOf=a=>digest(setupKey(a));
export const setupProblem=a=>moduleEnabled(a,'okr')&&!a.externalOkr&&!a.workSheet&&!direct(a)?'还没有设置工作任务':null;
// 当前的录入方式：excel / online / copy / bitable / direct，未选择为空。
export const wayOf=a=>{const plan=a.formPlan?.way||'';if(a.externalOkr)return '';if(a.workSheet)return a.workSheet.linkId||a.workSheet.from==='bitable'?'bitable':['excel','copy'].includes(plan)&&a.workSheet.kind==='hrbp'?plan:'online';return a.hrbpOkrEvaluation?.linkId?'bitable':direct(a)?'direct':plan;};
export const typeOf=a=>a.workSheet?rowsType(a.workSheet.rows):a.formPlan?.type||'';
