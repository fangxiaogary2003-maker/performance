import React from 'react';
import {cycleLabel,visibleCycles} from '../lib/assessment-period.mjs';
import {cycleStats,cycleFinished} from '../lib/cycle-finish.mjs';
type Any=any;
// 各考核周期的状态：管理员可以把不再维护的周期标记为考核完毕，标记后各维护页不再出现。
export function CycleStatus({data,onAction,busy}:Any){
 const admin=data.user.roles.includes('admin'),list=visibleCycles(data.cycles,'');if(!list.length||!data.launch)return null;
 function mark(c:Any,on:boolean){const x=cycleStats(data,c.id);
  if(!window.confirm(on?`标记“${cycleLabel(c)}”考核完毕？\n${x.open?`还有 ${x.open} 人的结果没有发布。\n`:''}标记后，这个周期不再出现在考核人员维护、跨部门评分人指定、考评表维护里。已有数据和评分都保留，随时可以重新打开。`:`重新打开“${cycleLabel(c)}”？重新打开后，可以继续维护这个周期。`))return;
  onAction('setCycleFinished',{cycleId:c.id,on},false);}
 return <section className="panel"><div className="panel-heading"><h3>考核周期状态 <span>考核完毕的不再出现在维护页面</span></h3></div><div className="table-scroll"><table className="people-table cycle-status"><thead><tr>{['考核周期','参加人数','结果已发布','状态',...(admin?['操作']:[])].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{list.map((c:Any)=>{const x=cycleStats(data,c.id),done=cycleFinished(data,c);return <tr key={c.id}><td><b>{cycleLabel(c)}</b></td><td>{x.total||'—'}</td><td>{x.done||'—'}</td><td><span className={'badge '+(done?'accepted':'submitted')}><i/>{done?'考核完毕':'进行中'}</span>{c.finished?<small>{c.finished.byName} 标记 · {new Date(c.finished.at).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})}</small>:done?<small>结果已全部发布</small>:x.open>0&&<small>还有 {x.open} 人未发布</small>}</td>{admin&&<td>{c.finished?<button type="button" disabled={busy} onClick={()=>mark(c,false)}>重新打开</button>:done?'—':<button type="button" disabled={busy} onClick={()=>mark(c,true)}>标记考核完毕</button>}</td>}</tr>;})}</tbody></table></div></section>;
}
