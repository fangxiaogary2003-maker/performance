import {ensure} from './errors.mjs';
import {availableModules,supportedModuleControl,moduleEnabled,MODULE_LABELS} from './module-policy.mjs';
export function setAssessmentModules(s,u,a,b,{at,sourceFor}){
 ensure(u.roles.includes('admin'),'仅管理员可设置员工当月考评项目',403);ensure(a,'考核单不存在',404);ensure(a.status==='active','已发布或归档的考核不能修改项目',409);ensure(supportedModuleControl(a),'仅当前月度独立评分模式支持项目开关',409);
 ensure(typeof b.reason==='string'&&b.reason.trim()&&b.reason.length<=2000,'请填写调整原因，最多2000字');ensure(b.expectedVersion===(a.moduleParticipationVersion||0),'考评项目已更新，请刷新后核对',409);
 const keys=availableModules(a);ensure(b.modules&&typeof b.modules==='object'&&!Array.isArray(b.modules)&&Object.keys(b.modules).every(k=>Object.hasOwn(MODULE_LABELS,k))&&keys.every(k=>typeof b.modules[k]==='boolean'),'请明确选择每个考评项目');
 const next=Object.fromEntries(keys.map(k=>[k,b.modules[k]])),previous=Object.fromEntries(keys.map(k=>[k,moduleEnabled(a,k)]));
 if(keys.every(k=>next[k]===previous[k]))return false;
 const sources=Object.fromEntries(['employee','manager','hrbp'].map(k=>[k,sourceFor(s,a,k)]));
 (a.moduleParticipationHistory||=[]).push({at,actorId:u.id,actorName:u.name,reason:b.reason.trim(),previous,next:structuredClone(next),version:a.moduleParticipationVersion||0});
 a.moduleParticipation=next;a.moduleParticipationVersion=(a.moduleParticipationVersion||0)+1;a.moduleParticipationReason=b.reason.trim();
 if(!next.quality&&next.collaboration){a.moduleWorkflowId||=a.monthlySubmission?.id||crypto.randomUUID();a.collaborationStartedByExemption=true;}
 for(const kind of ['employee','manager','hrbp'])if(a.monthlyFormDrafts?.[kind]?.source===sources[kind])a.monthlyFormDrafts[kind].source=sourceFor(s,a,kind);
 return true;
}
