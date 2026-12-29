import {qualitySelfReviewRequired,qualitySelfReviewComplete} from '../lib/quality-self-review.mjs';
import {workInputsDisabled} from '../lib/assessment-scope.mjs';
import {moduleEnabled,tasksOnly,allModulesDisabled} from '../lib/module-policy.mjs';
import React from 'react';
import {Check} from 'lucide-react';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {taskSelfComplete} from '../lib/task-self.mjs';
export function MonthlyRhythmSteps({a,tasks}:any){
 const submitted=a?.monthlySubmission?.status==='submitted',published=['published','archived'].includes(a?.status),filled=(workInputsDisabled(a)||(tasks.length>0&&tasks.every(taskSelfComplete)))&&(qualitySelfReviewRequired(a)?qualitySelfReviewComplete(a):FORM_TEMPLATE.quality.every((i:any)=>a?.qualityCases?.[i.key]?.trim()));
 const steps=[[!moduleEnabled(a,'quality')?'本月无需员工自评':'填写绩效表',!moduleEnabled(a,'quality')?tasksOnly(a)?'只考核工作任务，由直属上级填写并评分':'核心素质本月关闭，原填写记录保留':qualitySelfReviewRequired(a)?'填写自评分，按分数要求补充事项说明':'填写员工总结、自评和典型事例',!moduleEnabled(a,'quality')||filled||submitted||published],['月度评分',allModulesDisabled(a)?'本月全部项目关闭，无需评分':'相应评分人完成本月保留项目的评价',!!a?.preview?.ready||published],['发布与归档','核对结果，固定保存当月绩效',published]];
 return <div className="timeline">{steps.map(([title,desc,done],i)=><div className={'timeline-step '+(done?'complete':'')} key={String(title)}><span>{done?<Check size={12}/>:i+1}</span><div><b>{title}</b><p>{desc}</p></div></div>)}</div>;
}
