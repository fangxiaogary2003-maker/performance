import {createHash} from 'node:crypto';
import {ensure} from '../lib/errors.mjs';
import {readBaseV3Snapshot} from './base-v3-reader.mjs';
import {createDepartmentOkrSources} from './department-okr-sources.mjs';
import {EXTERNAL_OKR_SOURCE} from './external-okr-service.mjs';

export const firstReviewMonth='2026-11';
const columns={
  sales:{"owner":"fldiwSh5tP","period":"fldtjR9nqc","weight":"fldAf7Tu8e","time":"fldxIeD2yx","quality":"fldNxG1pzp","note":"fldHW4vsHb","title":"fldX5kUhyb","other":"fld2wkjiwb","progress":"fldFFgkZQj","evidence":"fldCpETNO6","standard":"fldRPAVu2n","parent":"fldkgc9MBR","included":"fldFf10UCV","status":"fldU3OrhBt","child":"fldYxcyXKB","test":"flduG3Olwf","level":"fldGjQsaYV","managerTime":"fldLYpME9Z","managerQuality":"fld1otR1F7","score":"fldHvnmgdW"},
  ai:{"owner":"fld5HkJTRQ","period":"fld8XlshHG","weight":"fldZkHUWKL","time":"fldaBr9U51","quality":"fldUJLKA8T","note":"fldaiV628m","title":"fldHWhn39l","other":"fldpCwUGlA","progress":"fldA7ZRAfo","evidence":"fldKIJjNwj","standard":"fldy2GqKOI","parent":"fldEsuKJhw","included":"fld5Mxc8Bg","status":"fldmycfVMr","child":"fldABj8ATz","key":"fldYeVA4tR","managerTime":"fldYD1ovo1","managerQuality":"fldFt3snOw","score":"fldSPGSkia"},
  planning:{"owner":"fldZPUfBK6","period":"fld46gvP8U","weight":"fldezd1ase","time":"fldrQn9hWv","quality":"fldBk25i4Z","note":"fld2nF6qwx","title":"fldEXtyax2","other":"fldOBZ9P6E","progress":"fldvi2cnfY","evidence":"fldTvq66Rg","standard":"fldzFUzsLi","project":"fldKJfnX58","included":"fldMJSGCW3","week":"fldeNlxROv","status":"fld1R4Q1i0","managerTime":"fldBMk5GTR","managerQuality":"fldfhNrbVX","score":"fldhgtjjU3"},
  service:{"owner":"fldneg53Jz","period":"fldbojvfR8","weight":"fldsdfUhsF","time":"fldmAUv9Cn","quality":"fldworRtmG","note":"fldKvd8pxg","title":"fldDiPEz61","other":"fldkEejDU8","progress":"fldIogcVxq","evidence":"fldZEHpW2O","standard":"fldZIsAz6p","project":"fld6zmvUgd","included":"flduwoEsYL","excluded":"fld1lVyaG4","pending":"fldtbKGWRf","recordType":"fldk57bILd","month":"flda5rWJhu","managerTime":"fld7Gnik7B","managerQuality":"fldZwZRcN9","score":"fldgsr3o1q"},
  design:{"owner":"fldjx6okdM","period":"fldsLHHtFo","weight":"fldTnTjcq7","time":"fldraZ19OX","quality":"fldZzQxdoi","title":"fldaedVsiD","other":"fldwgy447t","note":"fld23VFVkM","included":"fldNJRMQfF","managerTime":"fldoy7Qdtn","managerQuality":"fldCQPWd6I","status":"fldfRAYOdh","progress":"fldFzuwp6Z","evidence":"fldQ1xSuou","standard":"fldPJJIshh","score":"fldoH7TUKS","candidate":"fldXPf6OyF"},
};
const extra=[
 ['design','设计组','ShR3bxjUOadOJYsWMhycVTHNnUX','tblRzf007I0yPYaB','od-138a7aa779587b3837980b8132873995'],
 ['sales','销售支持组','Ny8vbr9Qxa51vNsVHUWcGj0hn9c','tblGohLIwhzdkuRL','od-bf99c8cfcf8b4e76f76ccbe66b304e98']
];
export const leadSources=extra.map(([key,name,appToken,tableId,departmentId])=>({
  sourceId:key+'-lead-okr',sourceName:name+'负责人 OKR 多维表格',appToken,tableId,departmentId,
  departmentPath:'品牌事业部 > '+name,sourceUrl:'https://zcn9e8twl6ic.feishu.cn/base/'+appToken+'?table='+tableId,
  leadKey:key
}));
const existing=createDepartmentOkrSources();
export const sheets=new Map(Object.entries(columns).map(([key,fields])=>{
  const source=key==='service'?EXTERNAL_OKR_SOURCE:existing.find(s=>s.profileKey===key)||leadSources.find(s=>s.leadKey===key);
  return [key,{...source,key,fields,path:'/base/v3/bases/'+source.appToken+'/tables/'+source.tableId}];
}));

