'use client';
import React,{useMemo,useState} from 'react';
import {Upload,Download,X,FileSpreadsheet} from 'lucide-react';
import {okrImportForms,okrTemplateRows,parseTableText,matchOkrRows} from '../lib/hrbp-okr-import.mjs';
import {readFirstSheet,decodeText} from '../lib/xlsx-read.mjs';
import {sheetsWorkbookBytes,download} from '../lib/exports.mjs';
// HRBP bulk import of OKR scores: download the month's template, fill it in Excel, upload (or paste), check the preview, confirm.
export function OkrImportButton({data,cycleId,onAction,busy}:any){
 const [open,O]=useState(false);
 const forms=useMemo(()=>okrImportForms(data,data.user,cycleId),[data,cycleId]);
 if(!forms.length)return null;
 return <><button onClick={()=>O(true)}><Upload size={14}/>批量导入OKR得分</button>{open&&<OkrImportDialog data={data} cycleId={cycleId} forms={forms} onAction={onAction} busy={busy} onClose={()=>O(false)}/>}</>;
}
function OkrImportDialog({data,cycleId,forms,onAction,busy,onClose}:any){
 const month=data.cycles.find((c:any)=>c.id===cycleId)?.month||'';
 const [rows,R]=useState<any[]|null>(null),[paste,P]=useState(''),[error,E]=useState(''),[fileName,F]=useState(''),[done,D]=useState('');
 const ok=(rows||[]).filter(r=>!r.problem),bad=(rows||[]).filter(r=>r.problem&&!r.skip),skipped=(rows||[]).filter(r=>r.skip);
 function template(){download(sheetsWorkbookBytes([['OKR得分导入',okrTemplateRows(forms)]]),month+'_OKR得分导入模板.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');}
 async function file(f:File){E('');F(f.name);try{const table=/\.xlsx$/i.test(f.name)?await readFirstSheet(await f.arrayBuffer()):parseTableText(decodeText(await f.arrayBuffer()));R(matchOkrRows(table,forms));}catch(e:any){R(null);E(e.message||'无法读取文件，请使用导入模板（.xlsx）或 CSV');}}
 function fromPaste(){E('');F('');R(matchOkrRows(parseTableText(paste),forms));}
 async function confirm(){if(!ok.length)return;const replaced=ok.filter(r=>r.previous!=null).length;if(!window.confirm(`确认导入 ${month} OKR得分 ${ok.length} 人？${replaced?`\n其中 ${replaced} 人已有分数，将被新分数替换（原分数保留在历史记录中）。`:''}${bad.length?`\n有问题的 ${bad.length} 行不会导入。`:''}`))return;
  const res=await onAction('importHrbpOkr',{cycleId,items:ok.map(r=>({id:r.id,score:r.score,comment:r.comment}))},false);if(res){D(`已导入 ${ok.length} 人的OKR得分。`);R(null);P('');}}
 return <div className="overlay modal-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}><section className="modal okr-import" role="dialog" aria-modal="true" aria-label="批量导入OKR得分"><div className="drawer-top"><h3><FileSpreadsheet size={16}/> 批量导入 {month} OKR得分 <span>{forms.length} 人可录入</span></h3><button className="icon-button" aria-label="关闭" onClick={onClose}><X/></button></div>
  <div className="modal-content">
   {done&&<p className="notice-inline" role="status">{done}</p>}
   <ol className="okr-import-steps">
    <li><b>下载模板</b>：已列出你负责、本月可录入的员工。<button type="button" onClick={template}><Download size={14}/>下载导入模板（Excel）</button></li>
    <li><b>填写“OKR得分（0—100）”</b>，评分说明选填；不需要录入的人留空即可。请勿修改“员工ID”列。</li>
    <li><b>上传</b>填好的文件，或直接从 Excel / 飞书表格复制含表头的区域粘贴到下方。
     <div className="okr-import-input"><label className="okr-file"><input type="file" accept=".xlsx,.csv,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)file(f);e.target.value='';}}/><Upload size={14}/>{fileName||'选择文件（.xlsx / .csv）'}</label>
      <textarea placeholder={'或粘贴，例如：\n姓名\tOKR得分\n张三\t88'} value={paste} onChange={e=>P(e.target.value)}/><button type="button" disabled={!paste.trim()} onClick={fromPaste}>识别粘贴内容</button></div></li>
   </ol>
   {error&&<p className="notice-inline" role="alert">{error}</p>}
   {rows&&<div className="okr-import-preview"><p><b className="ok">{ok.length}</b> 人可导入{bad.length>0&&<>，<b className="warn">{bad.length}</b> 行有问题不会导入</>}{skipped.length>0&&<>，{skipped.length} 行未填分数已跳过</>}。</p>
    <div className="table-scroll"><table className="people-table"><thead><tr><th>行</th><th>员工</th><th>原分数</th><th>导入分数</th><th>评分说明</th><th>结果</th></tr></thead><tbody>{rows.filter(r=>!r.skip).map(r=><tr key={r.line} className={r.problem?'is-bad':''}><td>{r.line}</td><td><b>{r.name||'—'}</b>{r.department&&<small>{r.department}</small>}</td><td>{r.previous??'—'}</td><td>{r.problem?r.input:r.score}</td><td><small>{r.comment}</small></td><td>{r.problem?<span className="badge returned"><i/>{r.problem}</span>:<span className="badge accepted"><i/>{r.previous!=null?'将替换原分数':'可导入'}</span>}</td></tr>)}</tbody></table></div></div>}
  </div>
  <div className="modal-footer"><button onClick={onClose}>{done?'完成':'取消'}</button><button className="primary" disabled={busy||!ok.length} onClick={confirm}>导入 {ok.length} 人的OKR得分</button></div></section></div>;
}
