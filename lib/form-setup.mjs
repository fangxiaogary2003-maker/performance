// 考评表设置：跨部门配置、工作任务考评方式和额外的加减分项一次保存。
// 各部分沿用原有的单项保存规则；任何一部分不通过，整次都不保存。
import {ensure} from './errors.mjs';
import {hrbpOkrSource} from './hrbp-okr-source.mjs';
import {SHEET_WAYS} from './work-sheet.mjs';
export function saveFormSetup(s,u,b,mutate){
 const a=s.assessments.find(a=>a.id===b.id);ensure(a,'考核单不存在',404);
 ensure(typeof b.cross==='boolean'||b.sheet||b.direct||b.extra,'没有需要保存的修改');ensure(!(b.sheet&&b.direct),'工作任务只能选择一种考评方式');
 ensure(!b.direct||b.direct.source===hrbpOkrSource(s,a),'工作任务得分的来源刚被更新，请核对后再保存',409);
 const next=structuredClone(s),actor=next.people.find(p=>p.id===u.id);
 if(typeof b.cross==='boolean')mutate(next,actor,'setCrossReview',{ids:[a.id],enabled:b.cross});
 if(b.sheet)mutate(next,actor,'saveWorkSheet',{id:a.id,kind:'hrbp',version:b.sheet.version,rows:b.sheet.rows});
 if(b.sheet&&SHEET_WAYS.includes(b.sheet.way)&&b.sheet.way!=='direct'){const x=next.assessments.find(x=>x.id===a.id);x.formPlan={...x.formPlan,way:b.sheet.way};}
 if(b.direct)mutate(next,actor,'setDirectScore',{id:a.id,source:hrbpOkrSource(next,next.assessments.find(x=>x.id===a.id))});
 if(b.extra)mutate(next,actor,'saveExtraRules',{id:a.id,expected:b.extra.expected,rules:b.extra.rules});
 Object.assign(s,next);
}
