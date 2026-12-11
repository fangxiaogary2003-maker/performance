import {ensure} from '../lib/errors.mjs';
import {COMPLEX_OKR_PROFILES,parseComplexOkr} from '../lib/seven-complex-okr.mjs';
import {STANDARD_OKR_PROFILES,parseStandardOkr} from '../lib/seven-standard-okr.mjs';
import {readBaseV3Snapshot} from './base-v3-reader.mjs';

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=(value,max=200)=>typeof value==='string'&&value.length>0&&value.length<=max&&value.trim()===value&&!/[\u0000-\u001f\u007f]/u.test(value);
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const invalid=message=>'部门 OKR '+message+'，本次不写入';

function profileFor(source){
 ensure(source?.family==='complex'||source?.family==='standard',invalid('来源类型未配置'),500);
 const profiles=source.family==='complex'?COMPLEX_OKR_PROFILES:STANDARD_OKR_PROFILES;
 ensure(text(source.profileKey,100)&&Object.hasOwn(profiles,source.profileKey),invalid('评分模板未配置'),500);
 const base=profiles[source.profileKey];
 ensure(text(source.tableId)&&source.tableId===base.tableId,invalid('来源表与已核实评分模板不一致'),500);
 const overrides=source.profileOverrides;
 ensure(overrides===undefined||object(overrides),invalid('评分模板补充配置无效'),500);
 ensure(!overrides||!Object.hasOwn(overrides,'tableId')&&!Object.hasOwn(overrides,'key'),invalid('补充配置不能变更评分模板或数据表'),500);
 let profile;
 try{profile={...structuredClone(base),...(overrides?structuredClone(overrides):{})};}
 catch{ensure(false,invalid('评分模板补充配置不能序列化'),500);}
 ensure(object(profile.fieldIds),invalid('字段绑定未配置'),500);
 const projection=Object.values(profile.fieldIds);
 ensure(projection.length>0&&projection.length<=100&&projection.every(id=>text(id))&&new Set(projection).size===projection.length,invalid('字段绑定缺失、重复或过多'),500);
 if(source.family==='complex')ensure(profile.verified===true,invalid('看板纳入口径尚未核实'),409);
 return {profile,projection,parse:source.family==='complex'?parseComplexOkr:parseStandardOkr};
}

/** Read one verified departmental table across every explicit work month.
 * Caller-supplied view IDs and old discovery caches never narrow or retarget it.
 * Credentials remain in the outer service's request() closure.
 */
export async function readDepartmentOkrSnapshot({source,request,renewLock=()=>{},clock=()=>new Date(),previousBindings=[]}={}){
 ensure(object(source)&&text(source.sourceId,100)&&text(source.appToken),invalid('来源标识或Base配置无效'),500);
 ensure(typeof request==='function'&&typeof renewLock==='function'&&typeof clock==='function',invalid('读取器未配置'),500);
 ensure(Array.isArray(previousBindings),invalid('来源绑定缓存格式无效'),500);
 const {profile,projection,parse}=profileFor(source);
 const binding={appToken:source.appToken,tableId:source.tableId},sourceId=source.sourceId,timezone=source.timezone||'Asia/Shanghai';
 ensure(text(timezone,100),invalid('时区配置无效'),500);
 const at=clock();ensure(at instanceof Date&&Number.isFinite(at.getTime()),invalid('同步时间无效'),500);const fetchedAt=at.toISOString();
 async function catalogue(){
  const tables=new Map();let offset=0,total=null;
  for(let page=0;page<500;page++){
   const query=new URLSearchParams({limit:'300',offset:String(offset)});
   await renewLock();const result=await request(`/base/v3/bases/${encodeURIComponent(binding.appToken)}/tables?${query}`);await renewLock();
   const data=result?.data;
   ensure(object(data)&&Array.isArray(data.tables)&&data.tables.length<=300&&integer(data.total)&&data.total<=10000,invalid('数据表目录分页响应不完整'),502);
   if(total===null)total=data.total;ensure(data.total===total,invalid('数据表目录数量在读取期间变化'),409);
   for(const table of data.tables){ensure(object(table)&&text(table.id)&&!tables.has(table.id),invalid('数据表目录标识缺失或分页重复'),502);tables.set(table.id,table);}
   ensure(tables.size<=total,invalid('数据表目录数量与分页不一致'),502);offset+=data.tables.length;
   if(tables.size===total)return tables;
   ensure(data.tables.length>0,invalid('数据表目录分页中断'),502);
  }
  ensure(false,invalid('数据表目录分页过多'),409);
 }
 function target(catalogue){
  const table=catalogue.get(binding.tableId);
  ensure(table&&text(table.name,500)&&integer(table.rev),invalid('已绑定数据表不可见或版本信息不完整'),409);
  return {id:table.id,name:table.name,rev:table.rev};
 }
 const before=target(await catalogue());
 const raw=await readBaseV3Snapshot({source:binding,request,renewLock,fieldIds:projection});
 ensure(raw.timezone===timezone,invalid('来源时区与配置不一致'),409);
 ensure(raw.rev===before.rev,invalid('数据表版本在读取开始时变化'),409);
 const parsed=parse({fields:raw.fields,records:raw.records,profile,sourceId,fetchedAt});
 ensure(parsed?.sourceId===sourceId&&Array.isArray(parsed.entries)&&parsed.fetchedAt===fetchedAt&&parsed.recordCount===raw.records.length&&integer(parsed.excludedRecordCount)&&parsed.excludedRecordCount<=parsed.recordCount,invalid('评分解析结果不完整'),500);
 const groups=new Set();
 for(const entry of parsed.entries){
  ensure(/^ou_[A-Za-z0-9_-]+$/.test(entry?.openId||'')&&/^\d{4}-(0[1-9]|1[0-2])$/.test(entry?.month||'')&&/^[a-f0-9]{64}$/.test(entry?.fingerprint||''),invalid('解析人员、月份或版本无效'),500);
  const key=entry.openId+'|'+entry.month;ensure(!groups.has(key),invalid('人员月份重复'),409);groups.add(key);
 }
 const after=target(await catalogue());
 ensure(before.id===after.id&&before.name===after.name&&before.rev===after.rev&&after.rev===raw.rev,invalid('数据表名称或版本在读取期间变化'),409);
 return {...parsed,tables:[{tableId:binding.tableId,rev:raw.rev,recordCount:parsed.recordCount,excludedRecordCount:parsed.excludedRecordCount,months:[...new Set(parsed.entries.map(entry=>entry.month))].sort()}]};
}
