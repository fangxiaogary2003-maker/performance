'use client';
import React from 'react';
import {ChevronDown} from 'lucide-react';
import {dimensionGuide} from '../lib/dimension-guide.mjs';
import {formRule} from '../lib/hrbp-of.mjs';
import {isQuarter} from '../lib/assess-kind.mjs';
import {RedLineList} from './quarter-score';
type Any=any;
const bands=(text:string)=>text.split(';').map(s=>{const m=s.match(/^(.*)\(([^()]*)\)$/);return m?[m[2],m[1]]:['',s];});
// 我的绩效：本期考核维度。月度考核列月度维度，季度考核列季度维度；点开看评分人和标准。
export function DimensionGuide({data,a}:Any){
 const cycle=data.cycles.find((c:Any)=>c.id===a?.cycleId),rule=data.rules?.find((r:Any)=>r.id===cycle?.ruleId)||null,g:Any=dimensionGuide(a||null,formRule(a,rule));
 if(!g)return null;
 return <section className="panel grade-guide dimension-guide" aria-label="考核维度"><div className="grade-guide-head"><h3>考核维度</h3><span className="grade-guide-type">{g.kindLabel}</span><p>{g.basis}</p></div>
  <div className="dimension-list">{g.items.map((i:Any)=><details key={i.key} className={i.closed?'is-closed':''}><summary><b>{i.name}</b><span className="dimension-share">{i.closed?'本期关闭':i.share!=null?i.share+'%':''}</span><span className="dimension-by">{i.by}</span><ChevronDown size={16}/></summary>
   <div className="dimension-body"><p>{i.note}</p>{i.items&&(i.items[0].standard?<div className="cross-guide-list">{i.items.map((x:Any)=><section key={x.name}><h5>{x.name}<small>{x.weight}</small></h5><dl>{bands(x.standard).map(([range,text]:Any)=><div key={range+text}><dt>{range} 分</dt><dd>{text}</dd></div>)}</dl></section>)}</div>:<ul className="dimension-names">{i.items.map((x:Any)=><li key={x.name}>{x.name}<small>{x.weight}</small></li>)}</ul>)}</div></details>)}
   {isQuarter(a)&&data.adjustRules&&<details><summary><b>红线项</b><span className="dimension-share"/><span className="dimension-by">触碰任意一条，总分判0分</span><ChevronDown size={16}/></summary><div className="dimension-body"><RedLineList rules={data.adjustRules.rules}/></div></details>}</div></section>;
}
