// 考核进度与汇总 → 已完成考核：评分齐全（待发布）或已发布的员工及各项分数。
// 只读取进度接口已按权限裁剪的行，不额外暴露数据。
export const COMPLETED_COLUMNS=[['work','工作事项'],['quality','核心素质'],['okr','OKR'],['collaboration','跨部门'],['bonus','加减分']];
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
export function completedRow(r){
 const m=r.metrics||{};
 return {id:r.id,employeeId:r.employeeId,name:r.name,department:r.department||'',departmentPath:r.departmentPath||r.department||'',position:r.position||'',
  published:!!r.published,status:r.published?r.status:'评分齐全待发布',publishedAt:r.publishedAt||'',
  score:num(r.score),grade:r.grade||'',gradeReason:r.gradeReason||'',
  ...Object.fromEntries(COMPLETED_COLUMNS.map(([k])=>[k,k==='bonus'&&m.adjust?.zero?null:num(k==='bonus'&&m.adjust&&num(m.bonus)!==null?Math.round((m.bonus+m.adjust.plus-m.adjust.minus)*100)/100:m[k])]))};
}
export function completedResults(rows,{view='all',query='',sort='score_desc'}={}){
 const done=(rows||[]).filter(r=>r.participationStatus!=='本月免考'&&(r.published||r.scoringReady)).map(completedRow);
 const scores=done.map(r=>r.score).filter(v=>v!==null),grades={};
 for(const r of done)if(r.grade)grades[r.grade]=(grades[r.grade]||0)+1;
 const stats={count:done.length,published:done.filter(r=>r.published).length,pending:done.filter(r=>!r.published).length,
  average:scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length*10)/10:null,grades};
 const q=query.trim(),cmp=(a,b)=>(a??-Infinity)-(b??-Infinity);
 const list=done.filter(r=>(view==='all'||view==='published'&&r.published||view==='pending'&&!r.published)&&(!q||[r.name,r.departmentPath,r.position,r.grade].join(' ').includes(q)));
 list.sort(sort==='score_asc'?(a,b)=>cmp(a.score,b.score)||a.name.localeCompare(b.name,'zh'):sort==='dept'?(a,b)=>a.departmentPath.localeCompare(b.departmentPath,'zh')||cmp(b.score,a.score):(a,b)=>cmp(b.score,a.score)||a.name.localeCompare(b.name,'zh'));
 return {stats,rows:list};
}
