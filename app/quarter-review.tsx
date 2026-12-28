'use client';
import React,{useState} from 'react';
import {quarterLabel,quarterMonths} from '../lib/assess-kind.mjs';
import {PROFIT_RULE,profitResult} from '../lib/quarter-items.mjs';
import {numeric} from './review-parts';
type Any=any;
// 目标可以先录入，实际达成等财务结账后再补；得分由系统按完成率计算。
function ProfitForm({quarter,profit,locked,onAction,busy}:Any){
 const [target,T]=useState<Any>(profit?.target??''),[actual,A]=useState<Any>(profit?.actual??''),[note,N]=useState(profit?.note||''),r=profitResult(numeric(target),numeric(actual));
 const same=profit&&numeric(target)===(profit.target??'')&&numeric(actual)===(profit.actual??'')&&note.trim()===profit.note;
 return <form className="quarter-profit" onSubmit={e=>{e.preventDefault();onAction('setQuarterProfit',{quarter,target:Number(target),actual:actual===''?null:Number(actual),note,expected:profit?.at??null},false);}}>
  <label className="field">利润目标（元）<input aria-label="公司季度利润目标（元）" type="number" required min={0.01} step={0.01} disabled={locked} value={target} onChange={e=>T(e.target.value)}/></label><label className="field">实际达成（元）<input aria-label="公司季度利润实际达成（元）" type="number" step={0.01} disabled={locked} placeholder="财务结账后填写" value={actual} onChange={e=>A(e.target.value)}/></label><label className="field">说明（选填）<input aria-label="公司利润说明" maxLength={2000} disabled={locked} placeholder="例如：数据来源" value={note} onChange={e=>N(e.target.value)}/></label>
  <div className="profit-result" role="status"><span>完成率 <b>{r.rate===null?'—':r.rate+'%'}</b></span><span>得分 <b>{r.score===null?'—':r.score+' 分'}</b></span>{r.score===0&&<small>完成率低于60%，直接 0 分</small>}</div><button className={profit?'':'primary'} disabled={busy||locked||target===''||same}>{profit?'更新':'保存'}</button></form>;
}
// 统一评分模板里的“公司季度利润”：HRBP和管理员可见，任何一人录入即可，录入利润目标和实际达成。待录入时默认展开。
export function QuarterProfit({data,onAction,busy}:Any){
 const d=data.quarter,[quarter,Q]=useState<string>('');if(!d?.quarters)return null;
 const row=d.quarters.find((q:Any)=>q.quarter===quarter)||d.quarters[0],done=row.profit?.score!=null;
 return <details className="form-template" open={d.pending>0||undefined}><summary>季度考核 · 公司季度利润录入 <span className={'badge '+(done?'accepted':'submitted')}><i/>{done?'得分 '+row.profit.score+' 分':row.profit?'待录入实际达成':'待录入'}</span></summary>
  <div className="quarter-top"><label className="field">考核季度<select aria-label="考核季度" value={row.quarter} onChange={e=>Q(e.target.value)}>{d.quarters.map((q:Any)=><option key={q.quarter} value={q.quarter}>{quarterLabel(q.quarter)}（{quarterMonths(q.quarter).map((m:string)=>Number(m.slice(5))).join('、')}月）</option>)}</select></label><p>{row.people} 人参加，已发布 {row.published} 人，全体使用同一得分，任何一名HRBP录入一次即可。{PROFIT_RULE}{row.published>0&&'本季度已有结果发布，不能再改。'}</p></div>
  {row.profit&&<p className="subtle profit-by">{row.profit.actorName||'—'} 于 {new Date(row.profit.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})} 录入{row.profit.target==null&&'得分；补填利润目标和实际达成后，按完成率重新计算'}。</p>}
  <ProfitForm key={row.quarter+(row.profit?.at||'')} quarter={row.quarter} profit={row.profit} locked={row.published>0} onAction={onAction} busy={busy}/></details>;
}
