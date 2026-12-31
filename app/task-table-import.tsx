'use client';
import React,{useMemo,useState} from 'react';
import {Table2,X,RefreshCw,Unlink} from 'lucide-react';
import {appPath,workspaceHeaders} from '../lib/app-path.mjs';
import {okrImportForms} from '../lib/hrbp-okr-import.mjs';
import {workSheetForms,parseWorkSheetTable,matchWorkSheets,rowFilled,rowHasScore,rowsType,WORK_SHEET_FROM} from '../lib/work-sheet.mjs';
import {SCORE_SCALES,scoreRows,scaleUnclear} from '../lib/task-score-table.mjs';
type Any=any;
// 单个员工的工作任务：粘贴飞书多维表格链接 → 读取 → 核对 → 导入。表格里的其他人不会带入。
export function TaskTableImportButton({data,a,onAction,busy}:Any){
 const [open,O]=useState(false),cycleId=a.cycleId,mine=(l:Any[])=>l.filter((x:Any)=>x.id===a.id);
 const forms=useMemo(()=>mine(workSheetForms(data,data.user,cycleId)),[data,a]),any=useMemo(()=>forms.length||mine(okrImportForms(data,data.user,cycleId)).length,[data,a,forms]);
 if(!any||a.externalOkr)return null;
 return <><button onClick={()=>O(true)}><Table2 size={14}/>从多维表格导入</button>{open&&<Dialog data={data} a={a} cycleId={cycleId} forms={forms} onAction={onAction} busy={busy} onClose={()=>O(false)}/>}</>;
}
function Dialog({data,a,cycleId,forms,onAction,busy,onClose}:Any){
 const month=data.cycles.find((c:Any)=>c.id===cycleId)?.month||'',[link,L]=useState(''),[found,R]=useState<Any>(null),[error,E]=useState(''),[done,D]=useState(''),[loading,B]=useState(false),[scale,S]=useState(''),[sure,Y]=useState(false),[keep,K]=useState(true);
 const unclear=found?.mode==='score'&&scaleUnclear(found.rows.filter((r:Any)=>r.id===a.id)),needScale=unclear&&!scale;
 const rows=useMemo(()=>found?.mode==='score'?scoreRows(found.rows,scale||'100').filter((r:Any)=>r.id===a.id):[],[found,scale,a]);
 const sheet=useMemo(()=>{if(found?.mode!=='sheet')return {groups:[] as Any[],error:''};try{return {groups:(matchWorkSheets(parseWorkSheetTable(found.table,{plan:true}),forms) as Any[]).filter(g=>g.form?.id===a.id),error:''};}catch(e:Any){return {groups:[] as Any[],error:e.message};}},[found,forms]);
 const items:Any[]=found?.mode==='sheet'?sheet.groups:rows,isBad=(x:Any)=>found?.mode==='sheet'?x.problems.length>0:!!x.problem&&!x.skip,ok=items.filter(x=>!x.skip&&!isBad(x)),bad=items.filter(isBad),skipped=items.filter(x=>x.skip);
 const ready=ok.length>0&&!needScale&&(found?.hasMonth||sure);
 async function read(e?:React.FormEvent){e?.preventDefault();if(loading||!link.trim())return;B(true);E('');D('');R(null);S('');Y(false);
  try{const r=await fetch(appPath('/api/task-table/preview'),{method:'POST',headers:workspaceHeaders(data.user.id),body:JSON.stringify({cycleId,assessmentId:a.id,link})}),x:Any=await r.json();if(!r.ok)throw Error(x.error||'读取失败，请稍后重试');if(x.mode==='linked'){D(x.message);return;}R(x);}
  catch(e:Any){E(e.message||'读取失败，请稍后重试');}finally{B(false);}}
 async function confirm(){
  if(!ready)return;const isSheet=found.mode==='sheet',replaced=ok.filter((x:Any)=>isSheet?x.form.hasSheet||x.form.direct!=null:x.previous!=null).length;
  if(!window.confirm(`确认导入${a.employeeName} ${month} 的${isSheet?'工作任务考核表':'工作任务得分'}？${replaced?'\n已有的记录将按新数据计算（原记录保留在历史中）。':''}`))return;
  const linked=keep&&found.hasMonth&&!data.pilot?{keepLink:true,scale:scale||'100'}:{};
  const saved=isSheet?await onAction('importWorkSheets',{cycleId,from:'bitable',link:link.trim(),...linked,items:ok.map((g:Any)=>({id:g.form.id,version:g.form.version,rows:g.rows}))},false):await onAction('importHrbpOkr',{cycleId,from:'bitable',link:link.trim(),...linked,items:ok.map((r:Any)=>({id:r.id,score:r.score,comment:r.comment}))},false);
  if(saved){D(`已导入${a.employeeName}的${isSheet?'工作任务考核表':'工作任务得分'}。${linked.keepLink?'已开启联动，表格更新后约15分钟内自动同步。':''}`);R(null);}
 }
 const notes=found?[found.otherMonth>0&&`${found.otherMonth} 行是其他月份`,found.badMonth>0&&`${found.badMonth} 行没有填写月份或看不出年份（请写成 ${month}）`].filter(Boolean):[];
 return <div className="overlay modal-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}><section className="modal okr-import" role="dialog" aria-modal="true" aria-label="从飞书多维表格导入工作任务得分"><div className="drawer-top"><h3><Table2 size={16}/> 从飞书多维表格导入 <span>{a.employeeName} · {month}</span></h3><button className="icon-button" aria-label="关闭" onClick={onClose}><X/></button></div>
  <div className="modal-content">{done&&<p className="notice-inline" role="status">{done}</p>}
   <form className="task-table-link" onSubmit={read}><label className="sheet-field">多维表格链接<input aria-label="多维表格链接" type="url" value={link} disabled={loading} placeholder="https://…feishu.cn/base/…?table=tbl…" onChange={e=>{L(e.target.value);R(null);E('');D('');}}/></label><button className="primary" disabled={loading||!link.trim()}>{loading?'正在读取…':'读取表格'}</button></form>
   <details className="hint" open={!found&&!done||undefined}><summary>表格要求</summary><div><ul className="missing-list">
    <li><b>飞书绩效总分看板</b>在“考评表维护”查看关联状态。已关联的员工按月自动同步，无需粘贴任务明细链接。</li>
    <li><b>每人一行总分</b>（只读取{a.employeeName}这一行）：需要“员工”（或“姓名”）、“工作任务得分”、“考核月份”三列，“评分说明”选填。</li>
    {month>=WORK_SHEET_FROM&&<li><b>每行一项任务（OKR）或一项指标（KPI）</b>：列名与对应的模板一致，另加“员工”和“考核月份”列。OKR必需：任务事项、权重、交付标准要求、交付时效要求；KPI必需：考核指标、权重、季度目标（或月度目标）、交付标准要求、交付时间要求、评分标准；产线员工必需：考核项目、指标定义、目标、权重。其余列没有时由员工和上级在系统里填写。表里多出来的列会自动带入，排在考核表最后。</li>}
    <li>第一次使用前，请表格管理员在多维表格右上角“…”→“更多”→“添加文档应用”中加入绩效系统应用，给“可阅读”权限。</li>
    <li>系统只读取，不会改动原表。开启联动后，原表更新会在约15分钟内自动同步；在系统里改过的、上级已评分或已发布的不再覆盖。</li></ul></div></details>
   {(error||sheet.error)&&<p className="notice-inline is-error" role="alert">{error||sheet.error}</p>}
   {found&&!sheet.error&&<div className="okr-import-preview">
    <p>{ok.length?<>已读取<b className="ok">{a.employeeName}</b>的数据，请核对后导入。</>:bad.length?<b className="warn">{a.employeeName}的数据有问题，不能导入。</b>:skipped.length?<b className="warn">表里{a.employeeName}还没有填分数。</b>:<b className="warn">表里没有找到{a.employeeName} {month} 的数据，请核对姓名和考核月份。</b>}{!items.length&&notes.length>0&&<>整张表里另有 {notes.join('；')}，未读取。</>}</p>
    {found.extra?.length>0&&<p>表里多出的列会排在考核表最后：{found.extra.join('、')}。</p>}{found.extraLeft?.length>0&&<p>以下列不会带入（涉及薪酬、证件等个人信息，或超过30列）：{found.extraLeft.join('、')}。</p>}
    {!items.length&&found.filtered&&<p>链接带有视图，只读取了该视图筛选后的数据。</p>}
    {unclear&&<label className="sheet-field task-table-check">表里的分数都不超过10，请选择计分方式<select aria-label="计分方式" value={scale} onChange={e=>S(e.target.value)}><option value="">请选择</option>{SCORE_SCALES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
    {!found.hasMonth&&ok.length>0&&<label className="check task-table-check"><input type="checkbox" checked={sure} onChange={e=>Y(e.target.checked)}/>表里没有月份列，我确认这些是 {month} 的数据</label>}
    {ok.length>0&&!data.pilot&&(found.hasMonth?<label className="check task-table-check"><input type="checkbox" checked={keep} onChange={e=>K(e.target.checked)}/>保持联动：表格更新后自动同步{a.employeeName}的数据</label>:<p>表里没有“考核月份”列，只能导入一次，不能联动。</p>)}
    {items.length>0&&<div className="table-scroll"><table className="people-table">{found.mode==='sheet'?<><thead><tr><th>员工</th><th>任务</th><th>结果</th></tr></thead><tbody>{items.map(g=><tr key={g.lines[0]} className={isBad(g)?'is-bad':''}><td><b>{g.name}</b>{g.form&&<small>{g.form.department}</small>}</td><td>{rowsType(g.rows)==='production'?'考核项目':rowsType(g.rows)==='kpi'?'KPI':'OKR'} {g.rows.length} 项</td><td>{isBad(g)?<><span className="badge returned"><i/>不能导入</span><small>{g.problems.slice(0,3).join('；')}{g.problems.length>3?'；等 '+g.problems.length+' 处':''}</small></>:<span className="badge accepted"><i/>{rowHasScore(g.rows[0])?'含上级评分':!g.rows.every(rowFilled)?'任务已设，待员工填写':g.form.hasSheet?'将替换现有考核表':g.form.direct!=null?'将替换已录入的分数':'待上级评分'}</span>}</td></tr>)}</tbody></>
     :<><thead><tr><th>员工</th><th>原分数</th><th>表中分数</th><th>导入分数（百分制）</th><th>评分说明</th><th>结果</th></tr></thead><tbody>{items.filter(r=>!r.skip).map(r=><tr key={r.line} className={isBad(r)?'is-bad':''}><td><b>{r.name}</b>{r.department&&<small>{r.department}</small>}</td><td>{r.previous??'—'}</td><td>{r.raw||'—'}</td><td>{needScale||r.problem?'—':r.score}</td><td><small>{r.comment}</small></td><td>{r.problem?<span className="badge returned"><i/>{r.problem}</span>:<span className="badge accepted"><i/>{r.previous!=null?'将替换原分数':'可导入'}</span>}</td></tr>)}</tbody></>}</table></div>}
   </div>}
  </div><div className="modal-footer"><button onClick={onClose}>{done?'完成':'取消'}</button><button className="primary" disabled={busy||loading||!ready} onClick={confirm}>导入</button></div></section></div>;
}
const when=(v:string)=>v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
// 已开启的多维表格联动。a：只显示并停止这一位员工的联动。
export function TaskTableLinks({data,cycleId,a,onAction,busy}:Any){
 const links=(data.taskLinks||[]).filter((l:Any)=>l.cycleId===cycleId&&(!a||l.formIds.includes(a.id)));if(!links.length)return null;
 return <div className="task-links">{links.map((l:Any)=><div key={l.id} className="task-link"><div><b><Table2 size={14}/>{l.mode==='sheet'?'工作任务考核表':'工作任务得分'} · 已联动{a?'':' '+l.count+' 人'}</b><small>{l.mine?'':l.ownerName+' 设置 · '}最近更新 {when(l.updatedAt)} · <a href={l.link} target="_blank" rel="noreferrer">打开多维表格</a></small>
  {l.error&&<small className="warn-text">{l.error}</small>}{l.problems?.map((p:string)=><small className="warn-text" key={p}>{p}</small>)}</div>
  <div className="button-row"><button disabled={busy} onClick={()=>onAction('task-table/sync',{id:l.id},false)}><RefreshCw size={13}/>立即同步</button><button disabled={busy} onClick={()=>{if(window.confirm('停止联动？已同步的内容保留，之后表格再更新不会同步。'))onAction('removeTaskLink',{id:l.id,...(a?{formId:a.id}:{})},false);}}><Unlink size={13}/>{a?'停止联动':'全部停止联动'}</button></div></div>)}</div>;
}
