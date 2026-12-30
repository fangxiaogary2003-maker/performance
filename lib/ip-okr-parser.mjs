import {round2} from './rounding.mjs';
import {createHash} from 'node:crypto';
import {AppError} from './errors.mjs';

export const IP_OKR_SOURCE_ID='intellectual-property-okr';
const sharedFields=Object.freeze({owner:'fldGt9zXfA',timeliness:'fld0eanid9',quality:'fldm1nQHtm',parent:'fld7XH5W4R',title:'flddaCTMHv'});
// These months are explicit source bindings, never the server's current month.
// The two monthly tables have different period, weight and formula field IDs.
export const IP_OKR_TABLE_BINDINGS=Object.freeze([
 Object.freeze({tableId:'tbl64TB7c7QRRBw9',month:'2026-11',fieldIds:Object.freeze({...sharedFields,period:'fldm7NRZHg',weight:'fldtUhxI7B',score:'fldrItG8rU'})}),
 Object.freeze({tableId:'tblLVaAkMHJEQkNJ',month:'2026-12',fieldIds:Object.freeze({...sharedFields,period:'fldaeUJCeJ',weight:'fldrrdWQFc',score:'fldc42ZyXZ'})})
]);
const expectedTypes=Object.freeze({owner:'user',period:'text',weight:'number',score:'formula',timeliness:'number',quality:'number',parent:'link',title:'text'});
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.trim().length>0;
const blank=value=>value===undefined||value===null||(typeof value==='string'&&value.trim()==='');
const validMonth=value=>typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const stable=value=>Array.isArray(value)?value.map(stable):object(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
const digest=value=>createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
const rounded=round2;
const numberText=value=>String(rounded(value));
function invalid(message){const error=new AppError(message,409);error.code='IP_OKR_SOURCE_INVALID';return error;}
function ensure(condition,message){if(!condition)throw invalid(message);}

function validateFields(fields,binding){
 ensure(text(binding?.tableId)&&validMonth(binding?.month),'知识产权 OKR 来源表或固定考核月份配置无效');
 const ids=binding.fieldIds;
 ensure(object(ids)&&Object.keys(expectedTypes).every(key=>text(ids[key]))&&new Set(Object.keys(expectedTypes).map(key=>ids[key])).size===Object.keys(expectedTypes).length,'知识产权 OKR 来源字段绑定不完整或重复');
 ensure(Array.isArray(fields),'知识产权 OKR 字段响应不完整');
 const byId=new Map();
 for(const field of fields){
  ensure(object(field)&&text(field.id)&&text(field.name)&&text(field.type),'知识产权 OKR 字段结构无效');
  ensure(!byId.has(field.id),'知识产权 OKR 字段标识重复');byId.set(field.id,field);
 }
 for(const [key,type]of Object.entries(expectedTypes))ensure(byId.get(ids[key])?.type===type,'知识产权 OKR 已绑定字段缺失或类型已变更：'+ids[key]);
 return ids;
}
function monthOf(value){
 if(typeof value!=='string')return null;
 const match=value.trim().match(/^(\d{4})(?:年(0?[1-9]|1[0-2])月|-(0[1-9]|1[0-2]))$/);
 return match?`${match[1]}-${String(Number(match[2]||match[3])).padStart(2,'0')}`:null;
}
function ownerOf(value){
 ensure(Array.isArray(value)&&value.length===1&&/^ou_[A-Za-z0-9_-]+$/.test(value[0]?.id||''),'知识产权 OKR 存在负责人为空、多选或身份标识无效的计分记录');
 return {openId:value[0].id,name:typeof value[0].name==='string'?value[0].name:''};
}
function isChild(raw){
 ensure(blank(raw.title)||typeof raw.title==='string','知识产权 OKR 任务标题格式无效，无法核对子任务');
 if(typeof raw.title==='string'&&/^[└┗]/u.test(raw.title.trim()))return true;
 if(blank(raw.parent))return false;
 ensure(Array.isArray(raw.parent)&&raw.parent.every(link=>object(link)&&/^rec[A-Za-z0-9_-]+$/.test(link.id||'')),'知识产权 OKR 父记录格式无效，无法核对子任务');
 return raw.parent.length>0;
}
function numeric(value,formula=false){
 if(blank(value))return null;
 if(typeof value==='number'&&Number.isFinite(value))return value;
 if(formula&&typeof value==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())){
  const number=Number(value.trim());if(Number.isFinite(number))return number;
 }
 throw Error('invalid number');
}

/** Parse one explicitly bound monthly table from the complete Base v3 snapshot.
 * Missing identity is source-fatal. Missing/invalid scoring data blocks only that
 * employee's configured month, so an unfinished next month cannot alter November.
 */
