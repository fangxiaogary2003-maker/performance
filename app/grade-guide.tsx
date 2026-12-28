'use client';
import React from 'react';
import {gradeGuide} from '../lib/grade-guide.mjs';
// 我的绩效：绩效归档规则，按本人的员工类型显示；结果发布后标出本人所在的档位。
export function GradeGuide({data,a}:any){
 const cycle=data.cycles.find((c:any)=>c.id===a?.cycleId),rule=data.rules?.find((r:any)=>r.id===cycle?.ruleId)||null,g=gradeGuide(data.user,a||null,rule);
 return <section className="panel grade-guide" aria-label="绩效归档规则"><div className="grade-guide-head"><h3>绩效归档规则</h3><span className="grade-guide-type">{g.typeLabel}</span>{g.title!==g.typeLabel&&<span className="grade-guide-type">{g.title}</span>}<p>{g.basis}</p></div>
  <ol className="grade-guide-bands">{g.bands.map((b:any)=>{const mine=!!g.grade&&g.grade===b.label;return <li key={b.label} className={mine?'is-mine':''} aria-current={mine?'true':undefined}><b>{b.label}</b><span>{b.range}</span>{mine&&<small>本期等级</small>}</li>;})}</ol>
  <ul className="grade-guide-notes">{g.notes.map((n:string)=><li key={n}>{n}</li>)}</ul></section>;
}