const one=v=>Array.isArray(v)?v.length===1?v[0]:null:v;
const label=v=>typeof one(v)==='string'?one(v).trim():'';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const score=v=>typeof v==='number'&&v>=0&&v<=10;
function monthOf(value){
  const match=/^(\d{4})[年-](0?[1-9]|1[0-2])月?$/.exec(label(value));
  return match?match[1]+'-'+match[2].padStart(2,'0'):'';
}
function included(key,r){
  if(key==='design')return r.included==='纳入';
  if(String(r.included)!=='1')return false;
  if(key==='service')return !r.pending&&!r.excluded&&['月度考核','长期事项月度考核'].includes(label(r.recordType))&&monthOf(r.month)===r.monthKey;
  if(key==='planning')return true;
  return !r.parent?.length&&r.status==='总任务可评分'&&(key==='ai'?r.key?.startsWith('AI|'):String(r.test)==='0');
}
const projectTables={planning:'tbl1RE0ZaP0dczKt',service:'tbl5vzThxAjb4wKf'};
function title(key,r){
  if(key==='design')return label(r.other)||label(r.candidate);
  return (label(r.title)||label(r.other)).split('｜').at(-1).trim();
}
const recordLink=(source,id)=>source.sourceUrl+'&record='+encodeURIComponent(id);
export async function readLeadSheet(source,owner,request,renewLock){
  const {fields:f,key}=source;
  ensure(owner,'未绑定飞书负责人',409);
  const snap=await readBaseV3Snapshot({source,request,renewLock,fieldIds:Object.values(f)});
  for(const [field,name] of [['managerTime','上级时效评分'],['managerQuality','上级质量评分']]){
    ensure(snap.fields.some(c=>c.id===f[field]&&c.type==='number'&&c.name===name),'上级评分列已改变，暂缓同步',409);
  }
  const rows=snap.records.map(({record_id:id,fields})=>{
    const r=Object.fromEntries(Object.entries(f).map(([k,v])=>[k,fields[v]]));
    return {...r,id,monthKey:monthOf(r.period)};
  }).filter(r=>Array.isArray(r.owner)&&r.owner.length===1&&r.owner[0].id===owner&&r.monthKey>=firstReviewMonth);
  const months=new Map();
  for(const r of rows){
    if(!included(key,r))continue;
    ensure(/^rec[a-zA-Z0-9_-]+$/.test(r.id),'飞书记录编号异常',409);
    const group=months.get(r.monthKey)||{tasks:[],excluded:[]};
    months.set(r.monthKey,group);
    const name=title(key,r)||'未命名任务',sourceUrl=recordLink(source,r.id);
    // Unallocated design backlog has no contribution in the monthly scorecard.
    if(key==='design'&&[r.weight,r.time,r.quality,r.managerTime,r.managerQuality].every(v=>v==null)){
      group.excluded.push({title:name,url:sourceUrl,reason:'尚未设置权重或评分，补齐后自动纳入'});
      continue;
    }
    const weight=typeof r.weight==='number'&&r.weight>=0&&r.weight<=1?Number((r.weight*100).toFixed(8)):null;
    const invalid=[r.managerTime,r.managerQuality].some(v=>v!=null&&!score(v));
    const remote={id:r.id,time:r.managerTime??null,quality:r.managerQuality??null};
    const project=one(r.project)?.id;
    const children=rows.filter(c=>c.monthKey===r.monthKey&&one(c.parent)?.id===r.id&&c.child==='可归集'&&!included(key,c))
      .map(c=>({id:c.id,title:title(key,c)||'子任务',status:label(c.status),evidence:label(c.evidence)||label(c.progress),url:recordLink(source,c.id)}));
    const task={title:name,weight,time:r.time??null,quality:r.quality??null,selfNote:label(r.note),
      progress:label(r.progress)||(key==='design'?label(r.title):''),evidence:label(r.evidence)||label(r.standard),sourceUrl,
      projectUrl:project&&projectTables[key]?'https://zcn9e8twl6ic.feishu.cn/base/'+source.appToken+'?table='+projectTables[key]+'&record='+encodeURIComponent(project):'',
      remote,...(invalid?{problem:'飞书上级评分超出 0–10 分，请在原表核对'}:{})};
    group.tasks.push({task,children,formula:r.score});
  }
  return {months,rev:snap.rev,recordCount:rows.length};
}

// Only the two new lead-only sources need a new formal reader. The other three
// keep their existing filters, monthly parser, confirmation and audit history.
export function leadSnapshot(sheet,owner,sourceId,fetchedAt){
  const entries=[];
  for(const [month,group] of sheet.months){
    if(!group.tasks.length)continue;
    const problems=[],records=[];
    let total=0,weight=0,ratedCount=0;
    for(const {task,formula} of group.tasks){
      const {id,time,quality}=task.remote;
      records.push([id,task.weight,time,quality,formula]);
      if(task.weight==null)problems.push(task.title+'缺少有效权重');
      else weight+=task.weight;
      if(!score(time)||!score(quality))continue;
      ratedCount++;
      const value=typeof formula==='string'&&formula.trim()!==''?Number(formula):formula;
      if(!Number.isFinite(value)||Math.abs(value-(time+quality)*task.weight/20)>1e-6)problems.push(task.title+'的飞书公式与评分、权重不一致');
      else total+=value;
    }
    if(Math.abs(weight-100)>1e-6)problems.push('已纳入的任务权重合计须为 100%');
    if(ratedCount!==records.length)problems.push('上级时效或质量评分未填完整');
    records.sort(([a],[b])=>a.localeCompare(b));
    entries.push({month,openId:owner,score:problems.length?null:Math.round((total+Number.EPSILON)*100)/100,problems,
      ratedCount,recordCount:records.length,recordIds:records.map(r=>r[0]),fingerprint:hash([sourceId,month,owner,records])});
  }
  return {sourceId,entries,recordCount:sheet.recordCount,fetchedAt};
}
