import {formPreview,FORM_TYPE} from './form-engine.mjs';
import {formSheets} from './form-export.mjs';
import {EMPLOYMENT_TYPES,employmentType} from './employment-type.mjs';
import {ensure} from './errors.mjs';
// 单个员工绩效考核表导出（Excel）：考核内容与打分明细，供管理员和该员工的HRBP下载。
// 进行中的考核按当前测算导出并明确标注；已发布 / 已归档的考核使用发布时冻结的结果。
const STATUS={active:'进行中（未发布，分数为当前测算）',published:'已发布',archived:'已归档'};
const isAdmin=u=>u.roles?.includes('admin');
export function canExportAssessmentSheet(s,u,a){
 if(!a)return false;
 if(isAdmin(u))return true;
 // HRBPs never export their own form: it names their cross-department reviewers, which employees must not see.
 return a.employeeId!==u.id&&u.roles?.includes('hrbp')&&(a.hrbpId===u.id||s.people.find(p=>p.id===a.employeeId)?.hrbpId===u.id);
}
function localTime(v){if(!v)return '';const d=new Date(v);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d):String(v);}
export function assessmentSheet(s,u,id,now=new Date()){
 const a=s.assessments.find(x=>x.id===id);ensure(a&&canExportAssessmentSheet(s,u,a),'仅管理员或该员工的HRBP可以导出考核表',403);
 ensure(a.formVersion===FORM_TYPE,'该考核单格式不支持导出考核表',409);
 const cycle=s.cycles.find(c=>c.id===a.cycleId)||{},rule=s.rules.find(r=>r.id===cycle.ruleId),active=a.status==='active';
 const preview=active?formPreview(s,a,rule):null,assessment=structuredClone(a);
 if(active)Object.assign(assessment,{calculationSnapshot:preview,finalScore:preview.finalScore,grade:preview.grade,gradeReason:preview.gradeReason,ruleSnapshot:assessment.ruleSnapshot||(rule?structuredClone(rule):null)});
 const p=assessment.calculationSnapshot||{},name=pid=>s.people.find(x=>x.id===pid)?.name||'';
 const people=s.people.map(x=>({id:x.id,name:x.name})),tasks=s.tasks.filter(t=>t.assessmentId===a.id);
 const ar={month:cycle.month,snapshot:{assessment,tasks,people,cycle,pilot:s.pilotWorkspace||null}};
 const etype=p.employmentType||employmentType(s.people.find(x=>x.id===a.employeeId));
 const show=v=>v===null||v===undefined||v===''?'未评':v;
 const overview=['考核表概览',[['项目','内容'],
  ['员工',a.employeeName],['部门',a.department||''],['岗位',a.position||''],['员工类型',EMPLOYMENT_TYPES[etype]],['考核月份',cycle.month||''],['考核状态',STATUS[a.status]||a.status],
  ['直属上级',name(a.managerId)],['HRBP',name(a.hrbpId)],
  ['工作事项（百分制）',show(p.work)],['核心素质（百分制）',show(p.quality)],['OKR（10分制）',show(p.okr)],['跨部门协作（10分制）',show(p.collaboration)],['加分',show(p.bonus)],
  ['总分',show(assessment.finalScore)],['等级',assessment.grade||(active?'待评分齐全后判定':'')],['等级判定依据',assessment.gradeReason||p.gradeReason||''],
  ...(active&&p.blockers?.length?[['尚未完成的环节',p.blockers.join('；')]]:[]),
  ['发布时间',localTime(a.publishedAt)||'未发布'],['导出人',u.name],['导出时间',localTime(now.toISOString())],
  ['说明',active?'本月考核尚未发布，分数与等级为导出时的测算值，以发布结果为准。':'分数与等级为发布时冻结的正式结果。']]];
 const sheets=[overview,...formSheets(ar)];
 return {fileName:`${cycle.month||''}_${a.employeeName}_绩效考核表${active?'（未发布）':''}.xlsx`,sheets};
}
