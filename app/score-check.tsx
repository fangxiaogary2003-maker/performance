'use client';
import React,{useEffect,useRef,useState} from 'react';
import {X,AlertTriangle,CheckCircle2,Send} from 'lucide-react';
type Any=any;
// 提交评分前的完整检查，各评分身份共用。
// 需要评的内容放在带 data-score="板块名称" 的区域里，并标为 required；只检查当前能填写的。
const inZone='[data-score] :is(input,textarea):required:enabled';
export const scoreMissing=(value:string,number:boolean,min='0',max='10')=>!value.trim()||(number&&!(Number(value)>=Number(min||0)&&Number(value)<=Number(max||Infinity)));
const isMissing=(el:Any)=>scoreMissing(el.value,el.type==='number',el.min,el.max)||!!el.validity?.badInput;
const reveal=(el:Any)=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;el.scrollIntoView({block:'center'});el.focus({preventScroll:true});};
export function useScoreCheck(){
 const ref=useRef<HTMLDivElement>(null),[left,L]=useState(0),[flagged,F]=useState(false),[open,O]=useState(false),[missing,M]=useState<Any[]>([]);
 const marked=()=>[...(ref.current?.querySelectorAll('[data-missing]')||[])];
 const scan=()=>[...(ref.current?.querySelectorAll(inZone)||[])].filter((el:Any)=>{const bad=isMissing(el);if(bad)el.setAttribute('data-missing','');else el.removeAttribute('data-missing');return bad;}).map((el:Any)=>({group:el.closest('[data-score]').getAttribute('data-score'),label:el.getAttribute('aria-label')||'未填写项',text:el.type!=='number'}));
 // 还差几项没填，随填随减。
 const empty=()=>[...(ref.current?.querySelectorAll(inZone)||[])].filter(isMissing) as Any[];
 useEffect(()=>{const n=empty().length;L(x=>x===n?x:n);});
 // 标记后每次填写都重新核对，补完一项就少一项。
 useEffect(()=>{if(!flagged)return;const next=scan();M(now=>JSON.stringify(now)===JSON.stringify(next)?now:next);});
 return {ref,open,flagged,missing,left,
  next(){const el=empty()[0];if(!el)return;reveal(el);if(el.classList.contains('score-input'))requestAnimationFrame(()=>el.click());},
  run(){const list=scan();if(!list.length)return true;M(list);F(true);O(true);requestAnimationFrame(()=>{const el=marked()[0];if(el)reveal(el);});return false;},
  go(i:number){const el=marked()[i];if(el)reveal(el);},
  close(){O(false);},
  done(){marked().forEach(el=>el.removeAttribute('data-missing'));F(false);O(false);M([]);}};
}
function MissingList({check}:Any){
 const groups=[...new Set<string>(check.missing.map((m:Any)=>m.group))];
 return <div className="score-missing">{groups.map(g=><div key={g}><b>{g}</b><span>{check.missing.map((m:Any,i:number)=>m.group===g&&<button type="button" key={i} onClick={()=>check.go(i)}>{m.label}</button>)}</span></div>)}</div>;
}
const Head=({check,title}:Any)=>{const n=check.missing.length;return <div className="score-check-title" role="status">{n?<AlertTriangle size={20}/>:<CheckCircle2 size={20}/>}<div><h3>{n?`还有 ${n} 项没有完成`:'已全部填完，可以提交'}{title&&<small>{title}</small>}</h3><p>{n?'亮色标出的是还没有完成的项目，点名称可以直接跳到对应位置。':'请点下方的提交按钮。'}</p></div></div>;};
// 有未评分项时，把正在填写的评分表直接弹出来（同一张表，已填内容不变）；inline 用于本来就在弹窗里的评分表。
export function ScoreCheck({check,title,onPartial,inline=false,children}:Any){
 const pop=check.open&&!inline,n=check.missing.length;
 useEffect(()=>{if(!pop)return;const before=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=before;};},[pop]);
 function keys(e:Any){
  if(!pop)return;const el=check.ref.current;if(e.key==='Escape'&&!el.querySelector('.is-full')){e.stopPropagation();check.close();return;}if(e.key!=='Tab')return;
  const list=[...el.querySelectorAll('button,input,textarea,select,a[href],summary')].filter((x:Any)=>!x.disabled&&x.getClientRects().length) as Any[],first=list[0],last=list.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
 }
 return <div ref={check.ref} className={'score-check'+(pop?' is-open':'')} role={pop?'dialog':undefined} aria-modal={pop||undefined} aria-label={pop?'补全评分':undefined} onKeyDown={keys}><div className="score-check-panel">
  {pop&&<header className={'score-check-head'+(n?'':' is-done')}><div className="score-check-top"><Head check={check} title={title}/>{n>0&&onPartial&&<button type="button" onClick={onPartial}><Send size={15}/>只提交已填完的部分</button>}<button type="button" className="icon-button" aria-label="关闭，稍后再评" title="关闭，已填内容保留" onClick={check.close}><X size={18}/></button></div>{n>0&&<MissingList check={check}/>}</header>}
  <div className="score-check-body">{children}{inline&&check.flagged&&<div className={'score-check-head is-inline'+(n?'':' is-done')}><Head check={check}/>{n>0&&<MissingList check={check}/>}</div>}</div></div></div>;
}
