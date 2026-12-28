'use client';
import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {SCORE_VALUES,bandScores,stepScore} from '../lib/score-options.mjs';
type Any=any;
const WIDTH=440,GAP=6;
// 10分制评分框，所有评分身份共用：点一下弹出分数，按0.5分一档选择；鼠标移入时显示评分标准。
export function ScoreInput({label,value,onChange,guide,disabled=false,required=false,invalid=false,className='',describedBy}:Any){
 const [open,O]=useState<''|'peek'|'pick'>(''),[place,P]=useState<Any>(null),input=useRef<HTMLInputElement>(null),panel=useRef<HTMLDivElement>(null),timer=useRef<Any>(null),id=useId();
 const bands=guide?.bands,now=typeof value==='number'?value:value===''||value==null?null:Number(value),shown=!!open&&!disabled;
 const wait=(fn:Any,ms:number)=>{clearTimeout(timer.current);timer.current=setTimeout(fn,ms);},stay=()=>clearTimeout(timer.current),leave=()=>wait(()=>O(s=>s==='peek'?'':s),220);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 // 弹层贴着评分框，下方放不下就放到上方；页面滚动时跟随。
 useEffect(()=>{if(!shown){P(null);return;}
  const put=()=>{const r=input.current?.getBoundingClientRect(),h=panel.current?.offsetHeight||0;if(!r)return;if(r.bottom<0||r.top>innerHeight){O('');return;}const w=Math.min(WIDTH,innerWidth-16),below=innerHeight-r.bottom-GAP,up=below<h+8&&r.top>below;P({width:w,left:Math.max(8,Math.min(r.left,innerWidth-w-8)),top:up?Math.max(8,r.top-GAP-h):Math.min(r.bottom+GAP,Math.max(8,innerHeight-h-8))});};
  put();const outside=(e:Any)=>{if(!input.current?.contains(e.target)&&!panel.current?.contains(e.target))O('');};
  addEventListener('scroll',put,true);addEventListener('resize',put);document.addEventListener('pointerdown',outside,true);
  return()=>{removeEventListener('scroll',put,true);removeEventListener('resize',put);document.removeEventListener('pointerdown',outside,true);};},[shown]);
 const pick=(v:Any)=>{stay();onChange(v);O('');input.current?.focus({preventScroll:true});};
 function keys(e:Any){
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();onChange(stepScore(now,e.key==='ArrowUp'?1:-1));}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();O(s=>s==='pick'?'':'pick');}
  else if(e.key==='Backspace'||e.key==='Delete'){e.preventDefault();onChange('');}
  else if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();O('');}
 }
 const chip=(v:number)=><button type="button" tabIndex={-1} key={v} className={now===v?'is-on':''} aria-pressed={now===v} aria-label={label+' '+v+'分'} onClick={()=>pick(v)}>{v}</button>;
 const hold={onMouseDown:(e:Any)=>e.preventDefault(),onClick:(e:Any)=>e.stopPropagation()};
 return <><input ref={input} className={'score-input'+(className?' '+className:'')} type="number" readOnly={!disabled} aria-label={label} aria-describedby={describedBy} aria-expanded={shown} aria-controls={shown?id:undefined} aria-invalid={invalid||undefined} required={required} placeholder="0-10" min={0} max={10} step="any" value={value??''} disabled={disabled} onChange={e=>onChange(e.target.value===''?'':Number(e.target.value))}
   onClick={e=>{e.preventDefault();stay();O(s=>s==='pick'?'':'pick');}} onKeyDown={keys} onBlur={()=>O('')} onPointerEnter={e=>{if(e.pointerType==='mouse'&&guide)wait(()=>O(s=>s||'peek'),180);}} onPointerLeave={leave}/>
  {shown&&createPortal(<div ref={panel} id={id} role="group" aria-label={label+'，选择分数'} className="score-pop" style={place||{visibility:'hidden',width:Math.min(WIDTH,innerWidth-16),left:8,top:8}} onPointerEnter={stay} onPointerLeave={leave} {...hold}>
   <header><b>{label}</b><span>{now===null||Number.isNaN(now)?'点击分数即可':'当前 '+now+' 分'}</span>{now!==null&&<button type="button" tabIndex={-1} onClick={()=>pick('')}>清除</button>}</header>
   {(guide?.basis||guide?.title)&&<p>{guide.title}{guide.basis?'：'+guide.basis:''}</p>}
   {bands?<div className="score-bands">{bands.map((b:Any,i:number)=><section key={i} className={now!==null&&bandScores(bands,i).includes(now)?'is-now':''}><div className="score-band-text"><b>{b.range}</b>{b.name&&<em>{b.name}</em>}<span>{b.text}</span></div><div className="score-chips">{bandScores(bands,i).map(chip)}</div></section>)}</div>:<div className="score-chips">{[...SCORE_VALUES].reverse().map(chip)}</div>}
  </div>,document.body)}</>;
}