export function parseIpOkrTable({fields,records,binding,sourceId=IP_OKR_SOURCE_ID,fetchedAt=new Date().toISOString()}={}){
 const ids=validateFields(fields,binding);
 ensure(text(sourceId)&&Array.isArray(records),'知识产权 OKR 来源或记录响应不完整');
 ensure(typeof fetchedAt==='string'&&Number.isFinite(Date.parse(fetchedAt)),'知识产权 OKR 同步时间无效');
 const groups=new Map(),recordIds=new Set();let excludedRecordCount=0;
 for(const record of records){
  const id=record?.record_id;
  ensure(text(id)&&!recordIds.has(id),'知识产权 OKR 记录编号缺失或重复');recordIds.add(id);
  ensure(object(record.fields)&&Object.keys(expectedTypes).every(key=>Object.hasOwn(record.fields,ids[key])),'知识产权 OKR 记录字段投影不完整');
  const raw=Object.fromEntries(Object.keys(expectedTypes).map(key=>[key,record.fields[ids[key]]??null]));
  if(isChild(raw)){excludedRecordCount++;continue;}
  // Empty Base rows can carry a formula-generated zero. Never skip a task or any entered score.
  const emptyOwner=blank(raw.owner)||(Array.isArray(raw.owner)&&raw.owner.length===0);
  if(emptyOwner&&[raw.title,raw.period,raw.weight,raw.timeliness,raw.quality].every(blank)&&
     (blank(raw.score)||raw.score===0||(typeof raw.score==='string'&&/^0(?:\.0+)?$/.test(raw.score.trim())))){
   excludedRecordCount++;continue;
  }
  const owner=ownerOf(raw.owner),key=owner.openId;
  if(!groups.has(key))groups.set(key,{openId:owner.openId,names:new Set(),rows:[],problems:[],missingPeriod:0,badPeriod:0,missingWeight:0,missingRatings:0,missingScore:0});
  const group=groups.get(key);if(owner.name)group.names.add(owner.name);
  const sourceMonth=monthOf(raw.period);
  if(blank(raw.period))group.missingPeriod++;
  else if(sourceMonth!==binding.month)group.badPeriod++;
  const values={};
  for(const [field,label,max]of [['weight','权重',1],['score','百分制分数',100],['timeliness','上级评价时效分',10],['quality','上级评价质量分',10]]){
   let value=null;
   try{value=numeric(raw[field],field==='score');}catch{group.problems.push(`${id}：${label}不是有效数值`);}
   if(value!==null&&(value<0||value>max))group.problems.push(`${id}：${label}超出 0—${max} 范围`);
   values[field]=value;
  }
  const {weight,score,timeliness,quality}=values;
  if(weight===null)group.missingWeight++;
  const rated=timeliness!==null&&timeliness>=0&&timeliness<=10&&quality!==null&&quality>=0&&quality<=10;
  if(!rated)group.missingRatings++;
  if(score===null)group.missingScore++;
  if(rated&&weight!==null&&score!==null&&Math.abs(score-10*((timeliness+quality)/2)*weight)>0.000001)group.problems.push(`${id}：百分制分数与上级评分、权重不一致`);
  group.rows.push({id:binding.tableId+':'+id,...values,rated,source:raw});
 }
 const entries=[...groups.values()].map(group=>{
  const rows=group.rows.sort((a,b)=>a.id.localeCompare(b.id)),problems=[...new Set(group.problems)].sort();
  const weight=rows.reduce((total,row)=>total+(row.weight??0),0),sourceScore=rows.reduce((total,row)=>total+(row.score??0),0),ratedCount=rows.filter(row=>row.rated).length;
  if(group.missingPeriod)problems.push(`考核周期未填（${group.missingPeriod}条），本表固定考核月份为 ${binding.month}`);
  if(group.badPeriod)problems.push(`考核周期与本表固定考核月份 ${binding.month} 不匹配或格式无效（${group.badPeriod}条）`);
  if(group.missingWeight)problems.push(`计分记录缺少权重（${group.missingWeight}条）`);
  if(group.missingRatings)problems.push(`计分记录缺少有效的上级评价时效分或质量分（${group.missingRatings}条）`);
  if(group.missingScore&&ratedCount>0)problems.push(`计分记录缺少百分制分数（${group.missingScore}条）`);
  if(Math.abs(weight-1)>0.000001)problems.push(`计分记录权重合计为 ${numberText(weight*100)}%，必须为 100%${ratedCount===rows.length&&!group.missingScore?`（来源分数合计 ${numberText(sourceScore)} 分，待核对）`:''}`);
  if(sourceScore<0||sourceScore>100)problems.push('来源汇总总分超出 0—100 范围');
  const entry={openId:group.openId,name:[...group.names].sort()[0]||'',month:binding.month,score:problems.length||ratedCount!==rows.length||group.missingScore?null:rounded(sourceScore),recordIds:rows.map(row=>row.id),problems,ratedCount,recordCount:rows.length};
  return {...entry,fingerprint:digest({sourceId,tableId:binding.tableId,fieldIds:ids,month:binding.month,openId:entry.openId,score:entry.score,problems,rows})};
 }).sort((a,b)=>a.month.localeCompare(b.month)||a.openId.localeCompare(b.openId));
 return {sourceId,entries,fetchedAt:new Date(fetchedAt).toISOString(),recordCount:records.length,excludedRecordCount};
}
