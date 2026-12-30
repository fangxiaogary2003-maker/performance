'use client';
import React,{useEffect,useRef,useState} from 'react';
import {Trash2,Plus,CheckCircle2,AlertTriangle,Table2,Minimize2} from 'lucide-react';
import {sheetColumns,rowsType,selfScores,managerScores,extraHeaders,extraValue,noteRequired,rowWeighted,weightTotal,scoreLevel,SCORE_LEVELS,SCORE_GUIDES,SCORE_NOTE_HINT} from '../lib/work-sheet.mjs';
import {ScoreInput} from './score-input';
import {SheetFiles} from './sheet-files';
import {taskGuide,levelGuide} from '../lib/score-options.mjs';
type Any=any;
const WIDTH:Any={title:176,weight:84,standard:186,due:112,result:200,finishedAt:112,selfTimeliness:78,selfQuality:78,selfNote:150,managerTimeliness:78,managerQuality:78,weighted:78,managerComment:150,source:116};
const KPI_WIDTH:Any={...WIDTH,title:160,goal:160,standard:170,criteria:190,result:190,selfScore:84,managerScore:84,selfNote:140,source:136};
const SCORES=['selfTimeliness','selfQuality','selfScore','managerTimeliness','managerQuality','managerScore'],LONG:Any={title:300,goal:2000,criteria:3000,standard:3000,result:5000,selfNote:3000,managerComment:3000,source:2000},SHORT:Any={due:300,finishedAt:200},PLACE:Any={due:'如 12月20日前',finishedAt:'如 12月18日'};
const PRODUCTION_WIDTH:Any={title:150,standard:230,goal:160,weight:84,result:260,managerScore:92,weighted:92};
const SELF=['result','finishedAt','selfTimeliness','selfQuality','selfScore'],MANAGER=['managerTimeliness','managerQuality','managerScore','weighted'];
const num=(v:string)=>v===''?null:Number(v);
const r2=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
const guideText=(key:string)=>{if(/Score$/.test(key))return '10分制，请填0—10分，按本项的“评分标准”打分';const g=SCORE_GUIDES.find(g=>g.key===(/Quality/.test(key)?'quality':'timeliness'))!;return g.title+'（0—10分）\n'+g.basis+'\n'+SCORE_LEVELS.map((l:Any)=>l.range+' '+l.name+'：'+l[g.key]).join('\n');};
// 10分制评分标准，填写和评分时直接看到。
function ScoreGuide(){
 return <details className="score-guide"><summary><b>时效、质量按10分制评分</b>，点评分框选分数，0.5分一档；鼠标移到评分框上可看标准 · 查看全部标准</summary><div className="score-guide-table"><table><thead><tr><th scope="col">分数</th>{SCORE_GUIDES.map(g=><th scope="col" key={g.key}>{g.title}<small>{g.basis}</small></th>)}</tr></thead><tbody>{SCORE_LEVELS.map((l:Any)=><tr key={l.name}><th scope="row">{l.range} <span>{l.name}</span></th>{SCORE_GUIDES.map(g=><td key={g.key}>{l[g.key]}</td>)}</tr>)}</tbody></table></div><p>{SCORE_NOTE_HINT}</p></details>;
}
const plainLabel=(l:string)=>l.replace(/（.*?）/g,'');
// 卡片里每一行分三格：左、中、右。中间一格可并排放几个短内容；[字段,占几格]。
const PLAN_ROWS:Any={okr:[[['title'],['weight','due'],['standard']]],kpi:[[['title'],['weight','due'],['goal']],[['standard'],['criteria',2]]],production:[[['title',2],['weight']],[['standard',2],['goal']]]};
// 任务名称和权重不可改时放到卡片标题里，其余内容排开。
const PLAN_READ:Any={okr:[[['standard',2],['due']]],kpi:[[['goal'],['due'],['standard']],[['criteria',3]]],production:[[['standard',2],['goal']]]};
const SELF_ROW:Any={okr:[['result'],['finishedAt','selfTimeliness','selfQuality'],['selfNote']],kpi:[['result'],['selfScore'],['selfNote']]};
const MANAGER_ROW:Any={okr:[['managerTimeliness','managerQuality'],['weighted'],['managerComment']],kpi:[['managerScore'],['weighted'],['managerComment']],production:[['result',2],['managerScore','weighted']]};
const has=(v:Any)=>v!==null&&v!==undefined&&v!=='';
// 选填且还没有内容的部分先收起；有了内容（例如导入后）自动展开。
function FoldRow({title,hint,filled,children}:Any){
 const [open,O]=useState(!!filled);useEffect(()=>{if(filled)O(true);},[filled]);
 return <details className="wt-row wt-fold" open={open} onToggle={e=>O(e.currentTarget.open)}><summary><b>{title}</b><span>{hint}</span></summary>{children}</details>;
}
// 工作任务考核表（OKR任务或KPI指标，按行内的指标类型显示对应的列）：在线录入、明细和上级评分共用这一个组件。平时每项一张卡片，不用左右滑动；“表格视图”铺满窗口，列名和顺序与导入模板一致，附加列排在最后。
// can(key) 决定哪些列可填；need 为必填列；waiting 是上级评分未出时的提示。
export function SheetGrid({rows,can=()=>false,need=[],set,onAdd,onRemove,setExtra,waiting='待评分',disabled=false,goal,files}:Any){
 // 每项的附件：员工填写时可以上传，其他人查看和下载。
 const filesOf=(r:Any)=>files?files.of(r):r.files||[],attach=(r:Any,i:number)=><SheetFiles files={filesOf(r)} formId={files?.formId} rowId={r.id} canEdit={!!files?.canEdit} label={noun+(i+1)+'附件'}/>;
 const type=rowsType(rows),kpi=type==='kpi',production=type==='production',COLUMNS=sheetColumns(type,goal),SIZE=production?PRODUCTION_WIDTH:kpi?KPI_WIDTH:WIDTH,noun=production?'项目':kpi?'指标':'任务',levelOf=(k:string,v:Any)=>/Score$/.test(k)?'':scoreLevel(v);
 // 表格视图：铺满窗口显示整张表，已填内容不受影响。
 const [full,F]=useState(false);useEffect(()=>{if(!full)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')F(false);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[full]);
 // 上级评分时，打开就停在评分列，左侧任务名称保持可见。
 const box=useRef<HTMLDivElement>(null),rateable=can('managerTimeliness')||can('managerScore'),rating=rateable&&!can('title');useEffect(()=>{const el=box.current,th=el?.querySelector<HTMLElement>('th[data-key="managerComment"]');if(rating&&full&&el&&th)el.scrollLeft+=th.getBoundingClientRect().right-el.getBoundingClientRect().right;},[rating,full]);
 const extras=extraHeaders(rows),width=COLUMNS.reduce((n,c)=>n+SIZE[c.key],0)+extras.length*130,size=(w:number)=>({width:full?w/width*100+'%':w});
 const cell=(r:Any,i:number,key:string,label:string)=>{
  const L=noun+(i+1)+plainLabel(label),v=r[key];
  if(key==='weighted'){const w=rowWeighted(r);return w===null?<span className="subtle">{rateable?'自动计算':waiting}</span>:<b>{r2(w)}</b>;}
  if(!can(key))return v==null||v===''?<span className="subtle">{SELF.includes(key)&&!production?'待员工填写':MANAGER.includes(key)?waiting:'—'}</span>:<div className="sheet-text">{v}{key==='weight'?'%':''}{SCORES.includes(key)&&levelOf(key,v)&&<small>{levelOf(key,v)}</small>}</div>;
  if(key==='weight')return <input aria-label={L} type="number" min={0.01} max={100} step={0.01} value={Number.isFinite(v)&&v!==null?v:''} disabled={disabled} onChange={e=>set(i,key,num(e.target.value))}/>;
  if(SCORES.includes(key)){const bad=v!=null&&v!==''&&!scoreLevel(v);return <><ScoreInput label={L} guide={production?levelGuide('指标定义',[r.standard,r.goal&&'目标：'+r.goal].filter(Boolean).join('\n')||'按目标完成情况打分'):/Score$/.test(key)?levelGuide('评分标准',r.criteria||'按本项设定的评分标准打分'):taskGuide(/Quality/.test(key)?'quality':'timeliness')} required={need.includes(key)} invalid={bad} className={bad?'is-bad':''} value={v} disabled={disabled} onChange={(x:Any)=>set(i,key,x===''?null:x)}/><small className={'sheet-grid-level'+(bad?' is-bad':'')} role={bad?'alert':undefined}>{bad?'请填0—10分':levelOf(key,v)}</small></>;}
  if(SHORT[key])return <textarea aria-label={L} rows={2} maxLength={SHORT[key]} placeholder={PLACE[key]} value={v||''} disabled={disabled} onChange={e=>set(i,key,e.target.value)}/>;
  const must=key==='selfNote'?noteRequired(...selfScores(r)):key==='managerComment'?noteRequired(...managerScores(r)):production&&key==='result'&&need.includes(key);
  return <textarea aria-label={L} rows={3} maxLength={LONG[key]} required={must} className={must&&!v?.trim()?'is-needed':''} placeholder={production&&key==='result'?'对照目标说明实际完成情况':must?'必填：9分及以上或小于7.5分要写说明':''} value={v||''} disabled={disabled} onChange={e=>set(i,key,e.target.value)}/>;
 };
 const scoring=SCORES.some(k=>can(k)),weight=can('weight')?weightTotal(rows):null;
 const labelOf=(k:string)=>k==='finishedAt'?'实际完成时间':plainLabel(COLUMNS.find(c=>c.key===k)?.label||'')+(k==='weight'?'（%）':''),titled=can('title'),kind=type;
 const field=(r:Any,i:number,k:string)=><div className={'wt-field is-'+k} key={k}><span className="wt-label">{labelOf(k)}{need.includes(k)&&can(k)&&<i aria-label="必填">*</i>}{k==='source'&&<em>选填</em>}</span>{cell(r,i,k,COLUMNS.find(c=>c.key===k)!.label)}</div>;
 const zones=(r:Any,i:number,row:Any[])=><div className="wt-zones" key={row.map((z:Any)=>z[0]).join()}>{row.map((z:Any)=>{const span=typeof z.at(-1)==='number'?z.at(-1):1,keys=z.filter((k:Any)=>typeof k==='string');return <div key={keys[0]} className={'wt-zone n'+keys.length+(span>1?' span'+span:'')}>{keys.map((k:string)=>field(r,i,k))}</div>;})}</div>;
 const part=(r:Any,i:number,title:string,row:Any[],empty:string,hint:string,more:Any=null)=>{
  const keys=row.flat().filter((k:Any)=>typeof k==='string'&&k!=='weighted'),edit=keys.some((k:string)=>can(k)),filled=keys.some((k:string)=>has(r[k]))||!!more&&filesOf(r).length>0,score=keys.some((k:string)=>SCORES.includes(k)&&can(k));
  if(!edit&&!filled)return <div className="wt-row is-waiting" key={title}><b className="wt-part">{title}</b><p className="subtle">{empty}</p></div>;
  if(edit&&!keys.some((k:string)=>need.includes(k)))return <FoldRow key={title} title={title} hint={hint} filled={filled}>{zones(r,i,row)}{more&&<div className="wt-files">{more}</div>}</FoldRow>;
  return <div className={'wt-row'+(edit?' is-edit':'')} key={title}><b className="wt-part">{title}{score&&<small>评分为10分制</small>}</b>{more?<div className="wt-lines">{zones(r,i,row)}{more}</div>:zones(r,i,row)}</div>;
 };
 const sourced=(r:Any)=>COLUMNS.some(c=>c.key==='source')&&(can('source')||has(r.source));
 const card=(r:Any,i:number)=><article className="wt-card" key={r.id||'n'+i} aria-label={noun+(i+1)}>
  <header><span className="wt-no">{noun} {i+1}</span>{!titled&&<><h5>{r.title||'—'}</h5>{has(r.weight)&&<span className="wt-weight">权重 {r.weight}%</span>}</>}{onRemove&&rows.length>1&&<button type="button" className="text-button" aria-label={'删除'+noun+(i+1)} onClick={()=>onRemove(i)}><Trash2 size={14}/>删除</button>}</header>
  <div className={'wt-row'+(titled?' is-edit':'')}><b className="wt-part">{production?'项目设定':kpi?'指标设定':'任务计划'}</b><div className="wt-lines">{(titled?PLAN_ROWS:PLAN_READ)[kind].map((row:Any)=>zones(r,i,row))}</div></div>
  {!production&&part(r,i,'员工填写',SELF_ROW[kind],'待员工填写','完成情况和自评，可以留给员工填写',attach(r,i))}
  {part(r,i,production?'上级填写':'上级评分',MANAGER_ROW[kind],waiting,production?'目标完成情况说明和评分，可以留给直属上级填写':'评分和评语，可以留给直属上级填写')}
  {(sourced(r)||extras.length>0)&&<div className="wt-row is-more"><b className="wt-part">补充信息</b><div className="wt-zones">{sourced(r)&&<div className={'wt-zone n1'+(extras.length?'':' span3')}>{field(r,i,'source')}</div>}{extras.map(k=><div className="wt-zone n1" key={k}><div className="wt-field"><span className="wt-label">{k}</span>{setExtra?<textarea aria-label={noun+(i+1)+k} rows={2} maxLength={2000} value={extraValue(r,k)} disabled={disabled} onChange={e=>setExtra(i,k,e.target.value)}/>:<div className="sheet-text">{extraValue(r,k)||'—'}</div>}</div></div>)}</div></div>}
 </article>;
 return <div className={'sheet-grid-box'+(full?' is-full':'')}><div className="sheet-grid-bar"><small>{full?<>共 {COLUMNS.length} 列，与导入表格一致{extras.length>0&&'；另有附加列 '+extras.length+' 列'}</>:<>共 {rows.length} {production?'个考核项目':'项'+noun}</>}</small><div className="button-row">{full&&onAdd&&<button type="button" onClick={onAdd}><Plus size={14}/>{production?'新增考核项目':'新增一项'+noun}</button>}<button type="button" className="view-switch" onClick={()=>F(!full)}>{full?<Minimize2 size={14}/>:<Table2 size={14}/>}{full?'返回卡片视图':'表格视图'}</button></div></div>{scoring&&kpi&&<p className="score-guide kpi-guide"><b>自评分、上级评分均为10分制</b>，点评分框选分数，0.5分一档；按每项指标的“评分标准”打分。</p>}{scoring&&production&&<p className="score-guide kpi-guide"><b>上级评分为10分制</b>，点评分框选分数，0.5分一档；对照目标和指标定义打分。</p>}{scoring&&!kpi&&!production&&<ScoreGuide/>}{!full?<div className="wt-cards">{rows.map(card)}</div>:<div ref={box} className="sheet-table-scroll sheet-grid-scroll" tabIndex={0} role="region" aria-label="工作任务考核表，可左右滑动"><table className="sheet-table sheet-grid" style={{'--grid-w':width+'px'} as Any}>
  <colgroup>{COLUMNS.map(c=><col key={c.key} style={size(SIZE[c.key])}/>)}{extras.map(k=><col key={k} style={size(130)}/>)}</colgroup>
  <thead><tr>{COLUMNS.map(c=><th scope="col" key={c.key} data-key={c.key} className={can(c.key)?'is-edit':''} title={SCORES.includes(c.key)?guideText(c.key):undefined}>{c.label.replace('（10分制）','')}{need.includes(c.key)&&can(c.key)&&<i aria-label="必填">*</i>}{(SCORES.includes(c.key)||c.key==='criteria')&&<small>10分制</small>}</th>)}{extras.map(k=><th scope="col" key={k} className="is-extra">{k}</th>)}</tr></thead>
  <tbody>{rows.map((r:Any,i:number)=><tr key={r.id||'n'+i}>{COLUMNS.map((c,n)=><td key={c.key} data-label={c.label} className={can(c.key)?'is-edit':''}>{n===0&&<div className="sheet-grid-no"><span>{noun} {i+1}</span>{onRemove&&rows.length>1&&<button type="button" className="icon-button" aria-label={'删除'+noun+(i+1)} title="删除此项" onClick={()=>onRemove(i)}><Trash2 size={14}/></button>}</div>}{cell(r,i,c.key,c.label)}{c.key==='result'&&!production&&attach(r,i)}{n===0&&kpi&&rating&&<div className="kpi-basis"><p><b>目标</b>{r.goal}</p><p><b>评分标准</b>{r.criteria}</p></div>}</td>)}
   {extras.map(k=><td key={k} data-label={k} className={setExtra?'is-edit':''}>{setExtra?<textarea aria-label={noun+(i+1)+k} rows={3} maxLength={2000} value={extraValue(r,k)} disabled={disabled} onChange={e=>setExtra(i,k,e.target.value)}/>:<div className="sheet-text">{extraValue(r,k)||'—'}</div>}</td>)}</tr>)}</tbody></table></div>}{weight&&<p className={'sheet-weight'+(weight.ok?' is-ok':'')} role="status">{weight.ok?<CheckCircle2 size={16}/>:<AlertTriangle size={16}/>}{weight.message}{weight.ok?'':'，调整后才能保存'}</p>}</div>;
}
