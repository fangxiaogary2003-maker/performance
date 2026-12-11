import {createHash} from 'node:crypto';
import {AppError} from './errors.mjs';

const freeze=value=>Object.freeze(Object.fromEntries(Object.entries(value).map(([key,item])=>[key,item&&typeof item==='object'?freeze(item):item])));
// Bind to the final assessment formulas, not the weekly task rows. These three
// sheets intentionally have different parent/child and period rules.
export const COMPLEX_OKR_PROFILES=freeze({
 ai:{key:'ai',tableId:'tbl9fLEzmvioTRE7',scoreMultiplier:1,periodType:'select',inclusion:'ai-final',verified:true,
  fieldIds:{owner:'fld5HkJTRQ',period:'fld8XlshHG',weight:'fldZkHUWKL',timeliness:'fldYD1ovo1',quality:'fldFt3snOw',score:'fldSPGSkia',included:'fld5Mxc8Bg',status:'fldmycfVMr',key:'fldYeVA4tR',parent:'fldEsuKJhw'},
  expectedTypes:{owner:'user',period:'select',weight:'number',timeliness:'number',quality:'number',score:'formula',included:'formula',status:'formula',key:'text',parent:'link'}},
 mo:{key:'mo',tableId:'tblegrHbA0sHjzep',scoreMultiplier:1,periodType:'select',inclusion:'mo-final',verified:true,
  fieldIds:{owner:'fldRYpO00A',period:'fldC8qBwv3',weight:'fld643NWTU',timeliness:'fld2HI6m6v',quality:'fld5vQwTz8',score:'fldxPnBbzi',included:'fldcysdPVe',key:'fldU6usgaw',parent:'fld9PezvXe'},
  expectedTypes:{owner:'user',period:'select',weight:'number',timeliness:'number',quality:'number',score:'formula',included:'formula',key:'text',parent:'link'}},
 // This table has no final inclusion formula. Its dashboard filters must be
 // checked before activation; guessed source-valid/period filters are unsafe.
 wang:{key:'wang',tableId:'tbl7htgudEE60NVX',scoreMultiplier:10,periodType:'formula',inclusion:'dashboard-pending',verified:false,
  fieldIds:{owner:'fldspi8plT',period:'fldACtUQMv',weight:'fldGRTGYlx',timeliness:'fldUKpna8y',quality:'fld5GUj0gn',score:'fldA25WMjb',sourceValid:'fldjAmY4us',flowTest:'fldde9srqL',oldExcluded:'fldwE8avQM'},
  expectedTypes:{owner:'user',period:'formula',weight:'number',timeliness:'number',quality:'number',score:'formula',sourceValid:'formula',flowTest:'formula',oldExcluded:'select'}}
});

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const hasText=value=>typeof value==='string'&&value.trim().length>0;
const blank=value=>value===undefined||value===null||(typeof value==='string'&&value.trim()==='');
const stable=value=>Array.isArray(value)?value.map(stable):object(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
const digest=value=>createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
const rounded=value=>Math.round((value+Number.EPSILON)*100)/100;
function invalid(message){const error=new AppError(message,409);error.code='COMPLEX_OKR_SOURCE_INVALID';return error;}
function ensure(condition,message){if(!condition)throw invalid(message);}
function numeric(value,formula=false){
 if(blank(value))return null;
 if(typeof value==='number'&&Number.isFinite(value))return value;
 if(formula&&typeof value==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())){
  const number=Number(value.trim());if(Number.isFinite(number))return number;
 }
 throw Error('invalid number');
}
function formulaText(value){ensure(blank(value)||typeof value==='string','OKR 纳入或结构公式未返回有效文本');return value??'';}
function monthOf(value,type){
 if(type==='select'){
  ensure(Array.isArray(value)&&value.length===1&&typeof value[0]==='string','OKR 计分记录缺少唯一的明确考核年月');value=value[0];
 }
 ensure(typeof value==='string','OKR 计分记录缺少明确考核年月');
 const match=value.trim().match(/^(\d{4})(?:年(0?[1-9]|1[0-2])月|-(0[1-9]|1[0-2]))$/);
 ensure(match,'OKR 计分记录考核年月格式无效，不能使用当前月或仅月份推断');
 return `${match[1]}-${String(Number(match[2]||match[3])).padStart(2,'0')}`;
}
function ownerOf(value){
 ensure(Array.isArray(value)&&value.length===1&&/^ou_[A-Za-z0-9_-]+$/.test(value[0]?.id||''),'OKR 存在负责人为空、多选或身份无效的计分记录');
 return {openId:value[0].id,name:typeof value[0].name==='string'?value[0].name:''};
}
function linksOf(value){
 if(blank(value))return [];
 ensure(Array.isArray(value)&&value.every(link=>object(link)&&/^rec[A-Za-z0-9_-]+$/.test(link.id||'')),'OKR 考核父记录格式无效');
 return value.map(link=>link.id);
}
function validateFields(fields,profile){
 ensure(object(profile)&&hasText(profile.tableId)&&object(profile.fieldIds)&&object(profile.expectedTypes),'OKR 来源字段绑定无效');
 ensure(profile.verified===true&&['ai-final','mo-final'].includes(profile.inclusion),'OKR 看板纳入口径尚未核对，暂不能同步');
 ensure([1,10].includes(profile.scoreMultiplier)&&['select','formula'].includes(profile.periodType),'OKR 来源计分口径无效');
 const ids=profile.fieldIds,roles=Object.keys(profile.expectedTypes);
 ensure(roles.length>0&&roles.every(role=>hasText(ids[role]))&&new Set(roles.map(role=>ids[role])).size===roles.length,'OKR 来源字段绑定缺失或重复');
 ensure(Array.isArray(fields),'OKR 字段响应不完整');const byId=new Map();
 for(const field of fields){ensure(object(field)&&hasText(field.id)&&hasText(field.name)&&hasText(field.type)&&!byId.has(field.id),'OKR 字段结构无效或标识重复');byId.set(field.id,field);}
 for(const [role,type]of Object.entries(profile.expectedTypes))ensure(byId.get(ids[role])?.type===type,'OKR 已绑定字段缺失或类型变更：'+ids[role]);
 return {ids,roles};
}

