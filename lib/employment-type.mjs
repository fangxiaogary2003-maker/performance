import {isHrbpOf} from './hrbp-of.mjs';
import {ensure} from './errors.mjs';
// 员工类型：正式员工（默认）/ 试用期员工。管理员和该员工的HRBP在“本期考核名单”中设置，转正后改回正式员工。
// 试用期员工未发布的考核按试用期标准定级；已发布的结果保留发布时的等级（calculationSnapshot.employmentType）。
export const EMPLOYMENT_TYPES={regular:'正式员工',probation:'试用期员工'};
export const employmentType=p=>p?.employmentType==='probation'?'probation':'regular';
// 员工类别：职员（默认）/ 产线员工。产线员工按产线标准定级（≥98 优秀，95 良好，90 合格，<90 不合格），
// 不执行双门槛，试用期也按产线标准；绩效报告中与职员分开统计。
export const STAFF_CATEGORIES={staff:'职员',production:'产线员工'};
export const staffCategory=p=>p?.staffCategory==='production'?'production':'staff';
// 人员管理中只有一个“员工类型”：正式员工 / 试用期员工 / 产线员工（产线员工按产线标准定级，优先于试用期标准）。
export const PERSON_TYPES={regular:'正式员工',probation:'试用期员工',production:'产线员工'};
export const personType=p=>staffCategory(p)==='production'?'production':employmentType(p);
export const personTypeLabel=(etype,category)=>category==='production'?PERSON_TYPES.production:PERSON_TYPES[etype==='probation'?'probation':'regular'];
export function applyPersonType(p,type,u,at){
 const etype=type==='probation'?'probation':'regular',category=type==='production'?'production':'staff';
 if(employmentType(p)!==etype){p.employmentType=etype;p.employmentTypeChangedAt=at;p.employmentTypeChangedBy=u.id;}
 if(staffCategory(p)!==category){p.staffCategory=category;p.staffCategoryChangedAt=at;p.staffCategoryChangedBy=u.id;}
}
export function canSetEmploymentType(s,u,p){
 if(s.pilotWorkspace||!p)return false;
 if(u.roles?.includes('admin'))return true;
 return p.id!==u.id&&u.roles?.includes('hrbp')&&isHrbpOf(u,p);
}
export function setEmploymentType(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不调整员工类型',403);
 ensure(Object.hasOwn(EMPLOYMENT_TYPES,b?.type),'请选择员工类型');
 const ids=[...new Set(Array.isArray(b.personIds)?b.personIds:[b.personId].filter(Boolean))];ensure(ids.length&&ids.length<=500,'请选择员工');
 const people=ids.map(id=>s.people.find(p=>p.id===id));ensure(people.every(Boolean),'人员不存在',404);
 const denied=people.filter(p=>!canSetEmploymentType(s,u,p));ensure(!denied.length,(denied.some(p=>p.id===u.id)?'不能调整本人的员工类型':'仅管理员或该员工的HRBP可以设置员工类型')+'：'+denied.map(p=>p.name).join('、'),403);
 for(const p of people){if(employmentType(p)===b.type)continue;p.employmentType=b.type;p.employmentTypeChangedAt=at;p.employmentTypeChangedBy=u.id;}
 return ids.length===1?ids[0]:'people';
}
export function setStaffCategory(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不调整员工类别',403);
 ensure(Object.hasOwn(STAFF_CATEGORIES,b?.category),'请选择员工类别');
 const ids=[...new Set(Array.isArray(b.personIds)?b.personIds:[b.personId].filter(Boolean))];ensure(ids.length&&ids.length<=500,'请选择员工');
 const people=ids.map(id=>s.people.find(p=>p.id===id));ensure(people.every(Boolean),'人员不存在',404);
 const denied=people.filter(p=>!canSetEmploymentType(s,u,p));ensure(!denied.length,(denied.some(p=>p.id===u.id)?'不能调整本人的员工类别':'仅管理员或该员工的HRBP可以设置员工类别')+'：'+denied.map(p=>p.name).join('、'),403);
 for(const p of people){if(staffCategory(p)===b.category)continue;p.staffCategory=b.category;p.staffCategoryChangedAt=at;p.staffCategoryChangedBy=u.id;}
 return ids.length===1?ids[0]:'people';
}
// 考核人员维护中的“员工类别”：正式员工 / 试用期员工 / 产线员工，三选一。
export function setPersonType(s,u,b,at){
 ensure(!s.pilotWorkspace,'独立测试中不调整员工类别',403);
 ensure(Object.hasOwn(PERSON_TYPES,b?.type),'请选择员工类别');
 const ids=[...new Set(Array.isArray(b.personIds)?b.personIds:[])];ensure(ids.length&&ids.length<=500,'请选择员工');
 const people=ids.map(id=>s.people.find(p=>p.id===id));ensure(people.every(Boolean),'人员不存在',404);
 const denied=people.filter(p=>!canSetEmploymentType(s,u,p));ensure(!denied.length,(denied.some(p=>p.id===u.id)?'不能调整本人的员工类别':'仅管理员或该员工的HRBP可以设置员工类别')+'：'+denied.map(p=>p.name).join('、'),403);
 for(const p of people)applyPersonType(p,b.type,u,at);
 return ids.length===1?ids[0]:'people';
}
export function employmentMutate(s,u,action,b,at){
 if(action==='setPersonType')return {target:setPersonType(s,u,b,at)};
 if(action==='setEmploymentType')return {target:setEmploymentType(s,u,b,at)};
 if(action==='setStaffCategory')return {target:setStaffCategory(s,u,b,at)};
 return null;
}
