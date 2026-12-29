import {round2} from './rounding.mjs';
import {createHash} from 'node:crypto';
import {AppError} from './errors.mjs';

export const EXTERNAL_OKR_SOURCE_ID='customer-service-okr';
// Persist field IDs, never names: table owners can rename columns without changing the binding.
export const EXTERNAL_OKR_FIELD_IDS=Object.freeze({
 owner:'fldneg53Jz',period:'flda5rWJhu',periodSelect:'fldbojvfR8',weight:'fldsdfUhsF',
 score:'fldgsr3o1q',timeliness:'fld7Gnik7B',quality:'fldZwZRcN9',
 excluded:'fld1lVyaG4',pending:'fldtbKGWRf',recordType:'fldk57bILd',scope:'flduwoEsYL'
});
const countedTypes=new Set(['月度考核','长期事项月度考核']);
const blank=value=>value===undefined||value===null||value==='';
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
function invalid(message,code='EXTERNAL_OKR_SOURCE_INVALID'){
 const error=new AppError(message,409);error.code=code;return error;
}
export function resolveExternalOkrFields(fields){
 if(!Array.isArray(fields))throw invalid('飞书多维表格字段响应不完整');
 const byId=new Map(),byName=new Map();
 for(const field of fields){
  if(!field?.field_id||!field.field_name)throw invalid('飞书多维表格字段缺少标识或名称');
  if(byId.has(field.field_id)||byName.has(field.field_name))throw invalid('飞书多维表格字段标识或名称重复');
  byId.set(field.field_id,field.field_name);byName.set(field.field_name,field.field_id);
 }
 return Object.fromEntries(Object.entries(EXTERNAL_OKR_FIELD_IDS).map(([key,id])=>{
  if(!byId.has(id))throw invalid('飞书 OKR 表缺少已绑定字段：'+id,'EXTERNAL_OKR_FIELD_MISSING');
  return [key,byId.get(id)];
 }));
}
function formulaNumber(value){
 if(blank(value))return null;
 if(typeof value==='number'&&Number.isFinite(value))return value;
 if(value&&value.type===2&&Array.isArray(value.value)&&value.value.length===1&&typeof value.value[0]==='number'&&Number.isFinite(value.value[0]))return value.value[0];
 throw new Error('公式不是有效数值');
}
function rawNumber(value){
 if(blank(value))return null;
 if(typeof value==='number'&&Number.isFinite(value))return value;
 throw new Error('不是有效数值');
}
function formulaText(value){
 if(blank(value))return '';
 if(typeof value==='string')return value;
 if(value?.type!==1||!Array.isArray(value.value))throw new Error('公式不是有效文本');
 return value.value.map(part=>{
  if(typeof part==='string')return part;
  if(part?.type==='text'&&typeof part.text==='string')return part.text;
  throw new Error('公式不是有效文本');
 }).join('');
}
function parseMonth(value){
 if(typeof value!=='string')return null;
 const m=value.trim().match(/^(\d{4})(?:年(0?[1-9]|1[0-2])月|-(0[1-9]|1[0-2]))$/);
 return m?`${m[1]}-${String(Number(m[2]||m[3])).padStart(2,'0')}`:null;
}
function checkbox(value,name){
 if(blank(value)||value===false)return false;
 if(value===true)return true;
 throw invalid('飞书 OKR 表的“'+name+'”不是有效勾选值');
}
function ownerOf(value){
 if(!Array.isArray(value)||value.length!==1||!/^ou_[A-Za-z0-9_-]+$/.test(value[0]?.id||''))throw invalid('飞书 OKR 表存在负责人为空、多选或身份标识无效的计分记录');
 return {openId:value[0].id,name:typeof value[0].name==='string'?value[0].name:''};
}

