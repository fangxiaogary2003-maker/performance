'use client';
import React from 'react';
type Any=any;
// 季度考核的人才建设：直属上级评分，标准由管理员统一设置。
export function TalentFields({value,standard,disabled,onChange}:Any){
 return <div className="quarter-score-item"><p className="sheet-text">{standard}</p><label className="sheet-field"><span><b>人才建设评分（0—10分）</b><small>权重 10%</small></span><input aria-label="人才建设评分" type="number" min={0} max={10} step={0.1} disabled={disabled} value={value.score??''} onChange={e=>onChange({...value,score:e.target.value===''?'':Number(e.target.value)})}/></label><label className="sheet-field">评分依据<textarea aria-label="人才建设评分依据" maxLength={3000} disabled={disabled} placeholder="团队培养、梯队建设、招聘与留任情况" value={value.note||''} onChange={e=>onChange({...value,note:e.target.value})}/></label></div>;
}
