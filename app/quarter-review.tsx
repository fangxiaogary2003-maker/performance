'use client';
import React,{useState} from 'react';
import {QUARTER_ITEMS,QUARTER_BANDS} from '../lib/quarter-review.mjs';
import {quarterLabel,quarterMonths} from '../lib/assess-kind.mjs';
import {PROFIT_RULE,TALENT_ITEMS,profitResult,weightText,yuan} from '../lib/quarter-items.mjs';
import {numeric} from './review-parts';
import {RedLineList} from './quarter-score';
type Any=any;
// 目标可以先录入，实际达成等财务结账后再补；得分由系统按完成率计算。
function ProfitForm({quarter,profit,locked,onAction,busy}:Any){
 const [target,T]=useState<Any>(profit?.target??''),[actual,A]=useState<Any>(profit?.actual??''),[note,N]=useState(profit?.note||''),r=profitResult(numeric(target),numeric(actual));
 const same=profit&&numeric(target)===(profit.target??'')&&numeric(actual)===(profit.actual??'')&&note.trim()===profit.note;
 return <form className="quarter-profit" onSubmit={e=>{e.preventDefault();onAction('setQuarterProfit',{quarter,target:Number(target),actual:actual===''?null:Number(actual),note,expected:profit?.at??null},false);}}>
  <label className="field">利润目标（元）<input aria-label="公司季度利润目标（元）" type="number" required min={0.01} step={0.01} disabled={locked} value={target} onChange={e=>T(e.target.value)}/></label><label className="field">实际达成（元）<input aria-label="公司季度利润实际达成（元）" type="number" step={0.01} disabled={locked} placeholder="财务结账后填写" value={actual} onChange={e=>A(e.target.value)}/></label><label className="field">说明（选填）<input aria-label="公司利润说明" maxLength={2000} disabled={locked} placeholder="例如：数据来源" value={note} onChange={e=>N(e.target.value)}/></label>
  <div className="profit-result" role="status"><span>完成率 <b>{r.rate===null?'—':r.rate+'%'}</b></span><span>得分 <b>{r.score===null?'—':r.score+' 分'}</b></span>{r.score===0&&<small>完成率低于60%，直接 0 分</small>}</div><button className={profit?'':'primary'} disabled={busy||locked||target===''||same}>{profit?'更新':'保存'}</button></form>;
}
// 管理员页面：录入公司季度利润目标和实际达成，查看季度考核各板块标准。评分和发布都在考评表中完成。
export function QuarterReview({data,onAction,busy}:Any){
 const d=data.quarter,[quarter,Q]=useState<string>('');if(!d?.quarters)return null;
 const row=d.quarters.find((q:Any)=>q.quarter===quarter)||d.quarters[0];
 return <div className="quarter-review">
  <div className="quarter-top"><label className="field">考核季度<select aria-label="考核季度" value={row.quarter} onChange={e=>Q(e.target.value)}>{d.quarters.map((q:Any)=><option key={q.quarter} value={q.quarter}>{quarterLabel(q.quarter)}（{quarterMonths(q.quarter).map((m:string)=>Number(m.slice(5))).join('、')}月）</option>)}</select></label><p>季度考核在每季度最后一个月进行，替代当月的月度考核。考核人员由HRBP在“考核人员维护”中设置，评分和发布与月度考核在同一处完成。</p></div>
  <section className="panel"><div className="panel-heading"><h3>公司季度利润 <span>{row.people} 人参加 · 已发布 {row.published} 人</span></h3><span className={'badge '+(row.profit?.score!=null?'accepted':'submitted')}><i/>{row.profit?.score!=null?'得分 '+row.profit.score+' 分':row.profit?'待录入实际达成':'待录入'}</span></div><div className="setting-bottom"><p>全体参加季度考核的人员使用同一得分。{PROFIT_RULE}{row.published>0&&'本季度已有结果发布，不能再改。'}</p><ProfitForm key={row.quarter+(row.profit?.at||'')} quarter={row.quarter} profit={row.profit} locked={row.published>0} onAction={onAction} busy={busy}/></div></section>
  <section className="panel"><div className="panel-heading"><h3>人才建设评分标准</h3></div><div className="table-scroll"><table className="people-table"><thead><tr><th>考核维度</th><th>占比</th><th>评分标准</th></tr></thead><tbody>{TALENT_ITEMS.map((i:Any)=><tr key={i.key}><td><b>{i.name}</b></td><td>{weightText(i)}</td><td>{i.standard}</td></tr>)}</tbody></table></div><div className="setting-bottom">{data.adjustRules&&<RedLineList rules={data.adjustRules.rules}/>}</div></section>
  <section className="panel"><div className="panel-heading"><h3>计分规则</h3></div><div className="table-scroll"><table className="people-table"><thead><tr><th>考核项目</th><th>权重</th><th>谁来评</th></tr></thead><tbody>{QUARTER_ITEMS.map((i:Any)=><tr key={i.key}><td><b>{i.name}</b></td><td>{i.weight}%</td><td>{i.by}</td></tr>)}</tbody></table></div><div className="setting-bottom"><p className="subtle">总分 = 各项得分（10分制）× 权重之和 × 10，再加减HRBP填写的加减分。{QUARTER_BANDS}。</p></div></section>
 </div>;
}
