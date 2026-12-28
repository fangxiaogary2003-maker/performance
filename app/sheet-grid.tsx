'use client';
import React,{useEffect,useRef,useState} from 'react';
import {Trash2,Plus,CheckCircle2,AlertTriangle,Maximize2,Minimize2} from 'lucide-react';
import {sheetColumns,rowsType,selfScores,managerScores,extraHeaders,extraValue,noteRequired,rowWeighted,weightTotal,scoreLevel,SCORE_LEVELS,SCORE_GUIDES,SCORE_NOTE_HINT} from '../lib/work-sheet.mjs';
type Any=any;
const WIDTH:Any={title:176,weight:84,standard:186,due:112,result:200,finishedAt:112,selfTimeliness:78,selfQuality:78,selfNote:150,managerTimeliness:78,managerQuality:78,weighted:78,managerComment:150,source:116};
const KPI_WIDTH:Any={...WIDTH,title:160,goal:160,standard:170,criteria:190,result:190,selfScore:84,managerScore:84,selfNote:140,source:136};
const SCORES=['selfTimeliness','selfQuality','selfScore','managerTimeliness','managerQuality','managerScore'],LONG:Any={title:300,goal:2000,criteria:3000,standard:3000,result:5000,selfNote:3000,managerComment:3000,source:2000},SHORT:Any={due:300,finishedAt:200},PLACE:Any={due:'如 12月20日前',finishedAt:'如 12月18日'};
const SELF=['result','finishedAt','selfTimeliness','selfQuality','selfScore'],MANAGER=['managerTimeliness','managerQuality','managerScore','weighted'];
const num=(v:string)=>v===''?null:Number(v);
const r2=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
const guideText=(key:string)=>{if(/Score$/.test(key))return '10分制，请填0—10分，按本项的“评分标准”打分';const g=SCORE_GUIDES.find(g=>g.key===(/Quality/.test(key)?'quality':'timeliness'))!;return g.title+'（0—10分）\n'+g.basis+'\n'+SCORE_LEVELS.map((l:Any)=>l.range+' '+l.name+'：'+l[g.key]).join('\n');};
// 10分制评分标准，填写和评分时直接看到。
function ScoreGuide({show}:Any){
 const [open]=useState(()=>show&&(typeof window==='undefined'||window.innerWidth>760));
 return <details className="score-guide" open={open}><summary><b>时效、质量按10分制评分</b>，请填0—10分，不是百分制 · 评分标准</summary><div className="score-guide-table"><table><thead><tr><th scope="col">分数</th>{SCORE_GUIDES.map(g=><th scope="col" key={g.key}>{g.title}<small>{g.basis}</small></th>)}</tr></thead><tbody>{SCORE_LEVELS.map((l:Any)=><tr key={l.name}><th scope="row">{l.range} <span>{l.name}</span></th>{SCORE_GUIDES.map(g=><td key={g.key}>{l[g.key]}</td>)}</tr>)}</tbody></table></div><p>{SCORE_NOTE_HINT}</p></details>;
}
const plainLabel=(l:string)=>l.replace(/（.*?）/g,'');
// 工作任务考核表（OKR任务或KPI指标，按行内的指标类型显示对应的列）：在线录入、明细和上级评分共用这一张表，列名和顺序与导入模板一致，附加列排在最后。
// can(key) 决定哪些列可填；need 为必填列；waiting 是上级评分未出时的提示。
export function SheetGrid({rows,can=()=>false,need=[],set,onAdd,onRemove,setExtra,waiting='待评分',disabled=false,goal}:Any){
 const kpi=rowsType(rows)==='kpi',COLUMNS=sheetColumns(kpi?'kpi':'okr',goal),SIZE=kpi?KPI_WIDTH:WIDTH,noun=kpi?'指标':'任务',levelOf=(k:string,v:Any)=>/Score$/.test(k)?'':scoreLevel(v);
 // 放大：只是铺满窗口，不重新加载，已填内容不受影响。
 const [full,F]=useState(false);useEffect(()=>{if(!full)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')F(false);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[full]);
 // 上级评分时，打开就停在评分列，左侧任务名称保持可见。
 const box=useRef<HTMLDivElement>(null),rateable=can('managerTimeliness')||can('managerScore'),rating=rateable&&!can('title');useEffect(()=>{const el=box.current,th=el?.querySelector<HTMLElement>('th[data-key="managerComment"]');if(rating&&!full&&el&&th)el.scrollLeft+=th.getBoundingClientRect().right-el.getBoundingClientRect().right;},[rating,full]);
 const extras=extraHeaders(rows),width=COLUMNS.reduce((n,c)=>n+SIZE[c.key],0)+extras.length*130,size=(w:number)=>({width:full?w/width*100+'%':w});
 const cell=(r:Any,i:number,key:string,label:string)=>{
  const L=noun+(i+1)+plainLabel(label),v=r[key];
  if(key==='weighted'){const w=rowWeighted(r);return w===null?<span className="subtle">{rateable?'自动计算':waiting}</span>:<b>{r2(w)}</b>;}
  if(!can(key))return v==null||v===''?<span className="subtle">{SELF.includes(key)?'待员工填写':MANAGER.includes(key)?waiting:'—'}</span>:<div className="sheet-text">{v}{key==='weight'?'%':''}{SCORES.includes(key)&&levelOf(key,v)&&<small>{levelOf(key,v)}</small>}</div>;
  if(key==='weight')return <input aria-label={L} type="number" min={0.01} max={100} step={0.01} value={Number.isFinite(v)&&v!==null?v:''} disabled={disabled} onChange={e=>set(i,key,num(e.target.value))}/>;
  if(SCORES.includes(key)){const bad=v!=null&&v!==''&&!scoreLevel(v);return <><input aria-label={L} type="number" min={0} max={10} step={0.1} placeholder="0-10" title={guideText(key)} required={need.includes(key)} aria-invalid={bad||undefined} className={bad?'is-bad':''} value={v??''} disabled={disabled} onChange={e=>set(i,key,num(e.target.value))}/><small className={'sheet-grid-level'+(bad?' is-bad':'')} role={bad?'alert':undefined}>{bad?'请填0—10分':levelOf(key,v)}</small></>;}
  if(SHORT[key])return <textarea aria-label={L} rows={2} maxLength={SHORT[key]} placeholder={PLACE[key]} value={v||''} disabled={disabled} onChange={e=>set(i,key,e.target.value)}/>;
  const must=key==='selfNote'?noteRequired(...selfScores(r)):key==='managerComment'?noteRequired(...managerScores(r)):false;
  return <textarea aria-label={L} rows={3} maxLength={LONG[key]} required={must} className={must&&!v?.trim()?'is-needed':''} placeholder={must?'必填：评分大于9分或小于7.5分':''} value={v||''} disabled={disabled} onChange={e=>set(i,key,e.target.value)}/>;
 };
 const scoring=SCORES.some(k=>can(k)),weight=can('weight')?weightTotal(rows):null;
 return <div className={'sheet-grid-box'+(full?' is-full':'')}><div className="sheet-grid-bar"><small>共 {COLUMNS.length} 列，与导入表格一致{extras.length>0&&'；另有附加列 '+extras.length+' 列'}{full?'':'，可左右滑动'}</small><div className="button-row">{full&&onAdd&&<button type="button" onClick={onAdd}><Plus size={14}/>新增一项{noun}</button>}<button type="button" onClick={()=>F(!full)}>{full?<Minimize2 size={14}/>:<Maximize2 size={14}/>}{full?'退出放大':'放大表格'}</button></div></div>{scoring&&kpi&&<p className="score-guide kpi-guide"><b>自评分、上级评分均为10分制</b>，请填0—10分，不是百分制；按每项指标的“评分标准”打分。</p>}{scoring&&!kpi&&<ScoreGuide show={SCORES.some(k=>need.includes(k))}/>}<div ref={box} className="sheet-table-scroll sheet-grid-scroll" tabIndex={0} role="region" aria-label="工作任务考核表，可左右滑动"><table className="sheet-table sheet-grid" style={{'--grid-w':width+'px'} as Any}>
  <colgroup>{COLUMNS.map(c=><col key={c.key} style={size(SIZE[c.key])}/>)}{extras.map(k=><col key={k} style={size(130)}/>)}</colgroup>
  <thead><tr>{COLUMNS.map(c=><th scope="col" key={c.key} data-key={c.key} className={can(c.key)?'is-edit':''} title={SCORES.includes(c.key)?guideText(c.key):undefined}>{c.label.replace('（10分制）','')}{need.includes(c.key)&&can(c.key)&&<i aria-label="必填">*</i>}{(SCORES.includes(c.key)||c.key==='criteria')&&<small>10分制</small>}</th>)}{extras.map(k=><th scope="col" key={k} className="is-extra">{k}</th>)}</tr></thead>
  <tbody>{rows.map((r:Any,i:number)=><tr key={r.id||'n'+i}>{COLUMNS.map((c,n)=><td key={c.key} data-label={c.label} className={can(c.key)?'is-edit':''}>{n===0&&<div className="sheet-grid-no"><span>{noun} {i+1}</span>{onRemove&&rows.length>1&&<button type="button" className="icon-button" aria-label={'删除'+noun+(i+1)} title="删除此项" onClick={()=>onRemove(i)}><Trash2 size={14}/></button>}</div>}{cell(r,i,c.key,c.label)}{n===0&&kpi&&rating&&<div className="kpi-basis"><p><b>目标</b>{r.goal}</p><p><b>评分标准</b>{r.criteria}</p></div>}</td>)}
   {extras.map(k=><td key={k} data-label={k} className={setExtra?'is-edit':''}>{setExtra?<textarea aria-label={noun+(i+1)+k} rows={3} maxLength={2000} value={extraValue(r,k)} disabled={disabled} onChange={e=>setExtra(i,k,e.target.value)}/>:<div className="sheet-text">{extraValue(r,k)||'—'}</div>}</td>)}</tr>)}</tbody></table></div>{weight&&<p className={'sheet-weight'+(weight.ok?' is-ok':'')} role="status">{weight.ok?<CheckCircle2 size={16}/>:<AlertTriangle size={16}/>}{weight.message}{weight.ok?'':'，调整后才能保存'}</p>}</div>;
}
