import {createHash} from 'node:crypto';
import {round2} from '../lib/rounding.mjs';
import {ensure} from '../lib/errors.mjs';
import {readBaseV3Snapshot} from './base-v3-reader.mjs';

// Only the columns needed to verify the chart total, never task descriptions or comments.
const definitions={
 'design-lead-okr':['负责人','OKR周期（自动）','百分制绩效分','权重','上级时效评分','上级质量评分','个人绩效纳入'],
 'sales-lead-okr':['负责人','OKR周期1','百分制分数','权重','上级时效评分','上级质量评分'],
 'amazon-first-team-okr':['负责人','OKR周期','百分制分数','权重','上级时效评分','上级质量评分','评分参与状态','流程测试','早于10月OKR']
};
const label=v=>Array.isArray(v)?v.length===1?label(v[0]):'':String(v??'').trim();
const number=v=>typeof v==='number'?v:typeof v==='string'&&v.trim()?Number(v):NaN;
const score=v=>Number.isFinite(v)&&v>=0&&v<=10;
const hash=values=>createHash('sha256').update(JSON.stringify(values)).digest('hex');
export function periodKey(value){
 const m=/^(\d{4})(?:年(0?[1-9]|1[0-2])月|-(0[1-9]|1[0-2]))$/.exec(label(value));
 return m?m[1]+'-'+(m[2]||m[3]).padStart(2,'0'):'';
}
function included(id,fields){
 if(id==='design-lead-okr')return label(fields[6])==='纳入';
 if(id==='amazon-first-team-okr')return label(fields[6])==='参与评分'&&label(fields[7])==='0'&&
  (!Array.isArray(fields[8])?!label(fields[8]):fields[8].length===0);
 return id==='sales-lead-okr';
}

// Score only the people in the private registry. Keep month slices independent of a saved dashboard slicer.
export function monthlyTotals(sourceId,members,rows){
 const allowed=new Set(members.map(l=>l.openId)),groups=new Map();
 for(const fields of rows){
  const [people,period,rawScore,rawWeight,time,quality]=fields,month=periodKey(period);
  if(!month||!included(sourceId,fields)||!Array.isArray(people))continue;
  const ids=people.map(p=>p?.id).filter(id=>allowed.has(id));
  for(const openId of ids){
   const key=openId+'|'+month;
   if(!groups.has(key))groups.set(key,{openId,month,total:0,weight:0,count:0,rated:0,bad:false});
   const g=groups.get(key),value=number(rawScore),weight=number(rawWeight);
   if((rawWeight==null||weight===0)&&time==null&&quality==null&&(rawScore==null||value===0||rawScore===''))continue;
   g.count++;
   if(people.length!==1||!Number.isFinite(weight)||weight<0||weight>1){g.bad=true;continue;}
   g.weight+=weight;
   if(!score(time)||!score(quality))continue;
   if(!Number.isFinite(value)||Math.abs(value-(time+quality)*weight*5)>1e-6){g.bad=true;continue;}
   g.rated++;g.total+=value;
  }
 }
 return Array.from(groups.values(),g=>{
  const {openId,month,weight,count,rated,total,bad}=g;
  const ready=!bad&&rated>0&&rated===count&&Math.abs(weight-1)<=1e-6&&total>=0&&round2(total)<=100;
  const score=ready?round2(total):null;
  return {openId,month,score,problems:ready?[]:['等待本月看板评分完整'],recordCount:count,ratedCount:rated,
   fingerprint:hash([sourceId,openId,month,count,rated,round2(weight*100),score,bad]),monthlyBoard:true};
 });
}
export async function readMemberTotals(source,members,request,renewLock){
 const names=definitions[source.sourceId];
 ensure(names,'尚未核实该看板的个人取分口径',409);
 let ids;
 const snap=await readBaseV3Snapshot({source,request,renewLock,fieldIds(fields){
  ids=names.map((name,i)=>{
   const matches=fields.filter(f=>f.name===name);
   ensure(matches.length===1&&(i!==0||matches[0].type==='user'),'看板核对字段已变化，请核对后重试',409);
   return matches[0].id;
  });
  return ids;
 }});
 const rows=snap.records.map(r=>ids.map(id=>r.fields[id]));
 return monthlyTotals(source.sourceId,members,rows);
}

// Product dashboards sometimes expose the month only through a slicer. A currently
// selected slicer is not evidence for the month of a score. Use the exact chart
// table, or the chart's explicit month dimension. Never substitute 产品周报.
export async function productTotals(source,members,state,chart,request,renewLock){
 const p='/base/v3/bases/'+encodeURIComponent(source.appToken);
 renewLock();
 const {data}=await request(p+'/tables?limit=300&offset=0');
 ensure(Array.isArray(data?.tables)&&data.total===data.tables.length,'产品看板数据表目录不完整',409);
 const all=data.tables.filter(t=>t.name==='产品OKR');
 ensure(all.length<=1,'产品OKR数据表重复，无法判断取分来源',409);
 const entries=[];
 if(all.length&&!chart.period){
  const names=['被考核人','OKR周期','百分制'];let columns,who;
  const snap=await readBaseV3Snapshot({source:{...source,tableId:all[0].id},request,renewLock,fieldIds(fields){
   columns=names.map(k=>{
    const matches=fields.filter(f=>f.name===k);
    ensure(matches.length===1,'产品看板计分列已变化，请核对',409);
    return matches[0].id;
   });
   who=fields.find(f=>f.id===columns[0]);
   return columns;
  }});
  for(const pin of members){
   const name=state.people.find(p=>p.id===pin.employeeId)?.name?.trim(),sums=new Map();
   for(const r of snap.records){
    const [owner,date,v]=columns.map(k=>r.fields[k]),month=periodKey(date);
    if(!name||!month)continue;
    if(who.type==='user'?!(owner?.length===1&&owner[0].id===pin.openId):label(owner)!==name)continue;
    const x=sums.get(month)||{score:0,empty:false};
    if(!Number.isFinite(number(v))||number(v)<0)x.empty=true;else x.score+=number(v);
    sums.set(month,x);
   }
   for(const [month,x] of sums){
    const score=round2(x.score);
    entries.push(productEntry(pin.openId,month,!x.empty&&score>0&&score<=100?score:null));
   }
  }
 }else if(chart.period){
  for(const [key,value] of chart.rows){
   const [name,month]=JSON.parse(key);
   for(const pin of members){
    if(!month||state.people.find(p=>p.id===pin.employeeId)?.name?.trim()!==name)continue;
    entries.push(productEntry(pin.openId,month,value>0&&value<=100?value:null));
   }
  }
 }
 return entries;
}
function productEntry(openId,month,score){
 return {openId,month,score,problems:score==null?['等待产品看板明确本月总分']:[],
  fingerprint:hash(['product',openId,month,score]),monthlyBoard:true};
}