/** Parse the complete selected view. Missing/ambiguous identity is source-fatal; scored rows fail closed per employee/month. */
export function parseExternalOkrSnapshot({fields,records,fetchedAt=new Date().toISOString(),sourceId=EXTERNAL_OKR_SOURCE_ID}={}){
 const names=resolveExternalOkrFields(fields);
 if(!Array.isArray(records))throw invalid('飞书 OKR 表记录响应不完整');
 if(!Number.isFinite(Date.parse(fetchedAt)))throw invalid('飞书 OKR 同步时间无效');
 const groups=new Map(),ids=new Set();let excludedRecordCount=0;
 for(const record of records){
  const id=record?.record_id;
  if(typeof id!=='string'||!id||ids.has(id))throw invalid('飞书 OKR 表记录编号缺失或重复');
  ids.add(id);
  if(!record.fields||typeof record.fields!=='object'||Array.isArray(record.fields))throw invalid('飞书 OKR 表记录字段响应不完整');
  const raw=Object.fromEntries(Object.entries(names).map(([key,name])=>[key,record.fields[name]??null]));
  if(checkbox(raw.excluded,'历史排除')||checkbox(raw.pending,'待核对')||!countedTypes.has(raw.recordType)){excludedRecordCount++;continue;}
  let scope;
  try{scope=formulaNumber(raw.scope);}catch{throw invalid('飞书 OKR 表的“考核范围”公式无效');}
  if(scope===0){excludedRecordCount++;continue;}
  if(scope!==1)throw invalid('飞书 OKR 表的“考核范围”公式缺失或不为 0/1');
  const owner=ownerOf(raw.owner);let period;
  try{period=formulaText(raw.period);}catch{throw invalid('飞书 OKR 表的“周期标准”公式无效');}
  const month=parseMonth(period),selected=parseMonth(raw.periodSelect);
  if(!month||!selected||month!==selected)throw invalid('飞书 OKR 表存在月份缺失或“周期标准”与“OKR周期”不一致的计分记录');
  const key=owner.openId+':'+month;
  if(!groups.has(key))groups.set(key,{...owner,month,rows:[],problems:[]});
  const group=groups.get(key),problems=[];
  let weight=null,score=null,timeliness=null,quality=null;
  for(const [field,label,max,formula] of [['weight','权重',1,false],['score','工作事项百分制总分',100,true],['timeliness','上级时效评分',10,false],['quality','上级质量评分',10,false]]){
   let value=null;
   try{value=(formula?formulaNumber:rawNumber)(raw[field]);}catch{problems.push(`${id}：${label}无效`);}
   if(value!==null&&(value<0||value>max))problems.push(`${id}：${label}超出 0—${max} 范围`);
   if(field==='weight')weight=value;if(field==='score')score=value;if(field==='timeliness')timeliness=value;if(field==='quality')quality=value;
  }
  if(weight===null)problems.push(`${id}：缺少权重`);
  const rated=timeliness!==null&&quality!==null;
  if(rated&&score===null)problems.push(`${id}：缺少工作事项百分制总分`);
  if(rated&&weight!==null&&score!==null&&Math.abs(score-10*((timeliness+quality)/2)*weight)>0.000001)problems.push(`${id}：总分公式与上级评分、权重不一致`);
  group.problems.push(...problems);group.rows.push({id,weight,score,timeliness,quality,rated,source:stable(raw)});
 }
 const entries=[...groups.values()].map(group=>{
  const rows=group.rows.sort((a,b)=>a.id.localeCompare(b.id)),problems=[...new Set(group.problems)].sort();
  const weight=rows.reduce((total,row)=>total+(row.weight??0),0);
  if(Math.abs(weight-1)>0.000001)problems.push('计分记录权重合计必须为 100%');
  const ratedCount=rows.filter(r=>r.rated).length;
  const score=problems.length||ratedCount!==rows.length?null:round2(rows.reduce((total,row)=>total+row.score,0));
  if(score!==null&&(score<0||score>100))problems.push('汇总总分超出 0—100 范围');
  const entry={openId:group.openId,name:group.name,month:group.month,score:problems.length?null:score,recordIds:rows.map(r=>r.id),problems,ratedCount,recordCount:rows.length};
  return {...entry,fingerprint:digest(stable({sourceId,openId:entry.openId,month:entry.month,score:entry.score,problems,rows}))};
 }).sort((a,b)=>a.month.localeCompare(b.month)||a.openId.localeCompare(b.openId));
 return {sourceId,entries,fetchedAt:new Date(fetchedAt).toISOString(),recordCount:records.length,excludedRecordCount};
}
