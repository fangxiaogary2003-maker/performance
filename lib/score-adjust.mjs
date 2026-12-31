import {round2 as round} from './rounding.mjs';
import {isHrbpOf} from './hrbp-of.mjs';
// 考核表最后的加分项、减分项：由负责该员工的HRBP填写，在绩效总分基础上直接加减。
// 部门负责人（直属上级，或员工所在部门及上级部门的负责人）可以提出建议，HRBP采纳后才计入总分。
// 所有员工类别、考核类别都适用。每条按一条规则填写：加分、减分各不超过10分，总分限制在0—100分，不改变双门槛；
// 严重违规类减分直接判定绩效不合规，总分0分，不论其他评分和加分。
import {ensure} from './errors.mjs';
import {workSheetMonth,sheetActive,workSheetScore} from './work-sheet.mjs';
import {talentDone} from './quarter-items.mjs';
import {isQuarter} from './assess-kind.mjs';
import template from './form-template.json' with {type:'json'};
import {hasModuleExemptions,moduleEnabled} from './module-policy.mjs';
import {assessmentWorkflowReason} from './assessment-eligibility.mjs';
import {inHeadScope} from './department-path.mjs';
export const ADJUST_LIMIT=10,MAX_EXTRA=20;
export const ADJUST_RULE='加分合计最多10分，减分合计最多10分；计入后总分最低0分、最高100分。严重违规直接判0分，加分不能抵消。';
export const ZERO_TEXT='绩效不合规，直接判0分';
const num=v=>typeof v==='number'&&Number.isFinite(v);
// 统一规则：所有考评表共用，HRBP可以修改文字，不能增删或改变性质。额外的加减分项在单个员工的考评表里添加，只用于那一张表。
// 季度考核红线项（季度考核表第四部分）：触碰其中任意一条即一票否决，按判0分处理；only 限定只用于季度考核。
const RED=[['严禁为赶节点牺牲质量','P0问题未闭环强行过节点，以挑选、返工等临时措施冒充问题关闭。'],['严禁弄虚作假','伪造评审记录、事后补写风险预警、虚报豁免材料、目标实际值及BOM数据失真。'],['严禁问题瞒报','试产/量产质量问题、物料风险、节点延期风险隐瞒不报或延迟上报。'],['严禁绕开流程','需求变更不走变更单、私下调整立项锁定的目标值、贡献系数评定无依据或凭亲疏打分。'],['严禁推诿甩锅','对采购等临时成员疏于管理，出现问题后将责任推给其他部门。']];
export const RED_TITLE='季度考核红线项（触碰任意一条即启动价值观一票否决，总分判0分）';
export const BASE_ADJUST_RULES=[
 {id:'base-plus',kind:'plus',effect:'points',max:10,name:'突出贡献',text:'岗位职责之外对公司有突出贡献，加0—10分。'},
 {id:'base-zero',kind:'minus',effect:'zero',name:'严重违规、严重失职',text:'严重违反公司规则制度、严重失职，直接判定绩效不合规0分。如：\n① 不服从上级合理安排；因工作失职造成公司重大损失；弄虚作假\n② 泄露商业机密、泄露薪资信息；贪污腐败；公器私用\n③ 搬弄是非；推诿扯皮与拒不担责；职场霸凌；打架斗殴；谩骂他人\n④ 损害客户利益等'},
 {id:'red-line',kind:'minus',effect:'zero',only:'quarter',name:'季度考核红线项',text:RED.map(([name,text],n)=>'①②③④⑤'[n]+' '+name+'：'+text).join('\n')}];
