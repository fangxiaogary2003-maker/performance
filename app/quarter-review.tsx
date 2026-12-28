'use client';
import React,{useState} from 'react';
import {QUARTER_ITEMS,QUARTER_BANDS} from '../lib/quarter-review.mjs';
import {quarterLabel,quarterMonths} from '../lib/assess-kind.mjs';
type Any=any;
function ProfitForm({quarter,profit,locked,onAction,busy}:Any){
 const [score,S]=useState<Any>(profit?.score??''),[note,N]=useState(profit?.note||'');
 return <form className="quarter-profit" onSubmit={e=>{e.preventDefault();onAction('setQuarterProfit',{quarter,score:Number(score),note,expected:profit?.at??null},false);}}><label className="field">利润得分（0—10分）<input aria-label="公司季度利润得分" type="number" required min={0} max={10} step={0.1} disabled={locked} value={score} onChange={e=>S(e.target.value)}/></label><label className="field">得分依据<input aria-label="利润得分依据" required maxLength={2000} disabled={locked} placeholder="例如：季度利润目标、实际完成和完成率" value={note} onChange={e=>N(e.target.value)}/></label><button className={profit?'':'primary'} disabled={busy||locked||score===''||!note.trim()||(profit&&Number(score)===profit.score&&note.trim()===profit.note)}>{profit?'更新得分':'保存得分'}</button></form>;
}
function StandardsForm({standards,onAction,busy}:Any){
 const [profit,P]=useState(standards.profit),[talent,T]=useState(standards.talent);
 return <form onSubmit={e=>{e.preventDefault();onAction('setQuarterStandards',{profit,talent},false);}}><label className="field">公司季度利润评分标准<textarea required maxLength={2000} value={profit} onChange={e=>P(e.target.value)}/></label><label className="field">人才建设评分标准<textarea required maxLength={2000} value={talent} onChange={e=>T(e.target.value)}/></label><button className="primary" disabled={busy||!profit.trim()||!talent.trim()||(profit.trim()===standards.profit&&talent.trim()===standards.talent)}>保存标准</button></form>;
}
// 管理员页面：录入公司季度利润得分，维护利润和人才建设的统一评分标准。评分和发布都在考评表中完成。
export function QuarterReview({data,onAction,busy}:Any){
 const d=data.quarter,[quarter,Q]=useState<string>('');if(!d?.quarters)return null;
 const row=d.quarters.find((q:Any)=>q.quarter===quarter)||d.quarters[0];
 return <div className="quarter-review">
  <div className="quarter-top"><label className="field">考核季度<select aria-label="考核季度" value={row.quarter} onChange={e=>Q(e.target.value)}>{d.quarters.map((q:Any)=><option key={q.quarter} value={q.quarter}>{quarterLabel(q.quarter)}（{quarterMonths(q.quarter).map((m:string)=>Number(m.slice(5))).join('、')}月）</option>)}</select></label><p>季度考核在每季度最后一个月进行，替代当月的月度考核。考核人员由HRBP在“考核人员维护”中设置，评分和发布与月度考核在同一处完成。</p></div>
  <section className="panel"><div className="panel-heading"><h3>公司季度利润得分 <span>{row.people} 人参加 · 已发布 {row.published} 人</span></h3><span className={'badge '+(row.profit?'accepted':'submitted')}><i/>{row.profit?'已录入 '+row.profit.score+' 分':'待录入'}</span></div><div className="setting-bottom"><p>每季度录入一次，全体参加季度考核的人员使用同一得分。{row.published>0&&'本季度已有结果发布，得分不能再改。'}</p><ProfitForm key={row.quarter+(row.profit?.at||'')} quarter={row.quarter} profit={row.profit} locked={row.published>0} onAction={onAction} busy={busy}/></div></section>
  <section className="panel"><div className="panel-heading"><h3>统一评分标准</h3></div><div className="setting-bottom"><p>考评表和导出的考核表按这里的标准显示。</p><StandardsForm key={d.standards.profit+d.standards.talent} standards={d.standards} onAction={onAction} busy={busy}/></div></section>
  <section className="panel"><div className="panel-heading"><h3>计分规则</h3></div><div className="table-scroll"><table className="people-table"><thead><tr><th>考核项目</th><th>权重</th><th>谁来评</th></tr></thead><tbody>{QUARTER_ITEMS.map((i:Any)=><tr key={i.key}><td><b>{i.name}</b></td><td>{i.weight}%</td><td>{i.by}</td></tr>)}</tbody></table></div><div className="setting-bottom"><p className="subtle">总分 = 各项得分（10分制）× 权重之和 × 10，再加减HRBP填写的加减分。{QUARTER_BANDS}。</p></div></section>
 </div>;
}
