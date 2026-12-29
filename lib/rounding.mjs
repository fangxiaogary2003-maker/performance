// 四舍五入到两位小数。先去掉浮点误差再取整，89.995 这样的数不会被舍成 89.99。
export const roundTo=(v,n=2)=>Math.round(Number((v*10**n).toFixed(6)))/10**n;
export const round2=v=>roundTo(v,2);
// 算式里用的得分保留四位小数，写出来的数字才能对上总分。没有评分的项目不写。
export const exactScores=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>typeof v==='number'&&Number.isFinite(v)).map(([k,v])=>[k,roundTo(v,4)]));
