'use client';
import React from 'react';
import {ChevronDown} from 'lucide-react';
import {guideRule} from '../lib/cycle-rule.mjs';
import {performanceGuide} from '../lib/performance-guide.mjs';
import {RedLineList} from './quarter-score';
type Any=any;
const Part=({title,note,open,children}:Any)=><details className="guide-part" open={open}><summary><b>{title}</b><span>{note}</span><ChevronDown size={16}/></summary><div className="guide-body">{children}</div></details>;
const Pairs=({rows}:Any)=><dl className="guide-pairs">{rows.map(([k,v]:Any)=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
const Points=({items}:Any)=><ul className="guide-points">{items.map((x:string)=><li key={x}>{x}</li>)}</ul>;
// 绩效管理说明：全公司统一的考核流程和规则，只读；占比、等级、加减分取自正在使用的规则。
export function PerformanceGuide({data}:Any){
 const rule:Any=guideRule(data.cycles,data.rules),rules=data.adjustRules?.rules,g:Any=performanceGuide({rule,adjust:rules});
 return <section className="panel perf-guide" aria-label="绩效管理说明">
  <Part title="考核流程" note="从发起到发布，共6步" open><ol className="guide-flow">{g.flow.map(([t,d,where]:Any,n:number)=><li key={t}><i>{n+1}</i><b>{t}</b><p>{d}</p><small>{where}</small></li>)}</ol></Part>
  <Part title="考核周期" note="月度、季度、转正"><Pairs rows={g.cycles}/></Part>
  <Part title="考核维度与占比" note="总分100分，按考核类型合成"><div className="table-scroll"><table className="people-table guide-table"><thead><tr><th>考核维度</th><th>月度 / 转正</th><th>不配置跨部门时</th><th>季度</th><th>评分人</th></tr></thead><tbody>{g.dimensions.map((d:Any)=><tr key={d.key}><th scope="row">{d.name}</th><td data-label="月度 / 转正">{d.monthly}</td><td data-label="不配置跨部门时">{d.noCross}</td><td data-label="季度">{d.quarter}</td><td data-label="评分人">{d.by}</td></tr>)}</tbody></table></div><p className="guide-tip">月度、转正考核的占比从2026年12月起执行，之前月份按原占比计算。产线员工只考核工作任务，占100%。</p></Part>
  <Part title="评分方法" note="10分制，9分及以上或小于7.5分要写说明"><Points items={g.scoring}/><div className="guide-levels"><em>工作任务评分等级</em>{g.levels.map(([range,name]:Any)=><span key={name}><b>{name}</b>{range}</span>)}</div><p className="guide-tip">每一项的详细标准，在评分框上可以直接查看。</p></Part>
  <Part title="加分与减分" note="在绩效总分基础上加减"><Points items={g.adjustNotes}/>{g.adjust.filter((r:Any)=>r.only!=='quarter').map((r:Any)=><div className="guide-rule" key={r.id}><h5>{r.kind==='plus'?'加分':'减分'} · {r.name}</h5><p>{r.text}</p></div>)}<RedLineList rules={g.adjust}/></Part>
  <Part title="绩效归档规则" note="按员工类型和考核类型定级"><div className="guide-grades">{g.grades.map((x:Any)=><section key={x.title}><h5>{x.title}</h5><p>{x.basis}</p><ul>{x.bands.map((b:Any)=><li key={b.label}><b>{b.label}</b><span>{b.range}</span></li>)}</ul>{x.notes.map((n:string)=><small key={n}>{n}</small>)}</section>)}</div></Part>
  <Part title="各角色做什么" note="在哪里操作、能看到什么"><Pairs rows={g.roles}/></Part>
 </section>;
}
