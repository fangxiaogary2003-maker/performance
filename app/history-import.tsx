'use client';
import React,{useState} from 'react';
import {Upload,Download,Trash2,Search,PencilLine} from 'lucide-react';
import {historyTemplateRows,historyGuideRows,matchHistoryRows,prepareSingleEntry,historyItems,historyPeriod,historyGrade,HISTORY_ITEMS,HISTORY_QUARTER_ITEMS} from '../lib/history-import.mjs';
import {PERSON_TYPES} from '../lib/employment-type.mjs';
import {KIND_LABELS,quarterOf,quarterLabel,quarterMonths} from '../lib/assess-kind.mjs';
import {parseTableText} from '../lib/hrbp-okr-import.mjs';
import {readFirstSheet,decodeText} from '../lib/xlsx-read.mjs';
import {sheetsWorkbookBytes,download} from '../lib/exports.mjs';
import {DepartmentGroups} from './department-groups';
import {Hint} from './hint';
import {ProductionHistoryImport,PRODUCTION_EMPTY} from './production-history-import';
// 历史绩效导入: HRBPs (their own people) and admins import past monthly scores; they then show in 绩效报告 as “历史导入”.
const monthLabel=(m:string)=>m?`${m.slice(0,4)}年${Number(m.slice(5))}月`:'—';
const fmt=(v:any)=>v===null||v===undefined?'—':String(v);
const fmtIn=(v:any)=>v===null||v===undefined?'':String(v);
const EMPTY={personId:'',type:'',kind:'monthly',month:'',total:'',work:'',quality:'',collaboration:'',profit:'',talent:'',grade:'',note:''};
const ENTRY_TYPES=Object.entries(PERSON_TYPES).filter(([t])=>t!=='production');
// 最近5年的季度，值为该季度最后一个月。
const quarterChoices=(today:string,keep:string)=>{let [y,n]=[Number(today.slice(0,4)),Math.ceil(Number(today.slice(5,7))/3)];const out:string[]=[];for(let i=0;i<20;i++){const m=quarterMonths(y+'-Q'+n).at(-1)!;if(m<=today.slice(0,7))out.push(m);if(--n<1){n=4;y--;}}return keep&&!out.includes(keep)&&Number(keep.slice(5))%3===0?[...out,keep]:out;};
const HISTORY_COLUMNS=[...HISTORY_ITEMS,...HISTORY_QUARTER_ITEMS];
// 有季度考核的记录时，多列出季度才有的两项。
const SHORT:any={total:'总分',work:'工作任务',quality:'综合素质',collaboration:'跨部门',profit:'公司利润',talent:'人才建设'};
const columnsOf=(rows:any[])=>{const q=rows.some(r=>r.kind==='quarter');return (q?HISTORY_COLUMNS:HISTORY_ITEMS).map(([k])=>[k,q&&k==='quality'?'素质/价值观':SHORT[k]]);};
export const TypeTag=({type}:any)=>type==='production'?<em className="etype-tag is-production">产线</em>:type==='probation'?<em className="etype-tag">试用期</em>:null;
// 单条在线录入: pick one employee and month, type the scores, save. 修改 in the list below fills this form.
function SingleEntry({people,checkState,today,onAction,busy,entry,setEntry}:any){
 const [who,W]=useState(''),[msg,MS]=useState(''),[err,ER]=useState('');
 const set=(k:string,v:string)=>{setEntry({...entry,[k]:v});ER('');MS('');};
 // 选员工后带出人员管理中的员工类型；仅季度考核的人员默认季度。考过转正的，当时是试用期员工。
 const choose=(id:string)=>{const p=people.find((p:any)=>p.id===id);setEntry({...entry,personId:id,type:!p||p.type==='production'?'':entry.kind==='regular'?'probation':p.type});ER('');MS('');};
 const setKind=(kind:string)=>{setEntry({...entry,kind,type:kind==='regular'?'probation':entry.kind==='regular'?(people.find((p:any)=>p.id===entry.personId)||{}).type||'':entry.type,month:kind==='quarter'&&entry.month?quarterMonths(quarterOf(entry.month)).at(-1):entry.month});ER('');MS('');};
 const quarter=entry.kind==='quarter',items=historyItems(entry.type||'regular',entry.kind),picked=people.find((p:any)=>p.id===entry.personId);
 const q=who.trim().toLowerCase(),options=people.filter((p:any)=>p.id===entry.personId||!q||(p.name+' '+p.department).toLowerCase().includes(q));
 const groups=new Map<string,any[]>();for(const p of options){const d=p.department||'未设置部门';if(!groups.has(d))groups.set(d,[]);groups.get(d)!.push(p);}
 const ready:any=prepareSingleEntry(entry,people,{s:checkState,today});
 async function save(){const r:any=prepareSingleEntry(entry,people,{s:checkState,today});if(r.problem){ER(r.problem);return;}
  if(r.previous!=null&&!window.confirm(`${r.person.name} ${historyPeriod(r.item)} 已导入过（总分 ${r.previous}），确认用新数据替换？旧数据会保留在记录中。`))return;
  if(await onAction('importHistoryScores',{items:[r.item]},false)){MS(`已保存：${r.person.name} ${historyPeriod(r.item)}${r.item.kind==='quarter'?'考核':(KIND_LABELS as any)[r.item.kind]} 总分 ${r.item.scores.total}${r.grade?'，'+r.grade:''}。`);setEntry({...EMPTY});W('');}}
 return <section className="panel history-single" id="history-single"><div className="panel-head"><h3><PencilLine size={16}/> 单条在线录入</h3></div>
  {msg&&<p className="notice-inline" role="status">{msg}</p>}
  <div className="history-single-grid">
   <label className="field">员工<span className="history-who"><input placeholder="搜索姓名或部门" value={who} onChange={e=>W(e.target.value)}/>
    <select aria-label="选择员工" value={entry.personId} onChange={e=>choose(e.target.value)}><option value="">请选择员工{q?`（匹配 ${options.length} 人）`:''}</option>{[...groups].map(([d,list])=><optgroup key={d} label={d}>{list.map((p:any)=><option key={p.id} value={p.id}>{p.name}{p.active?'':'（已停用）'}</option>)}</optgroup>)}</select></span></label>
   <label className="field">员工类型<select aria-label="员工类型" value={entry.type} onChange={e=>set('type',e.target.value)}><option value="">请选择</option>{ENTRY_TYPES.map(([t,l])=><option key={t} value={t} disabled={entry.kind==='regular'&&t==='regular'}>{l}</option>)}</select></label>
   <label className="field">考核周期<select aria-label="考核周期" value={entry.kind} onChange={e=>setKind(e.target.value)}>{Object.entries(KIND_LABELS).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
   {quarter?<label className="field">考核季度<select aria-label="考核季度" value={entry.month} onChange={e=>set('month',e.target.value)}><option value="">请选择</option>{quarterChoices(today,entry.month).map(m=><option key={m} value={m}>{quarterLabel(quarterOf(m))}</option>)}</select></label>
   :<label className="field">{entry.kind==='regular'?'转正考核发起月份':'考核月份'}<input type="month" aria-label="考核月份" value={entry.month} max={today.slice(0,7)} onChange={e=>set('month',e.target.value)}/></label>}
   <label className="field">总分（必填，0—150）<input inputMode="decimal" aria-label="总分" value={entry.total} onChange={e=>set('total',e.target.value)}/></label>
   {items.map(([k,l]:any)=><label className="field" key={k}>{l}（选填，0—100）<input inputMode="decimal" aria-label={l} value={entry[k]} onChange={e=>set(k,e.target.value)}/></label>)}
   <label className="field">等级（选填）<input aria-label="等级" maxLength={20} placeholder={entry.type&&!ready.problem?'留空为：'+historyGrade(ready.item):'留空时自动判定'} value={entry.grade} onChange={e=>set('grade',e.target.value)}/></label>
   <label className={quarter?'field wide':'field half'}>备注（选填）<input aria-label="备注" maxLength={500} value={entry.note} onChange={e=>set('note',e.target.value)}/></label>
  </div>
  {err&&<p className="notice-inline" role="alert">{err}</p>}
  <div className="modal-footer"><span className="subtle">{picked?.type==='production'&&!entry.type?'该员工现在是产线员工：产线成绩请切换到“产线员工”录入；当时不是产线员工的，请选择员工类型。':entry.personId&&entry.type&&entry.month&&entry.total?(ready.problem?<span className="badge returned"><i/>{ready.problem}</span>:ready.gradeHint?<span className="badge planned"><i/>按标准应为“{ready.gradeHint}”，将保留你填的等级</span>:ready.previous!=null?<span className="badge planned"><i/>已导入过（总分 {ready.previous}），保存后替换</span>:<span className="badge accepted"><i/>可保存</span>):'选择员工、考核周期和月份，填写总分后保存。'}</span>
   <button type="button" onClick={()=>{setEntry({...EMPTY});W('');ER('');MS('');}}>清空</button><button className="primary" disabled={busy||!entry.personId||!entry.type||!entry.month||!entry.total} onClick={save}>保存这条得分</button></div>
 </section>;
}
export function HistoryImport({data,onAction,busy}:any){
 const h=data.history;
 const [table,TB]=useState<any[][]|null>(null),[removed,RM]=useState<number[]>([]),[paste,P]=useState(''),[error,E]=useState(''),[fileName,F]=useState(''),[done,D]=useState('');
 const [month,M]=useState(''),[query,Q]=useState(''),[picked,K]=useState<string[]>([]),[entry,setEntry]=useState<any>(EMPTY),[prodEntry,setProdEntry]=useState<any>(PRODUCTION_EMPTY);
 const [tab,Tab]=useState<'staff'|'production'>('staff');
 const people=h?.people||[],records:any[]=h?.records||[];
 const today=new Date().toISOString();
 // The preview checks against the forms this user can see; the server re-checks every row against all data.
 const match=(table:any[][]):any[]=>(matchHistoryRows as any)(table,people,{s:{cycles:data.cycles||[],assessments:data.assessments||[],historyScores:records},today,removed});
 const rows=table?match(table):null,R=(x:any[][]|null)=>{TB(x);RM([]);};
 const checkState={cycles:data.cycles||[],assessments:data.assessments||[],historyScores:records};
 const checked=rows||[],okRows=checked.filter(r=>!r.problem),badRows=checked.filter(r=>r.problem&&!r.skip),skipped=checked.filter(r=>r.skip);
 const months=[...new Set(records.map(r=>r.month))].sort().reverse();
 const q=query.trim().toLowerCase(),shown=records.filter(r=>(!month||r.month===month)&&(!q||(r.name+' '+r.department).toLowerCase().includes(q)));
 if(!h)return null;
 function template(){download(sheetsWorkbookBytes([['历史绩效导入',historyTemplateRows(people)],['填写说明',historyGuideRows()]]),'历史绩效导入模板.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');}
 async function file(f:File){E('');D('');F(f.name);try{const table=/\.xlsx$/i.test(f.name)?await readFirstSheet(await f.arrayBuffer()):parseTableText(decodeText(await f.arrayBuffer()));R(table);}catch(e:any){R(null);E(e.message||'无法读取文件，请使用导入模板（.xlsx）或 CSV');}}
 function fromPaste(){E('');D('');F('');R(parseTableText(paste));}
 async function confirm(){
  if(!okRows.length)return;const replaced=okRows.filter(r=>r.previous!=null).length;
  if(!window.confirm(`确认导入 ${okRows.length} 条历史绩效得分？${replaced?`\n其中 ${replaced} 条同一员工同一月份已导入过，将被新数据替换（旧数据保留在记录中）。`:''}${badRows.length?`\n有问题的 ${badRows.length} 行不会导入。`:''}`))return;
  const res=await onAction('importHistoryScores',{items:okRows.map(r=>({personId:r.personId,month:r.month,type:r.type,kind:r.kind,scores:r.scores,grade:r.gradeAuto?'':r.grade,note:r.note}))},false);
  if(res){D(`已导入 ${okRows.length} 条历史得分，可在“绩效报告”中查看。`);R(null);P('');F('');}
 }
 async function remove(ids:string[]){if(!ids.length||!window.confirm(`确认删除 ${ids.length} 条历史得分？删除后绩效报告中不再显示。`))return;if(await onAction('deleteHistoryScores',{ids},false))K([]);}
 const toggle=(id:string)=>K(picked.includes(id)?picked.filter(x=>x!==id):[...picked,id]);
 const show=(tab:any,id:string)=>{Tab(tab);setTimeout(()=>document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'}),50);};
 const edit=(r:any)=>{if(r.type==='production'&&r.kind!=='quarter'){setProdEntry({personId:r.employeeId,kind:r.kind,month:r.month,total:fmtIn(r.scores?.total),note:r.note||'',category:'production'});show('production','production-import');return;}setEntry({personId:r.employeeId,type:r.type,kind:r.kind,month:r.month,profit:fmtIn(r.scores?.profit),talent:fmtIn(r.scores?.talent),total:fmtIn(r.scores?.total),work:fmtIn(r.scores?.work),quality:fmtIn(r.scores?.quality),collaboration:fmtIn(r.scores?.collaboration),grade:r.gradeAuto?'':r.grade||'',note:r.note||''});show('staff','history-single');};
 return <>
  <div className="history-tabs" role="tablist" aria-label="导入人员分类">{([['staff','职员','正式员工、试用期员工'],['production','产线员工','只有总分']] as any).map(([k,l,d]:any)=><button type="button" role="tab" key={k} aria-selected={tab===k} className={tab===k?'is-on':''} onClick={()=>Tab(k)}><b>{l}</b><small>{d}</small></button>)}</div>
  <div className="history-pane" hidden={tab!=='staff'}>
  <SingleEntry people={people} checkState={checkState} today={today} onAction={onAction} busy={busy} entry={entry} setEntry={setEntry}/>
  <section className="panel history-import">
   <div className="panel-head"><h3>导入历史绩效得分</h3><Hint>用于导入系统上线前的绩效结果，员工类型、考核周期、考核项目与系统内考核一致。{data.user.roles.includes('admin')?'管理员可导入全部人员。':'只能导入你作为HRBP负责的员工。'}同一员工同一月份的系统考核已发布时以系统结果为准，不能导入；系统未完成考核的过往月份（如测试期间的 2026年10月）可以导入，报告中以导入结果为准；当前考核月份正在进行时不能导入；同一员工同一个月只能有月度或季度一条，重复导入时用新数据替换旧数据；转正考核单独记录。导入后在“绩效报告”中显示为“历史导入”，不影响考核单、评分和发布。</Hint></div>
   {done&&<p className="notice-inline" role="status">{done}</p>}
   <ol className="okr-import-steps">
    <li><b>下载模板</b>：已列出你可导入的 {people.filter((p:any)=>p.active).length} 名在职员工（离职员工可自行补行并填写员工ID）。<button type="button" onClick={template}><Download size={14}/>下载导入模板（Excel）</button></li>
    <li><b>每行填写一个员工一次考核</b>：考核月份、总分必填，其余选填；同一员工多次考核请复制多行。
     <ul className="history-rules"><li><b>员工类型</b>：模板已按人员管理带出；员工当时的类型不同的，请改成当时的类型。</li><li><b>考核周期</b>：月度、转正考核填工作任务、综合素质、跨部门；季度考核填工作任务、价值观、跨部门、公司季度利润、人才建设，月份写 2026-Q3。</li><li><b>等级</b>：留空时按员工类型和考核周期自动判定；填了的保留原等级。</li></ul></li>
    <li><b>上传</b>填好的文件，或从 Excel / 飞书表格复制含表头的区域粘贴到下方。
     <div className="okr-import-input"><label className="okr-file"><input type="file" accept=".xlsx,.csv,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)file(f);e.target.value='';}}/><Upload size={14}/>{fileName||'选择文件（.xlsx / .csv）'}</label>
      <textarea placeholder={'或粘贴，例如：\n姓名\t考核月份\t总分\n张三\t2026-05\t88'} value={paste} onChange={e=>P(e.target.value)}/><button type="button" disabled={!paste.trim()} onClick={fromPaste}>识别粘贴内容</button></div></li>
   </ol>
   {error&&<p className="notice-inline" role="alert">{error}</p>}
   {rows&&<div className="okr-import-preview"><p><b className="ok">{okRows.length}</b> 条可导入{badRows.length>0&&<>，<b className="warn">{badRows.length}</b> 行有问题不会导入</>}{skipped.length>0&&<>，{skipped.length} 行未填写已跳过</>}{removed.length>0&&<>，已删除 {removed.length} 行 <button type="button" className="text-button" onClick={()=>RM([])}>恢复已删除的行</button></>}。数据不对的行可点该行的“删除”，不导入这一行。</p>
    <div className="table-scroll"><table className="people-table history-table"><thead><tr><th>行</th><th>员工</th><th>考核周期</th>{columnsOf(checked).map(([k,l])=><th key={k}>{l}</th>)}<th>等级</th><th>结果</th><th></th></tr></thead>
     <tbody>{checked.filter(r=>!r.skip).map(r=><tr key={r.line} className={r.problem?'is-bad':''}><td>{r.line}</td><td><b>{r.name||'—'}</b>{r.type&&<TypeTag type={r.type}/>}{r.department&&<small>{r.department}</small>}</td><td>{/^\d{4}-\d{2}$/.test(r.month)&&r.kind?historyPeriod(r):r.month||'—'}{r.kind&&<small>{(KIND_LABELS as any)[r.kind]}</small>}</td>{columnsOf(checked).map(([k]:any)=><td key={k}>{r.scores?fmt(r.scores[k]):k==='total'?r.input||'—':'—'}</td>)}<td>{r.grade||'—'}{r.scores&&!r.problem&&(r.gradeHint?<small className="warn-text">按标准应为“{r.gradeHint}”</small>:r.gradeAuto?<small>自动判定</small>:null)}</td>
      <td>{r.problem?<span className="badge returned"><i/>{r.problem}</span>:<span className="badge accepted"><i/>{r.previous!=null?'将替换已导入的 '+r.previous+' 分':'可导入'}</span>}</td><td><button type="button" className="text-button" aria-label={'删除第 '+r.line+' 行'} onClick={()=>RM([...removed,r.line])}>删除</button></td></tr>)}</tbody></table></div>
    <div className="modal-footer"><button onClick={()=>{R(null);F('');}}>取消</button><button className="primary" disabled={busy||!okRows.length} onClick={confirm}>导入 {okRows.length} 条历史得分</button></div></div>}
  </section>
  </div>
  <div hidden={tab!=='production'}><ProductionHistoryImport data={data} people={people} checkState={checkState} today={today} onAction={onAction} busy={busy} entry={prodEntry} setEntry={setProdEntry}/></div>
  <section className="panel history-records">
   <div className="panel-head"><h3>已导入的历史得分 <span className="subtle">{records.length} 条</span></h3></div>
   <div className="roster-tools"><select aria-label="筛选月份" value={month} onChange={e=>M(e.target.value)}><option value="">全部月份</option>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select>
    <label className="roster-search"><Search size={14}/><input placeholder="搜索姓名或部门" value={query} onChange={e=>Q(e.target.value)}/></label>
    {picked.length>0&&<button disabled={busy} onClick={()=>remove(picked)}><Trash2 size={14}/>删除所选 {picked.length} 条</button>}</div>
   <DepartmentGroups rows={shown} dept={(r:any)=>r.department||'未设置部门'} colSpan={columnsOf(shown).length+5} expandAll={!!(q||month)} empty={records.length?'没有符合筛选条件的记录。':'还没有导入历史得分。'}
    head={['员工','考核周期',...columnsOf(shown).map(([,l]:any)=>l),'等级','导入','']}
    unit="条" summary={(list:any[])=>new Set(list.map((r:any)=>r.employeeId)).size+' 名员工'}
    renderRow={(r:any)=><tr key={r.id}><td><label className="history-pick"><input type="checkbox" aria-label={'选择 '+r.name+' '+r.month} checked={picked.includes(r.id)} onChange={()=>toggle(r.id)}/><b>{r.name}</b><TypeTag type={r.type}/></label>{r.note&&<small>{r.note}</small>}</td><td>{historyPeriod(r)}<small>{(KIND_LABELS as any)[r.kind]}</small></td>{columnsOf(shown).map(([k]:any)=><td key={k}>{fmt(r.scores?.[k])}</td>)}<td>{r.grade||'—'}</td>
     <td><small>{r.importedByName} · {new Date(r.importedAt).toLocaleDateString('zh-CN')}{r.replacedCount>0?` · 已替换 ${r.replacedCount} 次`:''}</small></td><td><button className="text-button" disabled={busy} onClick={()=>edit(r)}>修改</button> <button className="text-button" disabled={busy} onClick={()=>remove([r.id])}>删除</button></td></tr>}/>
  </section></>;
}
