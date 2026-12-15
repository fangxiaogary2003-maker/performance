import {ensure} from './errors.mjs';

const decimal = n => typeof n === 'number' && Number.isFinite(n);
const score = n => decimal(n) && n >= 0 && n <= 10;
const rounded = value => Math.round((value + Number.EPSILON) * 100) / 100;
export function contribution(task, rating) {
  return !task.problem && decimal(task.weight) && score(rating?.time) && score(rating?.quality)
    ? (rating.time + rating.quality) * task.weight / 20 : null;
}

// Subtasks and excluded records are evidence only. Round once, after summing.
export function summarizeReview({tasks,ratings}) {
  let count = 0, weight = 0, total = 0, self = 0, selfComplete = true;
  for (const task of tasks) {
    const value = contribution(task,ratings[task.id]);
    if (value !== null) { count++; total += value; }
    const reference = contribution(task,task);
    if (reference === null) selfComplete = false;
    else self += reference;
    weight += task.weight;
  }
  const blocked = tasks.some(t=>t.problem);
  const valid = !blocked && tasks.every(t=>decimal(t.weight)) && Math.abs(weight-100) < 1e-8;
  const ready = valid && tasks.length > 0 && count === tasks.length;
  return {count, size:tasks.length, weight:Number(weight.toFixed(4)), valid,
    total:ready ? rounded(total) : null, self:selfComplete && valid ? rounded(self) : null,
    status:blocked ? '来源待核对' : !tasks.length ? '待导入' : !valid ? '权重待核对' : ready ? '评分齐全' : '待评分'};
}

const text = (v,max,label) => {
  ensure(typeof v==='string' && v.length<=max && !v.includes('\0'),label+'格式或长度有误');
  return v.trim();
};
export function reviewUrl(input) {
  const value = text(input ?? '',2048,'链接');
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch {}
  ensure(url?.protocol==='https:' && !url.username && !url.password,'请填写有效的 HTTPS 链接');
  return url.href;
}
export function reviewRating(r) {
  ensure(r && typeof r==='object' && !Array.isArray(r),'评分格式无效');
  const {time=null,quality=null,note=''} = r;
  ensure([time,quality].every(v=>v===null||score(v)),'时效和质量评分须为 0 至 10 分');
  return {time,quality,note:text(note,2000,'评语')};
}
function rows(input,header,columns) {
  const lines = textPreservingTabs(input).split(/\r?\n/).filter(line=>line.trim())
    .map(line=>line.split('\t').map(v=>v.trim()));
  if(lines[0]?.[0].replace(/\s/g,'')===header) lines.shift();
  ensure(lines.length && lines.length<=500,'请粘贴 1 至 500 行有效记录');
  const ids = new Set();
  for(const [i,line] of lines.entries()) {
    const [id,title] = line;
    ensure(line.length<=columns && id && id.length<=160 && title && title.length<=500 && !ids.has(id)
      && !Object.hasOwn(Object.prototype,id),'第 '+(i+1)+' 行的列数、记录 ID 或名称有误，请检查重复记录');
    ids.add(id);
  }
  return lines;
}
function textPreservingTabs(input) {
  ensure(typeof input==='string' && input.length<=500000 && !input.includes('\0'),'导入内容过长或格式无效');
  return input;
}
export function parseReviewTasks(input) {
  return rows(input,'源记录ID',8).map(([id,title,raw='',time='',quality='',progress='',evidence='',selfNote=''],i)=>{
    const number = (v,max,label) => {
      ensure(/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(v) && Number(v)<=max,'第 '+(i+1)+' 行'+label+'应在 0–'+max+' 之间');
      return Number(v);
    };
    return {id,title,weight:number(raw.replace(/[%％]$/,'').trim(),100,'权重'),
      time:time===''?null:number(time,10,'时效自评'),quality:quality===''?null:number(quality,10,'质量自评'),
      progress:text(progress,5000,'完成情况'),evidence:text(evidence,10000,'成果'),selfNote:text(selfNote,5000,'自评说明')};
  });
}
export function parseReviewChildren(input) {
  return rows(input,'子任务记录ID',5).map(([id,title,status='',evidence='',url=''])=>
    ({id,title,status:text(status,5000,'完成情况'),evidence:text(evidence,10000,'成果'),url:reviewUrl(url)}));
}
export function parseRelatedLinks(input) {
  const lines=textPreservingTabs(input).split(/\r?\n/).filter(line=>line.trim());
  ensure(lines.length<=500,'关联子任务过多');
  return lines.map((line,i)=>{
    const [title,url,...extra]=line.split('\t');
    ensure(title.trim() && !extra.length,'请检查第 '+(i+1)+' 行子任务名称与链接');
    return {title:text(title,500,'子任务名称'),url:reviewUrl(url)};
  });
}
export function linkedChildren(record,id) {
  const result=[...(record.children?.[id]||[])];
  for(const child of record.taskLinks?.[id]?.children||[]){
    if(!result.some(item=>child.url ? item.url===child.url : item.title===child.title)) result.push(child);
  }
  return result;
}
