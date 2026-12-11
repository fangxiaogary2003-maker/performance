import {ensure} from '../lib/errors.mjs';

const FIELD_LIMIT=300,RECORD_LIMIT=2000,MAX_FIELDS=10000,MAX_RECORDS=100000;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.trim().length>0;
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const canonical=value=>JSON.stringify(value,(_,v)=>object(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const schemaKey=fields=>canonical([...fields].sort((a,b)=>a.id.localeCompare(b.id)));
const invalid=message=>'飞书新版 OKR '+message+'，本次不写入';

/**
 * Read only the explicitly configured Base v3 columns, preserving their native cells.
 * The wire contract is a matrix, unlike bitable/v1 row objects. Queries remain fixed
 * across pages; query_context describes that query and is not a request cursor.
 */
export async function readBaseV3Snapshot({source,request,renewLock=()=>{},fieldIds}={}){
 ensure(text(source?.appToken)&&text(source?.tableId),'新版 OKR 来源配置不完整',500);
 ensure(source.viewId===undefined||source.viewId===null||typeof source.viewId==='string','新版 OKR 视图配置无效',500);
 ensure(typeof request==='function'&&typeof renewLock==='function','新版 OKR 读取器未配置',500);
 const resolver=typeof fieldIds==='function'?fieldIds:null;
 const validProjection=ids=>Array.isArray(ids)&&ids.length>0&&ids.every(text)&&new Set(ids).size===ids.length;
 ensure(resolver||validProjection(fieldIds),'新版 OKR 必须明确配置不重复的读取字段',500);
 const requested=resolver?null:[...fieldIds],viewId=source.viewId,base=`/base/v3/bases/${encodeURIComponent(source.appToken)}/tables/${encodeURIComponent(source.tableId)}`;
 async function read(path){
  await renewLock();const result=await request(path);await renewLock();
  ensure(object(result?.data),invalid('响应不完整'),502);return result.data;
 }
 async function readFields(){
  const fields=[],seen=new Set();let offset=0,total=null;
  for(let page=0;page<500;page++){
   const data=await read(base+'/fields?'+new URLSearchParams({limit:String(FIELD_LIMIT),offset:String(offset)}));
   ensure(Array.isArray(data.fields)&&data.fields.length<=FIELD_LIMIT&&integer(data.total)&&data.total<=MAX_FIELDS,invalid('字段分页响应不完整'),502);
   if(total===null)total=data.total;
   ensure(data.total===total,invalid('字段数量在读取期间变化'),409);
   for(const field of data.fields){
    ensure(object(field)&&text(field.id)&&text(field.name)&&text(field.type),invalid('字段结构无效'),502);
    ensure(!seen.has(field.id),invalid('字段分页重复'),502);seen.add(field.id);fields.push(field);
   }
   ensure(fields.length<=total,invalid('字段数量与分页不一致'),502);
   offset+=data.fields.length;
   if(fields.length===total)return fields;
   ensure(data.fields.length>0,invalid('字段分页中断'),502);
  }
  ensure(false,invalid('字段分页过多'),409);
 }
 const fields=await readFields(),byId=new Map(fields.map(f=>[f.id,f])),resolved=resolver?resolver(fields):requested;
 ensure(validProjection(resolved),'新版 OKR 必须明确配置不重复的读取字段',500);
 const projection=[...resolved],selected=new Set(projection);
 ensure(projection.every(id=>byId.has(id)),invalid('所需字段不存在或不可读'),409);
 const records=[],seen=new Set();let offset=0,signature=null,rev,timezone,queryContext;
 for(let page=0;page<500;page++){
  const query=new URLSearchParams({limit:String(RECORD_LIMIT),offset:String(offset)});
  for(const id of projection)query.append('field_id',id);
  if(viewId)query.set('view_id',viewId);
  const data=await read(base+'/records?'+query);
  ensure(Array.isArray(data.fields)&&Array.isArray(data.field_id_list)&&Array.isArray(data.field_type_list)&&Array.isArray(data.record_id_list)&&Array.isArray(data.data),invalid('记录矩阵不完整'),502);
  const ids=data.field_id_list,names=data.fields,types=data.field_type_list;
  ensure(ids.length===projection.length&&new Set(ids).size===ids.length&&ids.every(id=>selected.has(id))&&names.length===ids.length&&types.length===ids.length,invalid('投影字段不一致'),502);
  ensure(ids.every((id,i)=>names[i]===byId.get(id).name&&types[i]===byId.get(id).type),invalid('记录字段与来源结构不一致'),409);
  ensure(integer(data.rev)&&text(data.timezone)&&typeof data.has_more==='boolean',invalid('记录版本或分页信息不完整'),502);
  ensure(data.query_context===undefined||data.query_context===null||object(data.query_context),invalid('查询范围无效'),502);
  ensure(data.ignored_fields===undefined||(Array.isArray(data.ignored_fields)&&data.ignored_fields.length===0),invalid('部分字段未能读取'),409);
  ensure(data.record_not_found===undefined||(Array.isArray(data.record_not_found)&&data.record_not_found.length===0),invalid('部分记录未能读取'),409);
  const current=canonical({ids,names,types,rev:data.rev,timezone:data.timezone,context:data.query_context??null});
  if(signature===null){signature=current;rev=data.rev;timezone=data.timezone;queryContext=data.query_context??null;}
  ensure(current===signature,invalid('来源版本、结构或查询范围在分页期间变化'),409);
  ensure(data.record_id_list.length===data.data.length&&data.data.length<=RECORD_LIMIT,invalid('记录数量与矩阵不一致'),502);
  for(let i=0;i<data.data.length;i++){
   const id=data.record_id_list[i],cells=data.data[i];
   ensure(text(id)&&!seen.has(id),invalid('记录标识缺失或分页重复'),502);
   ensure(Array.isArray(cells)&&cells.length===ids.length,invalid('记录单元格数量不一致'),502);
   seen.add(id);records.push({record_id:id,fields:Object.fromEntries(ids.map((id,index)=>[id,cells[index]]))});
  }
  ensure(records.length<=MAX_RECORDS,invalid('记录过多，请缩小来源范围'),409);
  offset+=data.data.length;
  // Native v3 has an integer offset, not the v1 page_token. The official CLI's
  // manifest next_offset is this same offset plus the number of rows received.
  if(!data.has_more){
   ensure(schemaKey(await readFields())===schemaKey(fields),invalid('字段结构在读取期间变化'),409);
   return {fields,records,rev,timezone,queryContext};
  }
  ensure(data.data.length>0,invalid('记录分页未前进'),502);
 }
 ensure(false,invalid('记录分页过多'),409);
}
