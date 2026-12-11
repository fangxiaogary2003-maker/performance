import {ensure} from '../lib/errors.mjs';
import {IP_OKR_SOURCE_ID,IP_OKR_TABLE_BINDINGS,parseIpOkrTable} from '../lib/ip-okr-parser.mjs';
import {readBaseV3Snapshot} from './base-v3-reader.mjs';
import {parseIpOkrTableName,resolveIpOkrDiscoveryFields,inferIpOkrMonth} from '../lib/ip-okr-discovery.mjs';

export const IP_OKR_SOURCE=Object.freeze({
 sourceId:IP_OKR_SOURCE_ID,sourceName:'知识产权法务部 OKR 多维表格',
 appToken:'UjPIbXHd3azZq9smX2Ccdpw5nzg',
 sourceUrl:'https://zcn9e8twl6ic.feishu.cn/base/UjPIbXHd3azZq9smX2Ccdpw5nzg?table=blkIcVTo4NZWZFme',
 departmentId:'od-56b43283a9187f654682a6867004fe08',departmentPath:'职能中心 > 知识产权法务部',
 hour:9,timezone:'Asia/Shanghai',tables:IP_OKR_TABLE_BINDINGS,autoDiscover:true
});

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.trim().length>0;
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const invalid=message=>'知识产权 OKR '+message+'，本次不写入';
function projection(binding){
 const fields=Array.isArray(binding.fieldIds)?[...binding.fieldIds]:object(binding.fieldIds)?Object.values(binding.fieldIds):null;
 ensure(fields?.length&&fields.every(text)&&new Set(fields).size===fields.length,invalid('表格字段绑定无效'),500);return fields;
}

