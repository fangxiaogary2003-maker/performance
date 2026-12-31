import React,{useEffect,useRef} from 'react';
import {ArrowRight,CalendarCheck,AlertTriangle} from 'lucide-react';
import {periodLabel} from '../lib/assessment-period.mjs';
import {cycleStats,isEarlierCycle} from '../lib/cycle-finish.mjs';
type Any=any;
const short=(c:Any)=>c.month.replace('-','年').replace('年0','年')+'月'+(c.regular?'转正考核':'考核');
const detail=(c:Any)=>c.regular?'单独发起的转正考核批次':(periodLabel(c.month).match(/（(.*)）/)?.[1]||'')+(c.month>='2026-12'&&Number(c.month.slice(5))%3===0?' · 含第'+'一二三四'[Number(c.month.slice(5))/3-1]+'季度考核':'');
// 维护前先确认考核周期：没确认之前看不到名单，不会改错月份。
// target 有值时是在页面上切换周期，只确认这一个；没有值时从进行中的周期里选。
export function CycleConfirm({data,cycles,page,from=null,target=null,onPick,onCancel}:Any){
 const box=useRef<HTMLElement>(null),cancel=useRef(onCancel);cancel.current=onCancel;
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;box.current?.focus();
  const keys=(e:KeyboardEvent)=>{if(e.key==='Escape'){cancel.current();return;}if(e.key!=='Tab'||!box.current)return;const l=[...box.current.querySelectorAll<HTMLElement>('button:not(:disabled)')],a=document.activeElement;if(e.shiftKey&&(a===l[0]||a===box.current)){e.preventDefault();l.at(-1)?.focus();}else if(!e.shiftKey&&a===l.at(-1)){e.preventDefault();l[0]?.focus();}};
  document.addEventListener('keydown',keys);return()=>{document.removeEventListener('keydown',keys);previous?.focus?.();};},[]);
 const card=(c:Any)=>{const x=cycleStats(data,c.id),old=isEarlierCycle(cycles,c);return <><span><b>{short(c)}</b>{old&&<em className="cycle-old">较早的月份</em>}</span><small>{detail(c)}</small><small>{x.total?`你负责 ${x.total} 人 · 已发布 ${x.done} 人 · 进行中 ${x.open} 人`:'还没有你负责的考核人员'}</small></>;};
 return <div className="overlay modal-overlay"><section ref={box} tabIndex={-1} className="modal cycle-confirm" role="dialog" aria-modal="true" aria-label="确认考核周期"><div className="drawer-top"><h3><CalendarCheck size={18}/> {target?'确认切换考核周期':'请先确认考核周期'}</h3></div>
  <div className="modal-content">{target?<><p>{from?<>从 <b>{short(from)}</b> 切换到：</>:'切换到：'}</p><div className="cycle-target">{card(target)}</div>{isEarlierCycle(cycles,target)&&<p className="cycle-warn"><AlertTriangle size={15}/>这不是最新的考核月份，请确认没有选错。</p>}<p className="subtle">切换后，“{page}”里的修改只影响 {short(target)}。</p></>
   :cycles.length?<><p>接下来在“{page}”里的修改，只影响你选的这一个周期。</p><div className="cycle-choices">{cycles.map((c:Any)=><button type="button" key={c.id} onClick={()=>onPick(c.id)}>{card(c)}<i>维护这个周期<ArrowRight size={14}/></i></button>)}</div><p className="subtle">考核完毕的周期不在这里出现，结果请到“绩效报告”查看。</p></>
   :<p>当前没有进行中的考核周期。请先到“考核周期启动”发起；考核完毕的结果请到“绩效报告”查看。</p>}</div>
  <div className="modal-footer"><button type="button" onClick={onCancel}>{target?'取消，留在原周期':'返回考评任务'}</button>{target&&<button type="button" className="primary" onClick={()=>onPick(target.id)}>确认切换</button>}</div></section></div>;
}
