import {zeroCause,adjustRules,redLines,redTouched} from './score-adjust.mjs';
import {isHrbpOf,hrbpIdsOf,hrbpNames,formRule} from './hrbp-of.mjs';
import {isQuarter,isRegular,formTitle,KIND_LABELS,formKind} from './assess-kind.mjs';
import {PROFIT_RULE,TALENT_ITEMS,combinedItem} from './quarter-items.mjs';
import {formPreview,FORM_TYPE} from './form-engine.mjs';
import {formSheets} from './form-export.mjs';
import {externalOkrExport,effectiveOkr} from './external-okr.mjs';
import {sheetActive,rowsType,SHEET_FORMULA} from './work-sheet.mjs';
import {employmentType,staffCategory,personTypeLabel} from './employment-type.mjs';
import {ensure} from './errors.mjs';
import {scoreExplanation,fmt} from './score-explain.mjs';
// 单个员工绩效考核表导出（Excel）：考核内容与打分明细，供管理员和该员工的HRBP下载。
// 进行中的考核按当前测算导出并明确标注；已发布 / 已归档的考核使用发布时冻结的结果。
const STATUS={active:'进行中（未发布，分数为当前测算）',published:'已发布',archived:'已归档'};
const isAdmin=u=>u.roles?.includes('admin');
export function canExportAssessmentSheet(s,u,a){
 if(!a)return false;
 if(isAdmin(u))return true;
 // HRBPs never export their own form: it names their cross-department reviewers, which employees must not see.
 return a.employeeId!==u.id&&u.roles?.includes('hrbp')&&(isHrbpOf(u,a)||isHrbpOf(u,s.people.find(p=>p.id===a.employeeId)));
}
// 员工本人：考核结果发布后可查看、下载自己的考核表（跨部门评分人已匿名）。
export const canViewOwnSheet=(u,a)=>!!a&&a.employeeId===u.id&&['published','archived'].includes(a.status);
export const canViewAssessmentSheet=(s,u,a)=>canExportAssessmentSheet(s,u,a)||canViewOwnSheet(u,a);
function localTime(v){if(!v)return '';const d=new Date(v);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d):String(v);}
export function assessmentSheet(s,u,id,now=new Date()){
 const a=s.assessments.find(x=>x.id===id);ensure(a&&canViewAssessmentSheet(s,u,a),a?.employeeId===u.id?'考核结果发布后才能查看本人考核表':'仅管理员或该员工的HRBP可以导出考核表',403);
 ensure(a.formVersion===FORM_TYPE,'该考核单格式不支持导出考核表',409);
 const cycle=s.cycles.find(c=>c.id===a.cycleId)||{},rule=formRule(a,s.rules.find(r=>r.id===cycle.ruleId)),active=a.status==='active';
 const preview=active?formPreview(s,a,rule):null,assessment=structuredClone(a);
 if(active)Object.assign(assessment,{calculationSnapshot:preview,finalScore:preview.finalScore,grade:preview.grade,gradeReason:preview.gradeReason,ruleSnapshot:assessment.ruleSnapshot||(rule?structuredClone(rule):null)});
 const p=assessment.calculationSnapshot||{},name=pid=>s.people.find(x=>x.id===pid)?.name||'';
 const people=s.people.map(x=>({id:x.id,name:x.name})),tasks=s.tasks.filter(t=>t.assessmentId===a.id);
 const ar={month:cycle.month,snapshot:{assessment,tasks,people,cycle,pilot:s.pilotWorkspace||null}};
 const etype=p.employmentType||employmentType(s.people.find(x=>x.id===a.employeeId)),category=p.staffCategory||staffCategory(s.people.find(x=>x.id===a.employeeId));
 const show=v=>v===null||v===undefined||v===''?'未评':v;
 // 发布时没有记录员工类型的旧结果是按正式员工定级的：分档标准与当时的等级保持一致，并写明这一点。
 const gradedType=personTypeLabel(p.employmentType,p.staffCategory),typeNow=personTypeLabel(etype,category);
 const x=scoreExplanation({p,gradedAs:!active&&gradedType!==typeNow?gradedType:'',rule:assessment.ruleSnapshot||rule||{},finalScore:assessment.finalScore,grade:assessment.grade,redline:a.redline||(p.adjust?.zero?zeroCause(a):null),workSheet:sheetActive(assessment)&&rowsType(assessment.workSheet.rows)}),ten=v=>typeof v==='number'?Number(fmt(v)):'未评';
 const overview=['考核表概览',[['项目','内容'],
  ['员工',a.employeeName],['部门',a.department||''],['岗位',a.position||''],['员工类型',personTypeLabel(etype,category)],...(a.kind?[['考核类别',KIND_LABELS[formKind(a)]+(isRegular(a)?'（考核整个试用期的表现）':'')]]:[]),[isQuarter(a)?'考核季度':isRegular(a)?'发起月份':'考核月份',isQuarter(a)?a.quarter:cycle.month||''],['考核状态',STATUS[a.status]||a.status],
  ['直属上级',name(a.managerId)],['HRBP',hrbpNames(s.people,a)],
  ['总分（百分制）',assessment.finalScore==null&&['selected_modules','independent_modules'].includes(p.scoringMode)?(p.enabledModules&&!p.enabledModules.length?'本月免考':'不合成总分'):show(assessment.finalScore)],['总分计算',x.total],['等级',assessment.grade||(active?'待评分齐全后判定':'')],['等级判定依据',x.gradeText],
  ...(active&&p.blockers?.length?[['尚未完成的环节',p.blockers.join('；')]]:[]),
  ['发布时间',localTime(a.publishedAt)||'未发布'],['导出人',u.name],['导出时间',localTime(now.toISOString())],
  ['说明',active?'考核尚未发布，分数与等级为导出时的测算值，以发布结果为准。':a.typeRegrade?`分数为发布时冻结的正式结果；${localTime(a.typeRegrade.at)} 因员工类型由${a.typeRegrade.fromType}调整为${a.typeRegrade.toType}，按新类型重新定级（${a.typeRegrade.fromGrade||'—'} → ${a.typeRegrade.toGrade||'—'}）。`:'分数与等级为发布时冻结的正式结果。']]];
 // 计算依据：只用最简单的说明，替换原来的规则参数清单。
 // 工作任务得分单独成一部分（与月度跨部门评分并列），替代“多维表格OKR / HRBP直接录入OKR”。
 const TASK_NOTE='说明：评分来源于部门负责人根据您本考核周期的实际工作任务结果评分。';
 const ext=externalOkrExport(assessment),direct=p.workItemsEnabled===false,sheet=direct&&sheetActive(assessment),raw=direct?(ext?ext.score:sheet?effectiveOkr(assessment).score:assessment.hrbpOkrEvaluation?.score):null;
 const taskRows=[['考核月份','员工','工作任务得分（10分制）',...(direct?['百分制得分']:[]),'评分说明','确认时间'],
  [cycle.month||'',a.employeeName,typeof x.okr==='number'?Number(fmt(x.okr)):'未评',...(direct?[typeof raw==='number'?raw:'未评']:[]),sheet?SHEET_FORMULA[rowsType(assessment.workSheet.rows)]+'，明细见“工作任务考核表”':direct?(ext?.comment||assessment.hrbpOkrEvaluation?.comment||''):'各项任务（时效分 + 质量分）÷ 2，按任务权重加权，明细见“原表OKR明细”',sheet?assessment.workSheet.scoredAt||'':direct?(ext?.at||assessment.hrbpOkrEvaluation?.at||''):'']];
 const parts=formSheets(ar).filter(([n])=>!['多维表格OKR','HRBP直接录入OKR','候选打分OKR'].includes(n)).map(([n,rows])=>n==='计算依据'?[n,x.rows]:n==='核心素质六项'&&isQuarter(a)?['价值观（占总分10%）',[['价值观',...rows[0].slice(1)],...rows.slice(1)]]:[n,rows]);
 const at=parts.findIndex(([n])=>['月度跨部门评分','协作五项评价'].includes(n));
 if(!(p.weights?.okr===0&&!direct)&&!p.disabledModules?.includes('okr'))parts.splice(at<0?0:at,0,['工作任务得分',taskRows,TASK_NOTE]);
 // 季度考核：人才建设、公司利润、季度考核红线项各成一部分，列与公司季度考核表一致。
 if(isQuarter(a)){const k=parts.findIndex(([n])=>n==='计算依据'),t=assessment.talentEvaluations||{},d=p.profitDetail||{};
  parts.splice(k<0?parts.length:k,0,['人才建设（占总分10%）',[['考核维度','占总分','评分标准','上级评分','HRBP评分','综合得分'],...TALENT_ITEMS.map(i=>[i.name,i.share+'%',i.standard,show(t.manager?.values?.[i.key]),show(t.hrbp?.values?.[i.key]),show(combinedItem(t.manager?.values?.[i.key],t.hrbp?.values?.[i.key],p.weights))]),['小计','10%','',show(p.managerTalent),show(p.hrTalent),show(p.talent)],['上级评分说明','',t.manager?.comment||''],['HRBP评分说明','',t.hrbp?.comment||'']]],
   ['公司利润（占总分10%）',[['利润板块','利润目标（元）','计算规则','实际达成（元）','完成率','得分（10分制）','说明'],['公司',show(d.target),PROFIT_RULE,show(d.actual),typeof d.rate==='number'?d.rate+'%':'未评',show(p.profit),p.profitNote||'']]]);
  parts.push(['季度考核红线项（触碰即一票否决）',[['红线','说明','是否触碰'],...redLines(adjustRules(s)).map(r=>[r.name,r.text,redTouched(assessment,r.id)?'触碰，总分判0分':'未触碰'])]]);}
 const sheets=[overview,...parts];
 // 跨部门评分人匿名：考核表可能转给员工本人，表中不写跨部门评分人姓名，也不写可反推评分人的评分时间。
 for(const sh of sheets){const [n,rows]=sh,h=rows[0]||[],who=h.indexOf('评分人'),time=h.findIndex(x=>x==='评分时间'||x==='提交时间');
  if(who>=0&&n==='原表OKR明细'){const keep=new Set([name(a.managerId),...hrbpIdsOf(a).map(name)].filter(Boolean)),seen=new Map();
   for(const r of rows.slice(1)){if(!r[who]||keep.has(r[who]))continue;if(!seen.has(r[who]))seen.set(r[who],'跨部门评分人'+(seen.size+1));r[who]=seen.get(r[who]);}continue;}
  if(who<0||!['月度跨部门评分','协作五项评价'].includes(n))continue;
  const role=h.indexOf('评分身份'),seen=new Map();
  for(const r of rows.slice(1)){if(!r[who]||(role>=0&&r[role]==='直属上级'))continue;if(!seen.has(r[who]))seen.set(r[who],'跨部门评分人'+(seen.size+1));r[who]=seen.get(r[who]);}
  if(time>=0)sh[1]=rows.map(r=>r.filter((_,i)=>i!==time));}
 // 时间戳统一显示为北京时间。
 const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;for(const [,rows] of sheets)for(const r of rows)r.forEach((v,i)=>{if(typeof v==='string'&&ISO.test(v))r[i]=localTime(v);});
 const monthText=!cycle.month?'':a.kind?formTitle(a,cycle.month):`${cycle.month.slice(0,4)}年${Number(cycle.month.slice(5))}月 绩效`;
 return {fileName:`${isQuarter(a)?a.quarter:cycle.month||''}_${a.employeeName}_${isRegular(a)?'转正':'绩效'}考核表${active?'（未发布）':''}.xlsx`,sheets,
  title:`${a.employeeName} · ${monthText}${a.kind?'表':'考核表'}`,
  note:`${a.department||''}${a.position?' · '+a.position:''} · ${personTypeLabel(etype,category)} · ${STATUS[a.status]||a.status} · 导出：${u.name} ${localTime(now.toISOString())}`};
}
