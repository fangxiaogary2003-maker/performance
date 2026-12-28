'use client';
import React from 'react';
import {periodLabel,periodDescription} from '../lib/assessment-period.mjs';
export function CyclePeriodSettings({data,cycleId,onAction,busy}:any){const c=data.cycles.find((c:any)=>c.id===cycleId);if(!c)return null;return <section className="panel"><div className="panel-heading"><h3>工作月份与催办</h3></div><div className="setting-bottom"><b>{periodLabel(c.month)}</b><p>{periodDescription(c.month)} 当前截止日期：{c.due}。</p><p>当期自动催办：{c.remindersEnabled===false?'未开启。新补建月份先核对人员安排，再开启催办。':'已开启，按公司日历提醒未完成事项。'}</p><button disabled={busy} onClick={()=>onAction('setCycleReminders',{cycleId,enabled:c.remindersEnabled===false},false)}>{c.remindersEnabled===false?'开启本期催办':'暂停本期催办'}</button></div></section>;}
