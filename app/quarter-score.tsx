'use client';
import React from 'react';
import {TALENT_ITEMS,PROFIT_RULE,combinedItem,qualityItems,crossItems,weightText,yuan} from '../lib/quarter-items.mjs';
import {RED_TITLE,redLines,redTouched} from '../lib/score-adjust.mjs';
import {isQuarter} from '../lib/assess-kind.mjs';
import {numeric} from './review-parts';
type Any=any;
const show=(v:Any)=>v==null||v===''?'未评':v;
export const talentFilled=(values:Any)=>TALENT_ITEMS.filter((i:Any)=>typeof values?.[i.key]==='number').length;
// 季度考核的人才建设三项：直属上级和HRBP分别评分。
export function TalentScores({a,who,value,disabled,hint,done,onChange}:Any){
 return <section className="sheet-section" id={'quarter-score-'+a.id} data-score="人才建设"><div className="sheet-section-title"><div><h4>3 人才建设 · 三项评分</h4><p>{hint}</p></div><span>{done?'已评分':'评分 '+talentFilled(value.values)+'/3'}</span></div>
  <div className="sheet-table-scroll"><table className="sheet-table quality-sheet-table talent-table"><thead><tr><th scope="col">考核维度与评分标准</th><th scope="col">{who}评分</th></tr></thead><tbody>{TALENT_ITEMS.map((i:Any)=><tr key={i.key}><th scope="row"><b>{i.name}</b><small>{weightText(i)}</small><p>{i.standard}</p></th><td data-label={who+'评分'}><label className="sheet-field">{i.name}{who}评分<input aria-label={i.name+who+'评分'} type="number" required placeholder="0-10" min={0} max={10} step={0.1} value={value.values?.[i.key]??''} disabled={disabled} onChange={e=>onChange({...value,values:{...value.values,[i.key]:numeric(e.target.value)}})}/></label></td></tr>)}</tbody></table></div>
  <label className="sheet-field sheet-overall-comment">人才建设评分说明<textarea aria-label="人才建设评分说明" required maxLength={3000} value={value.comment||''} disabled={disabled} placeholder="分工与匹配、骨干培养、低绩效处理的具体事实" onChange={e=>onChange({...value,comment:e.target.value})}/></label></section>;
}
// 公司利润：HRBP统一录入，考评表里只读。
export function ProfitTable({p}:Any){
 const d=p?.profitDetail;
 return <div className="table-scroll"><table className="people-table profit-table"><thead><tr><th>利润板块</th><th>利润目标（元）</th><th>实际达成（元）</th><th>完成率</th><th>得分</th></tr></thead><tbody><tr><td data-label="利润板块">公司</td><td data-label="利润目标（元）">{d?yuan(d.target):'未录入'}</td><td data-label="实际达成（元）">{typeof d?.actual==='number'?yuan(d.actual):'未录入'}</td><td data-label="完成率">{typeof d?.rate==='number'?d.rate+'%':'—'}</td><td data-label="得分"><b>{p?.profit??'—'}</b></td></tr></tbody></table></div>;
}
export const ProfitSection=({a}:Any)=>{const p=a.calculationSnapshot||a.preview;return <section className="sheet-section"><div className="sheet-section-title"><div><h4>4 公司利润（占总分 10%）</h4><p>由任一HRBP统一录入，全体相同，不用评分。{PROFIT_RULE}</p></div><span>{p?.profit==null?'待录入':p.profit+' / 10'}</span></div><ProfitTable p={p}/></section>;};
export function RedLineList({rules,a}:Any){
 const list=redLines(rules);
 return <div className="red-lines"><h5>{RED_TITLE}</h5>{list.map((r:Any)=><p key={r.id} className={'rule-text'+(a&&redTouched(a,r.id)?' is-hit':'')}>{r.text}{a&&redTouched(a,r.id)&&<em>已触碰</em>}</p>)}</div>;
}
// 评分结果里的分项明细：价值观、人才建设逐项综合得分，公司利润。
export function QuarterDetail({a}:Any){
 const p=a.calculationSnapshot||a.preview,q=a.qualityEvaluations||{},t=a.talentEvaluations||{};
 const table=(name:string,items:Any[],by:Any,self?:Any)=><table className="sheet-table sheet-score-records"><thead><tr><th>{name}</th>{self&&<th>员工自评（参考）</th>}<th>上级评分</th><th>HRBP评分</th><th>综合得分</th></tr></thead><tbody>{items.map((i:Any)=>{const m=by.manager?.values?.[i.key],h=by.hrbp?.values?.[i.key];return <tr key={i.key}><th scope="row">{i.name}<small>{weightText(i)}</small></th>{self&&<td>{show(self[i.key])}</td>}<td>{show(m)}</td><td>{show(h)}</td><td>{show(combinedItem(m,h,p?.weights))}</td></tr>;})}</tbody></table>;
 return <>{table('价值观',qualityItems(a),q,a.qualitySelfEvaluation?.values||{})}{table('人才建设',TALENT_ITEMS,t)}<h4>公司利润</h4><ProfitTable p={p}/></>;
}
// “我的绩效”里的跨部门评分维度和标准；只列标准，不出现评分人。
const bands=(text:string)=>text.split(';').map(s=>{const m=s.match(/^(.*)\(([^()]*)\)$/);return m?[m[2],m[1]]:['',s];});
export function CrossGuide({a}:Any){
 const items=crossItems(a);
 return <details className="sheet-summary cross-guide" open><summary>跨部门评分维度与标准<small>{items.length} 项，每项 0—10 分，{isQuarter(a)?'共占总分 10%':'共占工作事项 30%'}</small></summary><p className="subtle">由HRBP指定的跨部门同事按下面的标准评分，你不用填写。对照标准，可以提前了解协作方面的要求。</p>
  <div className="cross-guide-list">{items.map((i:Any)=><section key={i.key}><h5>{i.name}<small>{weightText(i)}</small></h5><dl>{bands(i.standard).map(([range,text]:Any)=><div key={range+text}><dt>{range} 分</dt><dd>{text}</dd></div>)}</dl></section>)}</div></details>;
}
// 员工填表时可查看的季度各板块标准。
export function QuarterGuide({rules}:Any){
 return <details className="sheet-summary"><summary>人才建设、公司利润标准和季度考核红线项</summary><table className="sheet-table sheet-score-records"><thead><tr><th>人才建设</th><th>评分标准</th></tr></thead><tbody>{TALENT_ITEMS.map((i:Any)=><tr key={i.key}><th scope="row">{i.name}<small>{weightText(i)}</small></th><td>{i.standard}</td></tr>)}</tbody></table><p><b>公司利润（占总分 10%）</b>：{PROFIT_RULE}</p><RedLineList rules={rules}/></details>;
}