export const isBaseRule=r=>BASE_ADJUST_RULES.some(b=>b.id===r?.id);
export const adjustRules=s=>BASE_ADJUST_RULES.map(b=>s?.adjustRules?.rules?.find(r=>r.id===b.id)||b);
// 这张考核单可以选用的规则。
export const extraRules=a=>a?.extraAdjustRules?.rules||[];
export const rulesFor=(rules,a)=>[...rules.filter(r=>!r.only||r.only===a?.kind),...extraRules(a)];
export const redLines=rules=>rules.filter(r=>r.only==='quarter');
export const redTouched=(a,id)=>(a?.scoreAdjust?.items||[]).some(i=>i.ruleId===id);
export const ruleEffect=r=>r.effect==='zero'?'直接判0分':r.kind==='plus'?'加0—'+r.max+'分':'减分，最多'+r.max+'分';
const canEditRules=u=>['hrbp','admin'].some(r=>u.roles?.includes(r));
export const adjustRulesView=(s,u)=>({rules:adjustRules(s),at:s.adjustRules?.at||null,canEdit:canEditRules(u),...(canEditRules(u)?{byName:s.adjustRules?.actorName||''}:{})});
const ruleText=(r,at,names)=>{
 const name=typeof r?.name==='string'?r.name.trim():'',text=typeof r?.text==='string'?r.text.trim():'';
 ensure(name&&name.length<=40,at+'：请填写名称，最多40字');ensure(!names.has(name),'加减分名称“'+name+'”重复');names.add(name);
 ensure(text&&text.length<=2000,at+'“'+name+'”：请填写适用情形，最多2000字');return {name,text};
};
export function normalizeRules(list){
 ensure(Array.isArray(list)&&list.every(isBaseRule),'额外的加减分项请在单个员工的考评表里添加');ensure(list.length===BASE_ADJUST_RULES.length&&BASE_ADJUST_RULES.every(b=>list.some(r=>r.id===b.id)),'统一规则不能删除');
 const names=new Set();return list.map((r,n)=>({...BASE_ADJUST_RULES.find(b=>b.id===r.id),...ruleText(r,'第'+(n+1)+'条规则',names)}));
}
// 单个员工考评表里额外添加的加减分项。shared 为统一规则，名称不能重复。
export function normalizeExtraRules(list,shared=[]){
 ensure(Array.isArray(list)&&list.length<=MAX_EXTRA,'每张考评表最多额外添加'+MAX_EXTRA+'条加减分项');const names=new Set(shared.map(r=>r.name)),ids=new Set();
 return list.map((r,n)=>{
  const at='额外加减分项第'+(n+1)+'条',{name,text}=ruleText(r,at,names);
  ensure(['plus','minus'].includes(r.kind),at+'：请选择加分或减分');ensure(r.effect==='points'||(r.effect==='zero'&&r.kind==='minus'),at+'：请选择计分方式');
  const id=typeof r.id==='string'&&/^[A-Za-z0-9-]{1,60}$/.test(r.id)?r.id:crypto.randomUUID();ensure(!isBaseRule({id})&&!ids.has(id),at+'：编号重复');ids.add(id);
  if(r.effect==='zero')return {id,kind:'minus',effect:'zero',name,text};
  ensure(num(r.max)&&r.max>0&&r.max<=ADJUST_LIMIT&&Math.abs(r.max*100-Math.round(r.max*100))<1e-6,at+'“'+name+'”：最多分数须大于0、不超过10，最多两位小数');
  return {id,kind:r.kind,effect:'points',max:round(r.max),name,text};
 });
}
export function saveExtraRules(s,u,b,at){
 const a=formOf(s,b),problem=adjustProblem(s,u,a);ensure(!problem,problem,/^仅负责/.test(problem||'')?403:409);
 ensure((b.expected??null)===(a.extraAdjustRules?.at??null),'这张考评表的加减分项刚被更新，请刷新核对后再保存',409);
 const rules=normalizeExtraRules(b.rules,adjustRules(s)),old=a.extraAdjustRules;if(old)(a.extraAdjustRulesHistory||=[]).push(old);
 a.extraAdjustRules={rules,at,actorId:u.id,actorName:u.name};return a.id;
}
export function adjustRulesMutate(s,u,action,b,at){
 if(action!=='saveAdjustRules')return null;
 ensure(canEditRules(u),'仅HRBP或管理员可以修改加减分规则',403);ensure((b.expected??null)===(s.adjustRules?.at??null),'加减分规则刚被他人更新，请刷新核对后再保存',409);
 const rules=normalizeRules(b.rules),old=s.adjustRules;ensure(JSON.stringify(rules)!==JSON.stringify(adjustRules(s)),'规则没有变化',409);
 s.adjustRules={rules,at,actorId:u.id,actorName:u.name,history:[...(old?.history||[]),{rules:adjustRules(s),at:old?.at||null,actorId:old?.actorId||null,actorName:old?.actorName||''}].slice(-50)};
 return {target:'adjust-rules'};
}
// 条目对应的规则：规则改名、删除后，已保存的条目保持原来的判定（kept）。
function ruleOf(i,label,rules,kept){
 const rule=rules.find(r=>r.id===i.ruleId);
 if(rule){ensure(rule.kind===i.kind,label+'：所选规则与类别不一致');return {ruleId:rule.id,rule:rule.name,max:rule.max??ADJUST_LIMIT,...(rule.effect==='zero'?{zero:true}:{})};}
 const old=kept.find(k=>k.kind===i.kind&&(k.ruleId||null)===(i.ruleId||null));
 if(old)return {max:ADJUST_LIMIT,...(old.ruleId?{ruleId:old.ruleId,rule:old.rule}:{}),...(old.zero?{zero:true}:{})};
 ensure(!i.ruleId,label+'：所选规则已删除，请重新选择');ensure(i.kind==='plus',label+'：请选择减分规则');return {max:ADJUST_LIMIT};
}
// 违规判0分：有任意一条即生效。返回给定级和考核表说明使用。
export function zeroCause(a){const list=(a?.scoreAdjust?.items||[]).filter(i=>i.zero);return list.length?{compliance:true,...(list.some(i=>/^red-/.test(i.ruleId||''))?{red:true}:{}),reason:list.map(i=>i.reason).join('；')}:null;}
export const activeZero=(s,a)=>adjustApplies(s,a)?zeroCause(a):null;
export const zeroOrRedline=(s,a)=>a.redline||activeZero(s,a);
export function adjustTotals(items){
 const sum=kind=>round((items||[]).filter(i=>i.kind===kind).reduce((n,i)=>n+(num(i.points)?i.points:0),0));
 return {plus:sum('plus'),minus:sum('minus'),...((items||[]).some(i=>i.zero)?{zero:true}:{})};
}
export const clampTotal=v=>Math.min(100,Math.max(0,round(v)));
export const applyAdjust=(total,x)=>x?.zero?0:total===null||total===undefined?null:clampTotal(total+(x?.plus||0)-(x?.minus||0));
export function normalizeAdjust(items,rules=null,kept=[]){
 ensure(Array.isArray(items)&&items.length<=20,'加分项、减分项最多20条');
 const out=items.map((i,n)=>{
  const at='第'+(n+1)+'条',kind=i?.kind;ensure(['plus','minus'].includes(kind),at+'：请选择加分或减分');const label=at+(kind==='plus'?'加分':'减分');
  const {max=ADJUST_LIMIT,...rule}=rules?ruleOf(i,label,rules,kept):{};
  if(!rule.zero){ensure(num(i.points)&&i.points>0&&i.points<=max,label+'：分数须大于0、不超过'+max);ensure(Math.abs(i.points*100-Math.round(i.points*100))<1e-6,label+'：分数最多两位小数');}
  const reason=typeof i.reason==='string'?i.reason.trim():'';ensure(reason,label+'：请填写原因');ensure(reason.length<=1000,label+'：原因最多1000字');
  return {kind,...(rule.zero?{}:{points:round(i.points)}),reason,...rule};
 });
 const {plus,minus}=adjustTotals(out);ensure(plus<=ADJUST_LIMIT,'加分合计不能超过10分，目前是'+plus+'分');ensure(minus<=ADJUST_LIMIT,'减分合计不能超过10分，目前是'+minus+'分');
 return out;
}
// 月度：与工作任务考核表同一批考核单（2026年12月起，含试用期员工）。关闭了部分项目的月份没有总分，不适用。
export const adjustApplies=(s,a)=>workSheetMonth(s,a)&&!hasModuleExemptions(a);
export function adjustProblem(s,u,a){
 if(!adjustApplies(s,a))return hasModuleExemptions(a)?'本月有关闭的考评项目，不合成总分，不能加减分':'加分项、减分项从2026年12月的考核开始使用';
 if(!isHrbpOf(u,a)||a.employeeId===u.id)return '仅负责该员工的HRBP可以填写加分项、减分项';
 if(a.status!=='active')return '考核已发布或归档，不能修改加分项、减分项';
 return assessmentWorkflowReason(s,a)||null;
}
// 建议：holder 为月度考核单或季度考核单，两者规则相同。
// 上级评分（工作任务考核表、综合素质，季度再加人才建设）全部完成后，HRBP才审批建议；HRBP自己填写加减分不受限制。
// 判0分的建议不用等，因为其他评分不再影响结果。
export function managerScored(a,weights){
 if(sheetActive(a)&&workSheetScore(a.workSheet)===null)return false;
 if(!moduleEnabled(a,'quality')||weights?.managerQuality===0)return true;
 return !!a.qualityEvaluations?.manager&&(!isQuarter(a)||talentDone(a,'manager'));
}
export const APPROVAL_WAIT='上级还没有评分完成，评分完成后才能审批加减分建议';
export const awaitsManager=(a,x,weights)=>!x.zero&&!zeroCause(a)&&!managerScored(a,weights);
export const reviewableSuggestions=(a,weights)=>pendingSuggestions(a).filter(x=>!awaitsManager(a,x,weights));
export const pendingSuggestions=h=>(h?.adjustSuggestions||[]).filter(x=>x.status==='pending');
export function suggestProblem(s,u,a){
 if(!adjustApplies(s,a))return adjustProblem(s,u,a);
 if(a.employeeId===u.id||isHrbpOf(u,a)||!(a.managerId===u.id||inHeadScope(s,u,a)))return '仅该员工的直属上级或部门负责人可以建议加减分';
 if(a.status!=='active')return '考核已发布或归档，不能再建议加减分';
 return assessmentWorkflowReason(s,a)||null;
}
export function addSuggestion(h,u,b,at,rules){
 const [item]=normalizeAdjust([b.item],rules);ensure(pendingSuggestions(h).length<10,'待审批的建议已有10条，请等HRBP审批后再提',409);
 (h.adjustSuggestions||=[]).push({id:crypto.randomUUID(),...item,status:'pending',actorId:u.id,actorName:u.name,at});
}
export function withdrawSuggestion(h,u,b,at){
 const x=(h.adjustSuggestions||[]).find(x=>x.id===b.suggestionId);ensure(x,'建议不存在',404);ensure(x.actorId===u.id,'只能撤回自己提出的建议',403);ensure(x.status==='pending'||(h.hrbpSelf&&x.status==='approved'),'这条建议已处理，不能撤回',409);
 x.status='withdrawn';x.decidedAt=at;
}
export const keptItems=h=>[...(h?.scoreAdjust?.items||[]),...(h?.adjustSuggestions||[])];
// HRBP保存：items为计入总分的全部条目（采纳的建议带suggestionId，分数可以调整），decisions为本次审核结果。
export function reviewedAdjust(h,u,b,at,rules,weights=null){
 const decisions=b.decisions??[];ensure(Array.isArray(decisions)&&decisions.length<=20,'审核内容无效');const list=h.adjustSuggestions||[],clean=normalizeAdjust(b.items,rules,keptItems(h)),seen=new Set(),updates=[];
 for(const d of decisions){
  const x=list.find(x=>x.id===d?.id);ensure(x&&!seen.has(x.id),'建议不存在或重复',404);seen.add(x.id);ensure(x.status==='pending','“'+x.actorName+'”的建议已撤回或已处理，请刷新核对',409);
  ensure(clean.some(i=>i.zero)||!awaitsManager(h,x,weights),APPROVAL_WAIT,409);const note=typeof d.note==='string'?d.note.trim():'';ensure(note.length<=1000,'审批说明最多1000字');ensure(typeof d.approve==='boolean','请选择采纳或不采纳');ensure(d.approve||note,'不采纳“'+x.actorName+'”的建议时，请填写原因');
  ensure(!d.approve||b.items.some(i=>i.suggestionId===x.id),'采纳的建议须计入加减分',409);updates.push([x,d.approve,note]);
 }
 const used=new Set(),items=clean.map((item,n)=>{const id=b.items[n].suggestionId;if(!id)return item;
  const x=list.find(x=>x.id===id),ok=x&&(x.status==='approved'||updates.some(([y,approve])=>y===x&&approve));ensure(ok&&!used.has(id),'加减分引用的建议未采纳或重复',409);ensure(item.kind===x.kind,'采纳建议时不能把加分改成减分，或把减分改成加分');used.add(id);return {...item,suggestionId:id,suggestedBy:x.actorName};});
 for(const [x,approve,note] of updates)Object.assign(x,{status:approve?'approved':'rejected',note,decidedBy:u.id,decidedByName:u.name,decidedAt:at});
 return {items,actorId:u.id,actorName:u.name,at};
}
export const publicItems=items=>(items||[]).map(({kind,points,reason,rule,zero})=>({kind,...(zero?{}:{points}),reason,...(rule?{rule}:{}),...(zero?{zero}:{})}));
const formOf=(s,b)=>{const a=s.assessments.find(a=>a.id===b.id);ensure(a,'考核单不存在',404);return a;};
// 本单不需HRBP评分（HR负责人）：上级提的加减分不用审批，直接计入总分。
function applyDirect(s,a,u,at){
 if(!a.hrbpSelf)return;const list=a.adjustSuggestions||[];for(const x of list)if(x.status==='pending')Object.assign(x,{status:'approved',note:'',decidedBy:u.id,decidedByName:u.name,decidedAt:at});
 const used=list.filter(x=>x.status==='approved'),items=normalizeAdjust(used,rulesFor(adjustRules(s),a),keptItems(a)).map((i,n)=>({...i,suggestionId:used[n].id,suggestedBy:used[n].actorName}));
 if(a.scoreAdjust)(a.scoreAdjustHistory||=[]).push(a.scoreAdjust);a.scoreAdjust={items,actorId:u.id,actorName:u.name,at};
}
export function suggestScoreAdjust(s,u,b,at){const a=formOf(s,b),problem=suggestProblem(s,u,a);ensure(!problem,problem,/^仅/.test(problem||'')?403:409);addSuggestion(a,u,b,at,rulesFor(adjustRules(s),a));applyDirect(s,a,u,at);return a.id;}
export function withdrawScoreSuggestion(s,u,b,at){const a=formOf(s,b);ensure(a.status==='active','考核已发布或归档，不能修改',409);withdrawSuggestion(a,u,b,at);applyDirect(s,a,u,at);return a.id;}
export function saveScoreAdjust(s,u,b,at){
 const a=formOf(s,b),problem=adjustProblem(s,u,a);ensure(!problem,problem,/^仅负责/.test(problem||'')?403:409);
 ensure((b.expected??null)===(a.scoreAdjust?.at??null),'加分项、减分项刚被更新，请刷新核对后再保存',409);
 const rule=s.rules?.find(r=>r.id===s.cycles.find(c=>c.id===a.cycleId)?.ruleId),next=reviewedAdjust(a,u,b,at,rulesFor(adjustRules(s),a),rule?.weights||template.referenceWeights);if(a.scoreAdjust)(a.scoreAdjustHistory||=[]).push(a.scoreAdjust);a.scoreAdjust=next;return a.id;
}
export const pendingSuggestionText=n=>'有'+n+'条加减分建议待HRBP审批';
export const ADJUST_LABEL={plus:'加分',minus:'减分'};
export const adjustPoints=(i,minus='-')=>i.zero?ZERO_TEXT:(i.kind==='plus'?'+':minus)+i.points;
export const adjustRows=x=>{const ruled=x?.items?.some(i=>i.rule);return [['类别','分数','原因',...(ruled?['适用规则']:[])],...(x?.items?.length?x.items.map(i=>[ADJUST_LABEL[i.kind],adjustPoints(i),i.reason,...(ruled?[i.rule||'']:[])]):[['无','','']])];};