/** Read all configured months as one source snapshot; no source data is written. */
export async function readIpOkrSnapshot({source=IP_OKR_SOURCE,request,renewLock=()=>{},clock=()=>new Date(),previousBindings=[]}={}){
 ensure(source?.sourceId===IP_OKR_SOURCE_ID&&text(source.appToken),invalid('来源配置无效'),500);
 ensure(typeof request==='function'&&typeof renewLock==='function'&&typeof clock==='function',invalid('读取器未配置'),500);
 ensure(Array.isArray(source.tables)&&source.tables.length>0&&source.tables.length<=100,invalid('月份表绑定为空或过多'),500);
 ensure(Array.isArray(previousBindings)&&previousBindings.length<=100,invalid('已发现月份绑定无效'),500);
 const ids=new Set(),copyBinding=binding=>{
  ensure(object(binding)&&text(binding.tableId)&&/^\d{4}-(0[1-9]|1[0-2])$/.test(binding.month||''),invalid('必须明确绑定数据表及考核年月'),500);
  ensure(!ids.has(binding.tableId),invalid('数据表绑定重复'),500);ids.add(binding.tableId);
  const fields=projection(binding);
  return {...binding,fieldIds:object(binding.fieldIds)?{...binding.fieldIds}:[...fields],projection:fields};
 };
 const pinned=source.tables.map(copyBinding),remembered=previousBindings.map(copyBinding),bindings=[...pinned,...remembered];
 ensure(bindings.length<=100,invalid('月份表绑定过多'),500);
 const at=clock();ensure(at instanceof Date&&Number.isFinite(at.getTime()),invalid('同步时间无效'),500);const fetchedAt=at.toISOString();
 async function catalogue(){
  const listed=new Map();let offset=0,total=null;
  for(let page=0;page<500;page++){
   const query=new URLSearchParams({limit:'300',offset:String(offset)});
   await renewLock();const result=await request(`/base/v3/bases/${encodeURIComponent(source.appToken)}/tables?${query}`);await renewLock();
   const data=result?.data;
   ensure(object(data)&&Array.isArray(data.tables)&&data.tables.length<=300&&integer(data.total)&&data.total<=10000,invalid('数据表目录分页响应不完整'),502);
   if(total===null)total=data.total;ensure(data.total===total,invalid('数据表目录数量在读取期间变化'),409);
   for(const table of data.tables){ensure(object(table)&&text(table.id)&&!listed.has(table.id),invalid('数据表目录标识缺失或分页重复'),502);listed.set(table.id,table);}
   ensure(listed.size<=total,invalid('数据表目录数量与分页不一致'),502);offset+=data.tables.length;
   if(listed.size===total)return listed;
   ensure(data.tables.length>0,invalid('数据表目录分页中断'),502);
  }
  ensure(false,invalid('数据表目录分页过多'),409);
 }
 // Existing callers may opt out of discovery; their original read contract stays
 // intact. Production discovers candidates in this same, already authorized Base.
 const initial=source.autoDiscover===true?await catalogue():null;
 if(initial)for(const binding of bindings)ensure(initial.has(binding.tableId),invalid('已绑定月份表不可见或已被删除'),409);
 const candidates=initial?[...initial.values()].filter(t=>!ids.has(t.id)&&parseIpOkrTableName(t.name)):[];
 ensure(candidates.length+bindings.length<=100,invalid('候选月份表过多'),409);
 const snapshots=[],entries=[],groups=new Set(),tables=[],discoveryWarnings=[];
 const discoveredBindings=remembered.map(({projection,...binding})=>binding);
 function append(binding,raw,parsed){
  ensure(raw.timezone===source.timezone,invalid('数据表时区与配置不一致'),409);
  ensure(parsed?.sourceId===source.sourceId&&Array.isArray(parsed.entries)&&integer(parsed.recordCount)&&integer(parsed.excludedRecordCount),invalid('月份表解析结果不完整'),500);
  for(const entry of parsed.entries){
   ensure(entry?.month===binding.month&&text(entry.openId),invalid('人员或考核月份与绑定不一致'),409);
   const key=entry.openId+':'+entry.month;ensure(!groups.has(key),invalid('人员月份在多张来源表中重复'),409);groups.add(key);entries.push(entry);
  }
  snapshots.push(parsed);tables.push({tableId:binding.tableId,month:binding.month,rev:raw.rev,recordCount:parsed.recordCount,excludedRecordCount:parsed.excludedRecordCount});
 }
 for(const binding of bindings){
  // The supplied URL selects a dashboard. Each explicit month binding selects
  // its own whole table; a legacy source view must never filter these reads.
  const raw=await readBaseV3Snapshot({source:{appToken:source.appToken,tableId:binding.tableId},request,renewLock,fieldIds:binding.projection});
  const parsed=parseIpOkrTable({fields:raw.fields,records:raw.records,binding,sourceId:source.sourceId,fetchedAt});
  append(binding,raw,parsed);
 }
 const warning=(table,code,message)=>discoveryWarnings.push({tableId:table.id,tableName:table.name,code,message});
 for(const table of candidates){
  let fieldIds,raw;
  try{
   raw=await readBaseV3Snapshot({source:{appToken:source.appToken,tableId:table.id},request,renewLock,fieldIds:fields=>Object.values(fieldIds=resolveIpOkrDiscoveryFields(fields))});
  }catch(error){
   // Only a new candidate's template mismatch is deferrable. Transport, paging,
   // source revision and lock errors must abort the entire source snapshot.
   if(String(error?.code||'').startsWith('IP_OKR_DISCOVERY_')){warning(table,error.code,error.message);continue;}
   throw error;
  }
  let binding,parsed;
  try{
   const month=inferIpOkrMonth({name:table.name,records:raw.records,fieldIds});
   if(!month){warning(table,'IP_OKR_DISCOVERY_YEAR_PENDING','考核周期尚未明确年份，请填写如“2027年1月”，或将月表命名为“2027年1月OKR”');continue;}
   binding={tableId:table.id,month,fieldIds};
   parsed=parseIpOkrTable({fields:raw.fields,records:raw.records,binding,sourceId:source.sourceId,fetchedAt});
  }catch(error){
   if(String(error?.code||'').startsWith('IP_OKR_DISCOVERY_')||error?.code==='IP_OKR_SOURCE_INVALID'){warning(table,error.code,error.message);continue;}
   throw error;
  }
  if(!parsed.entries.length){warning(table,'IP_OKR_DISCOVERY_RECORDS_PENDING','月表尚无有效的顶层考核记录，填写负责人及考核周期后将自动接入');continue;}
  append(binding,raw,parsed);discoveredBindings.push(binding);
 }
 // Recheck every table revision after all record reads. A revision change in
 // an earlier month invalidates the entire source, including later months.
 const latest=await catalogue();
 for(const table of tables){const latestTable=latest.get(table.tableId);ensure(latestTable&&integer(latestTable.rev)&&latestTable.rev===table.rev,invalid('数据表不存在或版本在跨表读取期间变化'),409);}
 if(initial){
  const signature=catalogue=>JSON.stringify([...catalogue.values()].filter(t=>!ids.has(t.id)&&parseIpOkrTableName(t.name)).map(t=>({id:t.id,name:t.name,rev:t.rev})).sort((a,b)=>a.id.localeCompare(b.id)));
  ensure(signature(initial)===signature(latest),invalid('候选月份目录、名称或版本在读取期间变化'),409);
 }
 return {sourceId:source.sourceId,entries:entries.sort((a,b)=>a.month.localeCompare(b.month)||a.openId.localeCompare(b.openId)),fetchedAt,
  recordCount:snapshots.reduce((sum,s)=>sum+s.recordCount,0),excludedRecordCount:snapshots.reduce((sum,s)=>sum+s.excludedRecordCount,0),tables,discoveredBindings,discoveryWarnings};
}
