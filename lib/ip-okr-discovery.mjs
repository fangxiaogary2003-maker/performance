import {AppError} from './errors.mjs';
import {IP_OKR_TABLE_BINDINGS} from './ip-okr-parser.mjs';

const roles=Object.freeze({
 owner:{name:'负责人',type:'user'},period:{name:'考核周期',type:'text'},
 weight:{name:'权重',type:'number'},score:{name:'百分制分数',type:'formula'},
 timeliness:{name:'上级评价时效分',type:'number'},quality:{name:'上级评价质量分',type:'number'},
 parent:{name:'父记录',type:'link'},title:{name:'KR（关键结果）',type:'text'}
});
const aliases=new Map(Object.keys(roles).map(role=>[role,new Set(IP_OKR_TABLE_BINDINGS.map(binding=>binding.fieldIds[role]))]));
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.trim().length>0;
const blank=value=>value===undefined||value===null||(typeof value==='string'&&value.trim()==='');
function invalid(code,message){const error=new AppError('知识产权 OKR '+message,409);error.code='IP_OKR_DISCOVERY_'+code;return error;}
function ensure(value,code,message){if(!value)throw invalid(code,message);}
const yearOf=value=>/^\d{4}$/.test(value)&&Number(value)>0?Number(value):null;
const monthKey=(year,month)=>String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0');

/** Only exact monthly OKR titles are candidates; unrelated tables and copies are not. */
export function parseIpOkrTableName(name){
 if(typeof name!=='string'||/[\r\n]/u.test(name))return null;
 const value=name.trim();
 const chinese=value.match(/^(?:(\d{4})年[ \t]*)?(0?[1-9]|1[0-2])月[ \t]*OKR$/iu);
 if(chinese){const year=chinese[1]?yearOf(chinese[1]):null;return chinese[1]&&!year?null:{monthNumber:Number(chinese[2]),year};}
 const numeric=value.match(/^(\d{4})-(0[1-9]|1[0-2])[ \t]*OKR$/iu);
 if(numeric){const year=yearOf(numeric[1]);return year?{monthNumber:Number(numeric[2]),year}:null;}
 return null;
}

/** Resolve a new table once; persisted bindings can subsequently keep these stable IDs. */
export function resolveIpOkrDiscoveryFields(fields){
 ensure(Array.isArray(fields),'FIELD_SCHEMA','新月份表的字段响应不完整');
 const byId=new Map(),byName=new Map();
 for(const field of fields){
  ensure(object(field)&&text(field.id)&&text(field.name)&&text(field.type),'FIELD_SCHEMA','新月份表的字段结构无效');
  ensure(!byId.has(field.id),'FIELD_AMBIGUOUS','新月份表的字段标识重复');byId.set(field.id,field);
  if(!byName.has(field.name))byName.set(field.name,[]);byName.get(field.name).push(field);
 }
 const resolved={};
 for(const [role,expected]of Object.entries(roles)){
  const known=[...aliases.get(role)].filter(id=>byId.has(id)).map(id=>byId.get(id));
  const named=byName.get(expected.name)||[];
  ensure(known.length<=1&&named.length<=1,'FIELD_AMBIGUOUS','新月份表的“'+expected.name+'”字段存在多个候选');
  ensure(!known.length||!named.length||known[0].id===named[0].id,'FIELD_AMBIGUOUS','新月份表的“'+expected.name+'”字段标识与名称指向不同字段');
  const selected=known[0]||named[0];
  ensure(selected,'FIELD_MISSING','新月份表缺少“'+expected.name+'”字段，请保留原评分模板');
  ensure(selected.type===expected.type,'FIELD_TYPE','新月份表的“'+expected.name+'”字段类型与原模板不一致');
  resolved[role]=selected.id;
 }
 ensure(new Set(Object.values(resolved)).size===Object.keys(roles).length,'FIELD_AMBIGUOUS','新月份表的评分字段绑定重复');
 return resolved;
}

function recordIsChild(raw){
 ensure(blank(raw.title)||typeof raw.title==='string','RECORD_INVALID','新月份表的任务标题格式无效');
 if(typeof raw.title==='string'&&/^[└┗]/u.test(raw.title.trim()))return true;
 if(blank(raw.parent))return false;
 ensure(Array.isArray(raw.parent)&&raw.parent.every(link=>object(link)&&/^rec[A-Za-z0-9_-]+$/.test(link.id||'')),'RECORD_INVALID','新月份表的父记录格式无效');
 return raw.parent.length>0;
}
function parsePeriod(value){
 ensure(typeof value==='string','PERIOD_INVALID','新月份表的非空考核周期须填写明确年月');
 const match=value.trim().match(/^(\d{4})(?:年(0?[1-9]|1[0-2])月|-(0[1-9]|1[0-2]))$/u);
 ensure(match&&yearOf(match[1]),'PERIOD_INVALID','新月份表的考核周期格式无效，请填写如“2027年1月”或“2027-01”');
 return {year:Number(match[1]),monthNumber:Number(match[2]||match[3])};
}

/** Infer only from explicit source years. A bare month title never supplies a year. */
export function inferIpOkrMonth({name,records,fieldIds}={}){
 const title=parseIpOkrTableName(name);
 ensure(title,'TABLE_NAME','新月份表名称不符合月度 OKR 命名规则');
 ensure(object(fieldIds)&&Object.keys(roles).every(role=>text(fieldIds[role]))&&new Set(Object.keys(roles).map(role=>fieldIds[role])).size===Object.keys(roles).length,'FIELD_SCHEMA','新月份表的字段绑定不完整或重复');
 ensure(Array.isArray(records),'RECORD_INVALID','新月份表的记录响应不完整');
 let inferred=title.year?monthKey(title.year,title.monthNumber):null;
 const seen=new Set();
 for(const record of records){
  ensure(object(record)&&text(record.record_id)&&!seen.has(record.record_id),'RECORD_INVALID','新月份表的记录编号缺失或重复');seen.add(record.record_id);
  ensure(object(record.fields)&&['period','parent','title'].every(role=>Object.hasOwn(record.fields,fieldIds[role])),'RECORD_INVALID','新月份表的月份及层级字段投影不完整');
  const raw=Object.fromEntries(['period','parent','title'].map(role=>[role,record.fields[fieldIds[role]]]));
  if(recordIsChild(raw)||blank(raw.period))continue;
  const period=parsePeriod(raw.period),month=monthKey(period.year,period.monthNumber);
  ensure(period.monthNumber===title.monthNumber&&(!title.year||period.year===title.year),'PERIOD_CONFLICT','新月份表名称与考核周期的年月不一致');
  ensure(!inferred||month===inferred,'PERIOD_CONFLICT','同一新月份表存在多个考核年月，请核对年份和月份');
  inferred=month;
 }
 return inferred;
}
