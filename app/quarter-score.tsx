'use client';
import React from 'react';
import {MANAGER_ITEMS} from '../lib/quarter-review.mjs';
type Any=any;
const HINT:Any={target:'季度指标、目标值和实际完成情况',values:'本季度的具体行为事例',talent:'团队培养、梯队建设、招聘与留任情况'};
// 上级季度评分的三项：下属绩效考评表和“季度考核”页面共用。
export function QuarterScoreFields({scores,notes,disabled,required=false,onChange}:Any){
 return <>{MANAGER_ITEMS.map((i:Any)=><div className="quarter-score-item" key={i.key}><label className="sheet-field"><span><b>{i.name}</b><small>权重 {i.weight}%</small></span><input aria-label={i.name+'评分'} type="number" required={required} min={0} max={10} step={0.1} disabled={disabled} value={scores[i.key]??''} onChange={e=>onChange({scores:{...scores,[i.key]:e.target.value===''?'':Number(e.target.value)},notes})}/></label><label className="sheet-field">评分依据<textarea aria-label={i.name+'评分依据'} required={required} maxLength={3000} disabled={disabled} placeholder={HINT[i.key]} value={notes[i.key]||''} onChange={e=>onChange({scores,notes:{...notes,[i.key]:e.target.value}})}/></label></div>)}</>;
}
