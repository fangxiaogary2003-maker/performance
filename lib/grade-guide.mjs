import {GRADE_BANDS,PROBATION_BANDS,PRODUCTION_BANDS,GRADING_POLICY_ID} from './grade-policy.mjs';
import {PERSON_TYPES,personType} from './employment-type.mjs';
import {isQuarter,isRegular} from './assess-kind.mjs';
import {moduleEnabled,availableModules} from './module-policy.mjs';
// “我的绩效”里的绩效归档规则：总分落在哪一档、对应什么等级。按本人的员工类型显示；季度、转正考核有各自的口径。
const round=v=>Math.round((v-0.01)*100)/100;
const ranges=bands=>bands.map((b,i)=>({label:b.label,range:i===0?b.minimum+'分及以上':b.minimum?`${b.minimum}—${round(bands[i-1].minimum)}分`:bands[i-1].minimum+'分以下'}));
const LEGACY_BANDS=[{minimum:90,label:'优秀'},{minimum:75,label:'合格'},{minimum:70,label:'待改进'},{minimum:0,label:'不合格'}];
export function gradeGuide(person,a=null,rule=null){
 const snap=a&&a.status!=='active'?a.calculationSnapshot:null;
 // 已出结果的按发布时的员工类型显示，与当时的等级一致；其余按当前类型。
 const type=snap?personType(snap):personType(person),quarter=isQuarter(a),regular=isRegular(a),typeLabel=PERSON_TYPES[type];
 const policy=snap?.gradingPolicy||rule?.gradingPolicy,legacy=!!(snap||rule)&&!quarter&&type==='regular'&&!regular&&!!rule&&policy!==GRADING_POLICY_ID;
 let bands=GRADE_BANDS,basis='先看两项门槛，再按总分归档。',notes=[];
 if(quarter)basis='季度考核只看总分归档。';
 else if(type==='production'){bands=PRODUCTION_BANDS;basis='产线员工只看总分归档。';}
 else if(regular||type==='probation'){bands=PROBATION_BANDS;basis=regular?'转正考核按试用期标准，只看总分归档。':'试用期员工只看当月总分归档。';if(!regular)notes.push('连续两个月在75—79.99分的，由HRBP复核是否评定为试用期不合格。');}
 else if(legacy){bands=LEGACY_BANDS;basis='按总分归档。';if(rule?.gateEnabled)notes.push(`工作事项或核心素质低于7.5分（10分制）的，最高为${rule.gateOutcome==='unqualified'?'不合格':'待改进'}。`);}
 else notes.push('工作事项、核心素质两项都达到7.5分（10分制），才按总分归档。','任一项低于7.5分，最高为待改进；任一项低于7分，直接为不合格。');
 notes.push(`${quarter?'触碰季度考核红线项或':''}严重违规、失职的，总分判0分，等级为${bands.at(-1).label}。`);
 const partial=!!a&&availableModules(a).some(k=>!moduleEnabled(a,k));if(partial)notes.unshift('本期有考评项目已关闭，不合成总分，也不归档定级。');
 return {type,typeLabel,title:quarter?'季度考核':regular?'转正考核':typeLabel,basis,bands:ranges(bands),notes,grade:a&&a.status!=='active'?a.grade||snap?.grade||'':''};
}
