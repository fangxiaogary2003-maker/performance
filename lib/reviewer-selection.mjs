// Presentation validation only. The server remains the authority for assignment.
export function reviewerSelectionState(data,subjects,ids,query=''){
 const directory=Array.isArray(data.reviewerCandidates)?data.reviewerCandidates:data.people||[];
 const candidatesById=new Map(directory.map(p=>[p.id,p])),peopleById=new Map((data.people||[]).map(p=>[p.id,p]));
 const problemFor=id=>{
  const candidate=candidatesById.get(id),reference=peopleById.get(id),person=reference||candidate;
  if(!person)return {problem:'missing',reason:'人员不存在，请移除后重新选择'};
  if(person.active===false||candidate?.active===false)return {problem:'inactive',reason:'账号已停用，请移除或联系管理员核对'};
  if(!candidate||candidate.active!==true)return {problem:'unavailable',reason:'不在当前可选名单，请刷新后核对'};
  if(!candidate.dept)return {problem:'department_missing',reason:'部门尚未配置，暂不能指定'};
  if(subjects.some(a=>a.employeeId===id))return {problem:'self',reason:'不能指定被考核员工本人'};
  if(subjects.some(a=>a.department===candidate.dept))return {problem:'same_department',reason:'与所选考核员工同部门，不能指定'};
  return {problem:null,reason:''};
 };
 // Preserve every selected position, including unavailable IDs, until explicitly removed.
 const entries=ids.map((id,index)=>{const candidate=candidatesById.get(id),reference=peopleById.get(id),person=reference||candidate,problem=problemFor(id);return {id,index,name:person?.name||'未找到人员',dept:person?.dept||candidate?.dept||'',...problem,valid:!problem.problem};});
 const duplicate=new Set(ids).size!==ids.length,issues=entries.filter(p=>!p.valid).map(p=>p.name+'：'+p.reason);
 if(duplicate)issues.push('评分人重复，请选择两位不同的评分人');
 if(!subjects.length)issues.push('当前没有有效考核对象，请关闭后重新打开分派');
 const text=String(query).trim().normalize('NFKC').toLocaleLowerCase();
 const candidates=directory.filter(p=>!problemFor(p.id).problem&&(!text||(p.name+' '+p.dept).normalize('NFKC').toLocaleLowerCase().includes(text)));
 return {entries,candidates,issues,canSave:subjects.length>0&&ids.length===2&&!duplicate&&entries.every(p=>p.valid)};
}
