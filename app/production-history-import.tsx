'use client';
import React,{useState} from 'react';
import {Upload,Download,Factory} from 'lucide-react';
import {productionTemplateRows,matchHistoryRows,prepareSingleEntry,productionGrade} from '../lib/history-import.mjs';
import {parseTableText} from '../lib/hrbp-okr-import.mjs';
import {readFirstSheet,decodeText} from '../lib/xlsx-read.mjs';
import {sheetsWorkbookBytes,download} from '../lib/exports.mjs';
import {Hint} from './hint';
import {KIND_LABELS} from '../lib/assess-kind.mjs';
// 产线员工绩效导入：每行一个员工一个月份，只有总分；等级按产线标准自动判定，导入后在绩效报告“产线员工”中查看。
export const PRODUCTION_EMPTY={personId:'',kind:'monthly',month:'',total:'',note:'',category:'production'};
const monthLabel=(m:string)=>m?`${m.slice(0,4)}年${Number(m.slice(5))}月`:'—';
export function ProductionHistoryImport({data,people,checkState,today,onAction,busy,entry,setEntry}:any){
 const [table,TB]=useState<any[][]|null>(null),[removed,RM]=useState<number[]>([]),[paste,P]=useState(''),[error,E]=useState(''),[fileName,F]=useState(''),[done,D]=useState('');
 const [who,W]=useState(''),[err,ER]=useState('');
 const rows:any[]|null=table?(matchHistoryRows as any)(table,people,{s:checkState,today,removed,kind:'production'}):null,R=(x:any[][]|null)=>{TB(x);RM([]);};
 const checked=rows||[],okRows=checked.filter(r=>!r.problem),badRows=checked.filter(r=>r.problem&&!r.skip),skipped=checked.filter(r=>r.skip);
 const marked=people.filter((p:any)=>p.active&&p.category==='production').length;
 function template(){download(sheetsWorkbookBytes([['产线员工绩效导入',productionTemplateRows(people)]]),'产线员工绩效导入模板.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');}
 async function file(f:File){E('');D('');F(f.name);try{R(/\.xlsx$/i.test(f.name)?await readFirstSheet(await f.arrayBuffer()):parseTableText(decodeText(await f.arrayBuffer())));}catch(e:any){R(null);E(e.message||'无法读取文件，请使用导入模板（.xlsx）或 CSV');}}
 async function confirm(){
  if(!okRows.length)return;const replaced=okRows.filter(r=>r.previous!=null).length;
  if(!window.confirm(`确认导入 ${okRows.length} 条产线员工绩效？${replaced?`\n其中 ${replaced} 条同一员工同一月份已导入过，将被新数据替换（旧数据保留在记录中）。`:''}${badRows.length?`\n有问题的 ${badRows.length} 行不会导入。`:''}`))return;
  if(await onAction('importHistoryScores',{items:okRows.map(r=>({personId:r.personId,month:r.month,kind:r.kind,type:'production',scores:r.scores,note:r.note,category:'production'}))},false)){D(`已导入 ${okRows.length} 条产线员工绩效，可在“绩效报告 → 产线员工”中查看。`);R(null);P('');F('');}
 }
 // 单条录入
 const set=(k:string,v:string)=>{setEntry({...entry,[k]:v,category:'production'});ER('');D('');};
 const q=who.trim().toLowerCase(),options=people.filter((p:any)=>p.id===entry.personId||(!q?p.category==='production'||!marked:(p.name+' '+p.department).toLowerCase().includes(q)));
 const ready:any=prepareSingleEntry({...entry,category:'production'},people,{s:checkState,today});
 async function saveOne(){const r:any=prepareSingleEntry({...entry,category:'production'},people,{s:checkState,today});if(r.problem){ER(r.problem);return;}
  if(r.previous!=null&&!window.confirm(`${r.person.name} ${r.item.month} 已导入过（总分 ${r.previous}），确认用新数据替换？旧数据会保留在记录中。`))return;
  if(await onAction('importHistoryScores',{items:[r.item]},false)){D(`已保存：${r.person.name} ${monthLabel(r.item.month)} 总分 ${r.item.scores.total}，${r.grade}。`);setEntry({...PRODUCTION_EMPTY});W('');}}
 return <section className="panel history-import production-import" id="production-import">
  <div className="panel-head"><h3><Factory size={16}/> 产线员工绩效导入</h3><Hint>产线员工只有总分。每行一个员工一个月份，填写考核月份和总分即可；等级按产线标准自动判定：98分及以上优秀，95分及以上良好，90分及以上合格，90分以下不合格。导入后在“绩效报告”切换到“产线员工”查看，不计入职员报告和高绩效名单。月份规则与上方历史绩效导入相同。</Hint></div>
  {done&&<p className="notice-inline" role="status">{done}</p>}
  <ol className="okr-import-steps">
   <li><b>下载模板</b>：已列出已标记为产线员工的 {marked} 名在职员工（在“人员管理”中设置员工类型）；未标记的可自行补行，填写姓名或员工ID。考核周期默认为月度考核，转正考核请改为“转正考核”。<button type="button" onClick={template}><Download size={14}/>下载产线导入模板（Excel）</button></li>
   <li><b>填写</b>：考核月份（如 2026-05）、总分（0—150）必填，备注选填。同一员工多个月份请复制多行。</li>
   <li><b>上传</b>填好的文件，或从 Excel / 飞书表格复制含表头的区域粘贴到下方。
    <div className="okr-import-input"><label className="okr-file"><input type="file" accept=".xlsx,.csv,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)file(f);e.target.value='';}}/><Upload size={14}/>{fileName||'选择文件（.xlsx / .csv）'}</label>
     <textarea placeholder={'或粘贴，例如：\n姓名\t考核月份\t总分\n张三\t2026-05\t96'} value={paste} onChange={e=>P(e.target.value)}/><button type="button" disabled={!paste.trim()} onClick={()=>{E('');D('');F('');R(parseTableText(paste));}}>识别粘贴内容</button></div></li>
  </ol>
  {error&&<p className="notice-inline" role="alert">{error}</p>}
  {rows&&<div className="okr-import-preview"><p><b className="ok">{okRows.length}</b> 条可导入{badRows.length>0&&<>，<b className="warn">{badRows.length}</b> 行有问题不会导入</>}{skipped.length>0&&<>，{skipped.length} 行未填写已跳过</>}{removed.length>0&&<>，已删除 {removed.length} 行 <button type="button" className="text-button" onClick={()=>RM([])}>恢复已删除的行</button></>}。数据不对的行可点该行的“删除”。</p>
   <div className="table-scroll"><table className="people-table"><thead><tr><th>行</th><th>员工</th><th>月份</th><th>总分</th><th>等级（自动）</th><th>结果</th><th></th></tr></thead>
    <tbody>{checked.filter(r=>!r.skip).map(r=><tr key={r.line} className={r.problem?'is-bad':''}><td>{r.line}</td><td><b>{r.name||'—'}</b>{r.department&&<small>{r.department}</small>}{r.personId&&people.find((p:any)=>p.id===r.personId)?.category!=='production'&&<small className="warn-text">人员管理中未标记为产线员工</small>}</td><td>{r.month||'—'}{r.kind&&r.kind!=='monthly'&&<small>{(KIND_LABELS as any)[r.kind]}</small>}</td><td>{r.scores?r.scores.total:r.input||'—'}</td><td>{r.scores?r.grade:'—'}</td>
     <td>{r.problem?<span className="badge returned"><i/>{r.problem}</span>:<span className="badge accepted"><i/>{r.previous!=null?'将替换已导入的 '+r.previous+' 分':'可导入'}</span>}</td><td><button type="button" className="text-button" aria-label={'删除第 '+r.line+' 行'} onClick={()=>RM([...removed,r.line])}>删除</button></td></tr>)}</tbody></table></div>
   <div className="modal-footer"><button onClick={()=>{R(null);F('');}}>取消</button><button className="primary" disabled={busy||!okRows.length} onClick={confirm}>导入 {okRows.length} 条产线员工绩效</button></div></div>}
  <div className="production-single"><h4>单条录入</h4>
   <div className="history-single-grid">
    <label className="field">员工<span className="history-who"><input placeholder="搜索姓名或部门" value={who} onChange={e=>W(e.target.value)}/>
     <select aria-label="选择产线员工" value={entry.personId} onChange={e=>set('personId',e.target.value)}><option value="">{marked&&!q?'请选择产线员工（搜索可找其他人员）':'请选择员工'}</option>{options.map((p:any)=><option key={p.id} value={p.id}>{p.name} · {p.department||'未设置部门'}{p.active?'':'（已停用）'}</option>)}</select></span></label>
    <label className="field">考核周期<select aria-label="产线考核周期" value={entry.kind} onChange={e=>set('kind',e.target.value)}>{['monthly','regular'].map(k=><option key={k} value={k}>{(KIND_LABELS as any)[k]}</option>)}</select></label>
    <label className="field">考核月份<input type="month" aria-label="产线考核月份" value={entry.month} max={today.slice(0,7)} onChange={e=>set('month',e.target.value)}/></label>
    <label className="field">总分（必填）<input inputMode="decimal" aria-label="产线总分" value={entry.total} onChange={e=>set('total',e.target.value)}/></label>
    <label className="field">等级（自动）<input aria-label="产线等级" readOnly value={ready.grade||(entry.total&&!isNaN(Number(entry.total))?productionGrade(Number(entry.total)):'')}/></label>
    <label className="field half">备注（选填）<input aria-label="产线备注" maxLength={500} value={entry.note} onChange={e=>set('note',e.target.value)}/></label>
   </div>
   {err&&<p className="notice-inline" role="alert">{err}</p>}
   <div className="modal-footer"><span className="subtle">{entry.personId&&entry.month&&entry.total?(ready.problem?<span className="badge returned"><i/>{ready.problem}</span>:ready.previous!=null?<span className="badge planned"><i/>已导入过（总分 {ready.previous}），保存后替换</span>:<span className="badge accepted"><i/>可保存</span>):'选择员工、月份并填写总分后保存。'}</span>
    <button type="button" onClick={()=>{setEntry({...PRODUCTION_EMPTY});W('');ER('');}}>清空</button><button className="primary" disabled={busy||!entry.personId||!entry.month||!entry.total} onClick={saveOne}>保存这条得分</button></div>
  </div>
 </section>;
}
