import {createHash} from 'node:crypto';
import {AppError} from './errors.mjs';

const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
// Bindings follow the source columns and formulas. In particular, none of these
// sources uses the intellectual-property table's parent/child exclusion rule.
// A select containing a person's name is not a Feishu user identity. Its mapping
// must be supplied explicitly after an administrator has verified the account.
export const STANDARD_OKR_PROFILES=freeze({
 product:{key:'product',tableId:'tblI8w2ade3K7pwL',fieldIds:{owner:'fldzlnetx0',period:'fldtCHkp1Q',weight:'fldRpKTlXf',timeliness:'fldoL1prmH',quality:'fld3fFymfo',score:'fldKz4nvfE',excluded:'fld72Dqn3R',completion:'fldjhGaC3i'},types:{owner:'user',period:'formula',weight:'number',timeliness:'number',quality:'number',score:'formula',excluded:'checkbox',completion:'formula'},ownerKind:'user',weightDivisor:1,scoreMultiplier:10,filters:[{field:'excluded',op:'checkboxFalse'},{field:'period',op:'nonBlank'}],completionGate:{field:'completion',value:'评分完成'}},
 website:{key:'website',tableId:'tblRWeUwKFqfp6BC',fieldIds:{owner:'fldZYw6KHN',period:'fldlmge5IJ',weight:'fldx2me0Lh',timeliness:'fldcQZYOqj',quality:'fldMiTzsUA',score:'fldba8yNHL',excluded:'fldKvXs1UB'},types:{owner:'user',period:'formula',weight:'number',timeliness:'number',quality:'number',score:'formula',excluded:'checkbox'},ownerKind:'user',weightDivisor:1,scoreMultiplier:10,filters:[{field:'excluded',op:'checkboxFalse'}]},
 warehouse:{key:'warehouse',tableId:'tblNDEBvD0XiAAcD',fieldIds:{owner:'fld4camXAA',period:'fldepr8xQr',weight:'fldiigsMjr',timeliness:'fldWioI1cl',quality:'fldcQcYRy5',singleScore:'fld1X1715I',score:'fldPifsj5r'},types:{owner:'select',period:'select',weight:'number',timeliness:'text',quality:'text',singleScore:'number',score:'number'},ownerKind:'mappedSelect',ownerMap:{},weightDivisor:100,scoreMultiplier:null,filters:[],blockedReason:'海外仓加权得分的单位及看板汇总规则尚未核对'},
 planning:{key:'planning',tableId:'tbl484DQXpHgpCNd',fieldIds:{owner:'fldZPUfBK6',period:'fld46gvP8U',weight:'fldezd1ase',timeliness:'fldBMk5GTR',quality:'fldfhNrbVX',score:'fldhgtjjU3',included:'fldMJSGCW3'},types:{owner:'user',period:'select',weight:'number',timeliness:'number',quality:'number',score:'formula',included:'formula'},ownerKind:'user',weightDivisor:1,scoreMultiplier:1,filters:[{field:'included',op:'binaryOne'}]}
});
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.trim().length>0;
const blank=value=>value===undefined||value===null||(typeof value==='string'&&value.trim()==='')||(Array.isArray(value)&&value.length===0);
const stable=value=>Array.isArray(value)?value.map(stable):object(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
const digest=value=>createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
const rounded=value=>Math.round((value+Number.EPSILON)*100)/100;
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
function invalid(message){const error=new AppError(message,409);error.code='STANDARD_OKR_SOURCE_INVALID';return error;}
function ensure(condition,message){if(!condition)throw invalid(message);}
function numeric(value,type){
 if(blank(value))return null;
 if(typeof value==='number'&&Number.isFinite(value))return value;
 if((type==='formula'||type==='text')&&typeof value==='string'&&decimal.test(value.trim())){const number=Number(value.trim());if(Number.isFinite(number))return number;}
 throw Error('invalid number');
}
function scalarText(value,type){
 if(blank(value))return '';
 if(type==='select'){ensure(Array.isArray(value)&&value.length===1&&text(value[0]),'OKR 单选字段不是单一有效选项');return value[0].trim();}
 ensure(typeof value==='string','OKR 文本或公式字段格式无效');return value.trim();
}
function monthOf(value,type){
 const valueText=scalarText(value,type),match=valueText.match(/^(\d{4})(?:年(0?[1-9]|1[0-2])月|-(0[1-9]|1[0-2]))$/);
 return match?`${match[1]}-${String(Number(match[2]||match[3])).padStart(2,'0')}`:null;
}
function validate(fields,profile){
 ensure(object(profile)&&text(profile.key)&&text(profile.tableId)&&object(profile.fieldIds)&&object(profile.types),'OKR 来源字段配置不完整');
 ensure([1,100].includes(profile.weightDivisor)&&([1,10].includes(profile.scoreMultiplier)||profile.scoreMultiplier===null),'OKR 来源分数或权重单位未配置');
 const roles=Object.keys(profile.fieldIds),required=['owner','period','weight','timeliness','quality','score'];
 ensure(required.every(role=>roles.includes(role))&&roles.every(role=>text(profile.fieldIds[role])&&text(profile.types[role]))&&new Set(Object.values(profile.fieldIds)).size===roles.length,'OKR 来源字段绑定缺失或重复');
 ensure(Array.isArray(fields)&&Array.isArray(profile.filters),'OKR 来源字段响应或筛选配置不完整');
 const byId=new Map();for(const field of fields){ensure(object(field)&&text(field.id)&&text(field.type)&&!byId.has(field.id),'OKR 来源字段标识缺失或重复');byId.set(field.id,field);}
 for(const role of roles)ensure(byId.get(profile.fieldIds[role])?.type===profile.types[role],'OKR 已绑定字段缺失或类型已变更：'+profile.fieldIds[role]);
 if(profile.ownerKind==='mappedSelect')ensure(object(profile.ownerMap)&&Object.keys(profile.ownerMap).length>0,'OKR 姓名单选负责人尚未配置经核实的飞书身份映射');
 else ensure(profile.ownerKind==='user','OKR 负责人身份类型未配置');
 for(const filter of profile.filters)ensure(roles.includes(filter.field)&&['checkboxFalse','nonBlank','binaryOne','equals'].includes(filter.op),'OKR 来源筛选配置无效');
 if(profile.completionGate)ensure(roles.includes(profile.completionGate.field)&&text(profile.completionGate.value),'OKR 来源完成条件无效');
 return roles;
}
function included(raw,profile){
 for(const filter of profile.filters){
  const value=raw[filter.field];
  if(filter.op==='checkboxFalse'){
   ensure(blank(value)||typeof value==='boolean','OKR 历史排除或退出考核字段不是有效勾选值');if(value===true)return false;
  }else if(filter.op==='nonBlank'){if(blank(value))return false;scalarText(value,profile.types[filter.field]);}
  else if(filter.op==='binaryOne'){let number;try{number=numeric(value,profile.types[filter.field]);}catch{throw invalid('OKR 纳入考核公式无效');}ensure(number===0||number===1,'OKR 纳入考核公式缺失或不为 0/1');if(number===0)return false;}
  else if(scalarText(value,profile.types[filter.field])!==filter.value)return false;
 }
 return true;
}
function ownerOf(value,profile){
 if(profile.ownerKind==='mappedSelect'){
  const label=scalarText(value,'select'),owner=profile.ownerMap[label];
  ensure(text(label)&&object(owner)&&/^ou_[A-Za-z0-9_-]+$/.test(owner.openId||''),'OKR 姓名单选负责人缺少经核实的飞书身份映射');
  return {openId:owner.openId,name:typeof owner.name==='string'?owner.name:label};
 }
 ensure(Array.isArray(value)&&value.length===1&&/^ou_[A-Za-z0-9_-]+$/.test(value[0]?.id||''),'OKR 计分记录负责人为空、多选或飞书身份无效');
 return {openId:value[0].id,name:typeof value[0].name==='string'?value[0].name:''};
}

/** Complete Base v3 snapshot, keyed by field ID. Missing identity or an
 * unbound month fails the source closed; incomplete ratings block only the
 * explicitly identified employee/month. Formula-default zero is never a rating.
 */
export function parseStandardOkr({fields,records,profile,sourceId,fetchedAt=new Date().toISOString()}={}){
 const roles=validate(fields,profile);
 ensure(text(sourceId)&&Array.isArray(records),'OKR 来源标识或记录响应不完整');
 ensure(typeof fetchedAt==='string'&&Number.isFinite(Date.parse(fetchedAt)),'OKR 同步时间无效');
 const groups=new Map(),recordIds=new Set();let excludedRecordCount=0;
 for(const record of records){
  const id=record?.record_id;ensure(text(id)&&!recordIds.has(id),'OKR 来源记录编号缺失或重复');recordIds.add(id);
  ensure(object(record.fields)&&roles.every(role=>Object.hasOwn(record.fields,profile.fieldIds[role])),'OKR 记录字段投影不完整');
  const raw=Object.fromEntries(roles.map(role=>[role,record.fields[profile.fieldIds[role]]??null]));
  if(!included(raw,profile)){excludedRecordCount++;continue;}
  const owner=ownerOf(raw.owner,profile),month=monthOf(raw.period,profile.types.period);
  ensure(month,'OKR 计分记录缺少明确年份的考核月份，不能根据当前日期推断');
  const key=owner.openId+'|'+month;if(!groups.has(key))groups.set(key,{...owner,month,names:new Set(),rows:[],problems:[]});
  const group=groups.get(key);if(owner.name)group.names.add(owner.name);const values={};
  for(const [role,label,max]of [['weight','权重',profile.weightDivisor],['timeliness','上级时效评分',10],['quality','上级质量评分',10],['score','来源加权分',profile.scoreMultiplier===null?null:100/profile.scoreMultiplier],...(profile.fieldIds.singleScore?[['singleScore','来源单项得分',10]]:[])]){
   let value=null;try{value=numeric(raw[role],profile.types[role]);}catch{group.problems.push(`${id}：${label}不是有效数值`);}
   if(value!==null&&(value<0||(max!==null&&value>max)))group.problems.push(`${id}：${label}超出有效范围`);values[role]=value;
  }
  const weight=values.weight===null?null:values.weight/profile.weightDivisor;
  const rated=values.timeliness!==null&&values.timeliness>=0&&values.timeliness<=10&&values.quality!==null&&values.quality>=0&&values.quality<=10;
  const completed=!profile.completionGate||scalarText(raw[profile.completionGate.field],profile.types[profile.completionGate.field])===profile.completionGate.value;
  if(weight===null)group.problems.push(`${id}：缺少权重`);
  if(!rated)group.problems.push(`${id}：缺少有效的上级时效或质量评分`);
  if(!completed)group.problems.push(`${id}：来源流程尚未达到${profile.completionGate.value}`);
  const contribution=values.score===null||profile.scoreMultiplier===null?null:values.score*profile.scoreMultiplier;
  if(rated&&values.score===null)group.problems.push(`${id}：缺少来源加权分`);
  if(rated&&weight!==null&&contribution!==null&&Math.abs(contribution-10*(values.timeliness+values.quality)/2*weight)>0.000001)group.problems.push(`${id}：来源加权分与上级评分、权重不一致`);
  if(rated&&profile.fieldIds.singleScore&&(values.singleScore===null||Math.abs(values.singleScore-(values.timeliness+values.quality)/2)>0.000001))group.problems.push(`${id}：来源单项得分与上级两项评分不一致`);
  group.rows.push({id:profile.tableId+':'+id,weight,...values,normalizedWeight:weight,contribution,rated,completed,source:stable(raw)});
 }
 const entries=[...groups.values()].map(group=>{
  const rows=group.rows.sort((a,b)=>a.id.localeCompare(b.id)),problems=[...new Set(group.problems)].sort(),weight=rows.reduce((sum,row)=>sum+(row.normalizedWeight??0),0),ratedCount=rows.filter(row=>row.rated).length;
  if(Math.abs(weight-1)>0.000001)problems.push(`计分记录权重合计为 ${rounded(weight*100)}%，必须为 100%`);
  if(profile.blockedReason)problems.push(profile.blockedReason);
  const total=rows.reduce((sum,row)=>sum+(row.contribution??0),0);if(total<0||total>100.000001)problems.push('来源汇总总分超出 0—100 范围');
  const score=problems.length||ratedCount!==rows.length||rows.some(row=>row.contribution===null||!row.completed)?null:rounded(total);
  const entry={openId:group.openId,name:[...group.names].sort()[0]||'',month:group.month,score,recordIds:rows.map(row=>row.id),problems,ratedCount,recordCount:rows.length};
  return {...entry,fingerprint:digest({sourceId,profile:{...profile,ownerMap:profile.ownerKind==='mappedSelect'?profile.ownerMap:undefined},openId:entry.openId,month:entry.month,score,problems,rows})};
 }).sort((a,b)=>a.month.localeCompare(b.month)||a.openId.localeCompare(b.openId));
 return {sourceId,entries,fetchedAt:new Date(fetchedAt).toISOString(),recordCount:records.length,excludedRecordCount};
}