/** Complete v3 ID-keyed snapshot -> the shared external-OKR snapshot contract.
 * The source's final inclusion formula is authoritative. AI aggregate parents
 * may themselves have a category parent; MO regular rows and PRIO parents are
 * both supported. A generic "has parent => exclude" rule would be incorrect.
 */
export function parseComplexOkr({fields,records,profile,sourceId,fetchedAt=new Date().toISOString()}={}){
 const {ids,roles}=validateFields(fields,profile);
 ensure(hasText(sourceId)&&Array.isArray(records),'OKR 来源或记录响应不完整');
 ensure(typeof fetchedAt==='string'&&Number.isFinite(Date.parse(fetchedAt)),'OKR 同步时间无效');
 const byId=new Map(),rawRows=[];
 for(const record of records){
  ensure(hasText(record?.record_id)&&!byId.has(record.record_id),'OKR 记录编号缺失或重复');
  ensure(object(record.fields)&&roles.every(role=>Object.hasOwn(record.fields,ids[role])),'OKR 记录字段投影不完整');
  const raw=Object.fromEntries(roles.map(role=>[role,record.fields[ids[role]]??null]));
  const row={id:record.record_id,raw};rawRows.push(row);byId.set(row.id,row);
 }
 const groups=new Map();let excludedRecordCount=0;
 for(const {id,raw}of rawRows){
  const inclusion=formulaText(raw.included);let included;
  if(profile.inclusion==='ai-final'){
   ensure(['0','1'].includes(inclusion),'AI OKR 纳入考核公式缺失或不为 0/1');included=inclusion==='1';
   if(included)ensure(formulaText(raw.status)==='总任务可评分'&&formulaText(raw.key).startsWith('AI|'),'AI OKR 纳入公式与月度父子归集状态或总项键不一致');
  }else{
   ensure(['','纳入'].includes(inclusion),'OKR 个人月度纳入公式无效');included=inclusion==='纳入';
  }
  if(!included){excludedRecordCount++;continue;}
  const owner=ownerOf(raw.owner),month=monthOf(raw.period,profile.periodType),key=owner.openId+':'+month;
  if(!groups.has(key))groups.set(key,{...owner,month,names:new Set(),rows:[],problems:[]});
  const group=groups.get(key);if(owner.name)group.names.add(owner.name);
  const problems=[],values={};
  // Inspect a counted row's parent for contradictions, never blanket-exclude.
  const parentIds=linksOf(raw.parent);
  if(profile.inclusion==='mo-final'){
   const parent=parentIds.length?byId.get(parentIds[0]):null;
   ensure(!parentIds.length||parent,'OKR 计分记录的父项不在完整来源快照中');
   const ownKey=formulaText(raw.key),parentKey=parent?formulaText(parent.raw.key):'';
   if(parentKey.startsWith('PRIO|'))problems.push(`${id}：纳入记录仍为 PRIO 总项子任务，不能重复计分`);
   if(ownKey.startsWith('PRIO|')&&rawRows.filter(row=>row.raw.key===ownKey).length!==1)problems.push(`${id}：PRIO 月度总项键重复`);
  }else if(rawRows.filter(row=>row.raw.key===raw.key).length!==1)problems.push(`${id}：AI 月度总项键重复`);
  for(const [field,label,max]of [['weight','权重',1],['timeliness','上级时效评分',10],['quality','上级质量评分',10],['score','来源分数',100/profile.scoreMultiplier]]){
   let value=null;try{value=numeric(raw[field],field==='score');}catch{problems.push(`${id}：${label}不是有效数值`);}
   if(value!==null&&(value<0||value>max))problems.push(`${id}：${label}超出 0—${max} 范围`);
   values[field]=value;
  }
  const {weight,timeliness,quality,score}=values;
  const rated=timeliness!==null&&timeliness>=0&&timeliness<=10&&quality!==null&&quality>=0&&quality<=10;
  if(weight===null)problems.push(`${id}：计分记录缺少权重`);
  if(!rated)problems.push(`${id}：缺少有效的上级时效评分或质量评分`);
  if(score===null)problems.push(`${id}：缺少来源分数`);
  const percentage=score===null?null:score*profile.scoreMultiplier;
  if(rated&&weight!==null&&percentage!==null&&Math.abs(percentage-10*((timeliness+quality)/2)*weight)>0.000001)problems.push(`${id}：来源分数与上级两项评分、权重不一致`);
  group.problems.push(...problems);group.rows.push({id:profile.tableId+':'+id,...values,percentage,rated,source:raw});
 }
 const entries=[...groups.values()].map(group=>{
  const rows=group.rows.sort((a,b)=>a.id.localeCompare(b.id)),problems=[...new Set(group.problems)].sort();
  const weight=rows.reduce((sum,row)=>sum+(row.weight??0),0),sourceScore=rows.reduce((sum,row)=>sum+(row.percentage??0),0),ratedCount=rows.filter(row=>row.rated).length;
  if(Math.abs(weight-1)>0.000001)problems.push(`计分记录权重合计为 ${rounded(weight*100)}%，必须为 100%`);
  if(sourceScore<0||sourceScore>100.000001)problems.push('来源汇总总分超出 0—100 范围');
  const entry={openId:group.openId,name:[...group.names].sort()[0]||'',month:group.month,score:problems.length?null:rounded(sourceScore),recordIds:rows.map(row=>row.id),problems,ratedCount,recordCount:rows.length};
  return {...entry,fingerprint:digest({sourceId,profile,openId:entry.openId,month:entry.month,score:entry.score,problems,rows})};
 }).sort((a,b)=>a.month.localeCompare(b.month)||a.openId.localeCompare(b.openId));
 return {sourceId,entries,fetchedAt:new Date(fetchedAt).toISOString(),recordCount:records.length,excludedRecordCount};
}
