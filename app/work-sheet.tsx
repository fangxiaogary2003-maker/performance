'use client';
import React,{useEffect,useMemo,useState} from 'react';
import {Upload,Download,X,FileSpreadsheet,Plus,Trash2,Save,ClipboardPaste,PenLine} from 'lucide-react';
import {WORK_SHEET_RULE,workSheetTemplate,workSheetTable,parseWorkSheetTable,fixPercentWeights,sheetProblems,noteRequired,rowWeighted,workSheetScore,workSheetForms,matchWorkSheets,sheetFilled,rowFilled,planLocked,keepFilled} from '../lib/work-sheet.mjs';
import {parseTableText} from '../lib/hrbp-okr-import.mjs';
import {readFirstSheet} from '../lib/xlsx-read.mjs';
import {sheetsWorkbookBytes,download} from '../lib/exports.mjs';
type Any=any;
const XLSX='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const num=(v:string)=>v===''?null:Number(v);
const r2=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
const show=(v:Any)=>v==null||v===''?'未填写':v;
const time=(v:string)=>v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
const readTable=async(f:File)=>/\.xlsx$/i.test(f.name)?readFirstSheet(await f.arrayBuffer()):parseTableText(await f.text());
const totalWeight=(rows:Any[])=>r2(rows.reduce((n,r)=>n+(typeof r.weight==='number'&&Number.isFinite(r.weight)?r.weight:0),0));
function Score({label,value,disabled,onChange,optional=false}:Any){return <label className="sheet-field">{label}<input aria-label={label} type="number" required={!optional} min={0} max={10} step={0.1} value={value??''} disabled={disabled} onChange={e=>onChange(num(e.target.value))}/></label>;}
const BLANK={title:'',weight:null,standard:'',due:'',result:'',finishedAt:'',selfTimeliness:null,selfQuality:null,selfNote:'',managerTimeliness:null,managerQuality:null,managerComment:'',source:''};
const editable=(rows:Any[])=>rows.map(r=>({...BLANK,...r}));

// 只读明细：员工填写在左，上级评分在右。
export function WorkSheetDetail({sheet,waiting='待上级评分'}:Any){
 const total=workSheetScore(sheet);
 return <div className="sheet-table-scroll"><table className="sheet-table review-work-table work-sheet-table"><thead><tr><th scope="col">任务与要求</th><th scope="col">完成情况与自评</th><th scope="col">上级评分</th></tr></thead><tbody>{sheet.rows.map((r:Any,i:number)=><tr key={r.id}>
  <td data-label="任务与要求"><TaskInfo r={r} index={i}/></td><td data-label="完成情况与自评"><SelfInfo r={r}/></td>
  <td data-label="上级评分">{rowWeighted(r)===null?<p className="subtle">{waiting}</p>:<><p>时效 <b>{r.managerTimeliness}</b> 分 · 质量 <b>{r.managerQuality}</b> 分</p><p>加权得分 <b>{r2(rowWeighted(r)!)}</b></p>{r.managerComment&&<p className="sheet-text">评语：{r.managerComment}</p>}</>}</td></tr>)}</tbody></table>
  {total!==null&&<p className="work-sheet-total">工作任务得分 <b>{r2(total)}</b> 分（10分制），换算百分制 <b>{r2(total*10)}</b> 分</p>}</div>;
}
function TaskInfo({r,index}:Any){return <><span className="sheet-row-number">任务 {index+1} · 权重 {r.weight}%</span><b>{r.title}</b><p><strong>交付标准：</strong>{r.standard}</p><small>时效要求：{r.due}</small></>;}
function SelfInfo({r}:Any){return !rowFilled(r)?<p className="subtle">待员工填写完成情况和自评</p>:<><p className="sheet-text">{r.result}</p><small>实际完成：{r.finishedAt}<br/>自评：时效 {r.selfTimeliness} 分 / 质量 {r.selfQuality} 分{r.selfNote&&<><br/>自评说明：{r.selfNote}</>}{r.source&&<><br/>数据来源：{r.source}</>}</small></>;}

// 上级逐项评分；放在“月度评分表”里和综合素质一起提交。
export function WorkSheetScoring({sheet,work,setRow,disabled}:Any){
 const rows=sheet.rows.map((r:Any)=>{const e=work?.find((x:Any)=>x.id===r.id)||{};return {...r,managerTimeliness:e.timeliness===''?null:e.timeliness,managerQuality:e.quality===''?null:e.quality,managerComment:e.comment||''};});
 const done=rows.filter((r:Any)=>rowWeighted(r)!==null),sum=done.reduce((n:number,r:Any)=>n+rowWeighted(r)!,0);
 return <><div className="sheet-table-scroll"><table className="sheet-table review-work-table work-sheet-table is-scoring"><thead><tr><th scope="col">任务与要求</th><th scope="col">完成情况与自评</th><th scope="col">你的评分（0—10分）</th></tr></thead><tbody>{rows.map((r:Any,i:number)=>{const must=noteRequired(r.managerTimeliness,r.managerQuality),w=rowWeighted(r);return <tr key={r.id}>
   <td data-label="任务与要求"><TaskInfo r={r} index={i}/></td><td data-label="完成情况与自评"><SelfInfo r={r}/></td>
   <td data-label="你的评分（0—10分）"><div className="work-sheet-pair"><Score label={'任务'+(i+1)+'时效评分'} value={r.managerTimeliness} disabled={disabled} onChange={(v:Any)=>setRow(r.id,'timeliness',v??'')}/><Score label={'任务'+(i+1)+'质量评分'} value={r.managerQuality} disabled={disabled} onChange={(v:Any)=>setRow(r.id,'quality',v??'')}/></div>
    <label className="sheet-field">上级评语{must?'（必填）':'（选填）'}<textarea aria-label={'任务'+(i+1)+'上级评语'} required={must} maxLength={3000} value={r.managerComment} disabled={disabled} onChange={e=>setRow(r.id,'comment',e.target.value)}/></label><small>加权得分：{w===null?'填写两项评分后自动计算':r2(w)}</small></td></tr>;})}</tbody></table></div>
  <p className="work-sheet-total">已评 {done.length} / {rows.length} 项{done.length===rows.length&&<>，工作任务得分 <b>{r2(sum)}</b> 分（10分制），换算百分制 <b>{r2(sum*10)}</b> 分</>}</p></>;
}
export const WorkSheetScoringSection=({a,no='',...rest}:Any)=><section className="sheet-section" id={'work-sheet-'+a.id}><div className="sheet-section-title"><div><h4>{no}工作任务 · 逐项评分</h4><p>对照交付标准和员工总结，给每项任务的时效和质量打分。{WORK_SHEET_RULE}</p></div><span>{a.workSheet.rows.length} 项任务</span></div><WorkSheetScoring sheet={a.workSheet} {...rest}/></section>;

// 综合素质已关闭、只评工作任务时使用的单独评分表。
export function WorkSheetScoreForm({a,onAction,busy,canEdit}:Any){
 const initial=()=>a.workSheet.rows.map((r:Any)=>({id:r.id,timeliness:r.managerTimeliness??'',quality:r.managerQuality??'',comment:r.managerComment||''}));
 const [work,W]=useState<Any[]>(initial),[dirty,D]=useState(false),key=a.workSheet.version+':'+(a.workSheet.scoredAt||'');
 useEffect(()=>{W(initial());D(false);},[key]);useDirty(dirty);
 return <form className="monthly-sheet-form" onSubmit={async e=>{e.preventDefault();if(await onAction('scoreWorkSheet',{id:a.id,version:a.workSheet.version,rows:work},false))D(false);}}><WorkSheetScoringSection a={a} work={work} disabled={!canEdit||busy||!sheetFilled(a.workSheet)} setRow={(id:string,k:string,v:Any)=>{W(work.map(r=>r.id===id?{...r,[k]:v}:r));D(true);}}/>{canEdit&&(sheetFilled(a.workSheet)?<button className="primary" disabled={busy}><Save size={16}/>提交工作任务评分</button>:<p className="notice-inline">员工还没有填完完成情况和自评分，填完后即可评分。</p>)}</form>;
}
export function useDirty(dirty:boolean){
 useEffect(()=>{(window as Any).__performanceSheetDirty=dirty;const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>{(window as Any).__performanceSheetDirty=false;window.removeEventListener('beforeunload',warn);};},[dirty]);
}

// 考核单里的“工作任务考核表”：员工本人或负责HRBP填写、导入；其他人只读。
// way：考评表维护中按所选方式显示，online 在线录入、excel 导入。
export function WorkSheetSection({data,a,kind,onAction,busy,way=''}:Any){
 const access=a.workSheetAccess,problem=access?.kind===kind?access.problem:'只读',canEdit=!!access&&!problem,sheet=a.workSheet,month=data.cycles.find((c:Any)=>c.id===a.cycleId)?.month||'',hrbp=kind==='hrbp',locked=kind==='employee'&&planLocked(sheet);
 const [rows,R]=useState<Any[]|null>(way==='online'&&canEdit&&!sheet?[{...BLANK}]:null),[baseVersion,BV]=useState(sheet?.version||0),[dirty,D]=useState(false),[error,E]=useState(''),[note,N]=useState(''),[paste,P]=useState<string|null>(null);
 useDirty(dirty);const stale=rows!==null&&baseVersion!==(sheet?.version||0);
 const open=(next:Any[],changed:boolean)=>{R(editable(next));BV(sheet?.version||0);D(changed);E('');};
 const set=(i:number,k:string,v:Any)=>{R(rows!.map((r,n)=>n===i?{...r,[k]:v}:r));D(true);};
 function load(table:Any[][]){
  E('');N('');try{const parsed=parseWorkSheetTable(table,{plan:hrbp}),people=new Set(parsed.map((p:Any)=>p.personId||p.personName).filter(Boolean));
   if(people.size>1)throw Error(hrbp?'这份表里有多名员工，请用“考评表维护”名单上方的“批量导入考核表”上传':'这份表里有多名员工，请只保留你自己的任务');
   const own=data.people.find((p:Any)=>p.id===a.employeeId),who=parsed[0];if(who&&((who.personId&&who.personId!==a.employeeId)||(who.personName&&who.personName!==(own?.name||a.employeeName))))throw Error('表里写的员工不是'+a.employeeName+'，请核对文件');
   if(!parsed.length)throw Error('没有读到任务内容，请在模板表头下方填写');
   const read=fixPercentWeights(parsed.map((p:Any)=>hrbp?p.row:{...p.row,managerTimeliness:null,managerQuality:null,managerComment:''})),next=hrbp?keepFilled(sheet?.rows,read):read;open(next,true);P(null);N('已读取 '+next.length+' 项任务，请核对后点“保存考核表”。'+(hrbp?'员工负责的部分可以留空，由员工填写。':'上级评分由直属上级在系统里填写。'));
  }catch(e:Any){E(e.message||'无法读取，请使用导入模板');}
 }
 async function file(f:File){try{load(await readTable(f));}catch{E('无法读取文件，请使用导入模板（.xlsx）或 CSV');}}
 const clean=(list:Any[])=>list.map(({id,managerTimeliness,managerQuality,managerComment,...r})=>hrbp?{...r,managerTimeliness,managerQuality,managerComment}:locked?{id,...r}:r);
 const problems=rows&&rows.length?sheetProblems(clean(rows),{withManager:hrbp,plan:hrbp}):[];
 async function save(){
  if(!rows||problems.length){E(problems[0]||'请先填写任务');return;}
  if(hrbp&&a.hrbpOkrEvaluation&&!window.confirm('这位员工已直接录入 '+a.hrbpOkrEvaluation.score+' 分。保存考核表后改按考核表计分，原分数保留在历史记录中。确认保存？'))return;
  if(await onAction('saveWorkSheet',{id:a.id,kind,version:baseVersion,rows:clean(rows)},false)){R(null);D(false);E('');N(hrbp&&!rows.every(rowFilled)?'考核表已保存，已同步到员工的“我的绩效”，由员工填写完成情况和自评。':'考核表已保存。');}
 }
 const template=()=>download(sheetsWorkbookBytes([['工作任务考核表',workSheetTemplate()]]),month+'_工作任务考核表模板.xlsx',XLSX);
 if(!sheet&&!canEdit)return null;
 const weight=rows?totalWeight(rows):sheet?totalWeight(sheet.rows):0;
 return <section className="sheet-section work-sheet" id={'work-sheet-'+a.id} aria-label="工作任务考核表"><div className="sheet-section-title"><div><h4>工作任务考核表</h4><p>{locked?'任务由HRBP设置好了，请填写每项任务的完成情况、实际完成时间和自评分。':kind==='employee'?'把本月的工作任务、完成情况和自评填在这里，可以在线填写，也可以用 Excel 导入。上级会按这张表逐项评分。':hrbp?'填写任务事项、权重、交付标准和时效要求即可保存；完成情况和自评由员工填写，评分由直属上级填写，加权得分由系统计算。':'员工填写内容和上级评分。'}</p></div>{(rows||sheet)&&<span className={rows&&Math.abs(weight-100)>0.001?'weight-invalid':''}>权重合计 {weight}%</span>}</div>
  {note&&<p className="notice-inline" role="status">{note}</p>}{error&&<p className="notice-inline is-error" role="alert">{error}</p>}
  {stale&&<div className="sheet-warning">考核表刚被更新，你当前的填写仍保留。<button type="button" onClick={()=>{if(window.confirm('放弃当前填写，查看最新的考核表？')){R(null);D(false);}}}>查看最新内容</button></div>}
  {canEdit&&<div className="work-sheet-tools">
   {!rows&&(way!=='excel'||sheet)&&<button type="button" className={sheet&&!(locked&&!sheetFilled(sheet))?'':'primary'} onClick={()=>open(sheet?.rows||[BLANK],false)}><PenLine size={15}/>{locked?(sheetFilled(sheet)?'修改我的填写':'填写完成情况和自评'):sheet?'修改考核表':'在线填写'}</button>}
   {way!=='online'&&!locked&&<><label className="okr-file"><input type="file" accept=".xlsx,.csv,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)file(f);e.target.value='';}}/><Upload size={14}/>导入 Excel</label>
   <button type="button" onClick={()=>P(paste===null?'':null)}><ClipboardPaste size={14}/>粘贴表格</button><button type="button" onClick={template}><Download size={14}/>下载模板</button></>}
   {hrbp&&sheet&&!rows&&<button type="button" className="work-sheet-remove" disabled={busy} onClick={()=>{if(window.confirm('移除'+a.employeeName+'的考核表？内容和评分会保留在历史记录中，之后可以直接录入分数或重新导入。'))onAction('removeWorkSheet',{id:a.id,version:sheet.version},false);}}><Trash2 size={14}/>移除考核表</button>}
  </div>}
  {paste!==null&&canEdit&&<div className="work-sheet-paste"><textarea aria-label="粘贴考核表内容" placeholder="从 Excel 或飞书表格复制（包含表头），粘贴到这里" value={paste} onChange={e=>P(e.target.value)}/><button type="button" disabled={!paste.trim()} onClick={()=>load(parseTableText(paste))}>识别内容</button></div>}
  {rows&&canEdit?<>
   <div className="sheet-table-scroll"><table className="sheet-table employee-work-table work-sheet-table"><thead><tr><th scope="col">任务与交付标准</th><th scope="col">权重与时效</th><th scope="col">{hrbp?'员工填写':'完成情况'}</th><th scope="col">{hrbp?'上级评分':'自评'}</th></tr></thead><tbody>{rows.map((r,i)=>{const must=noteRequired(r.selfTimeliness,r.selfQuality),mMust=noteRequired(r.managerTimeliness,r.managerQuality),L='任务'+(i+1);const finished=<label className="sheet-field">实际完成时间<input aria-label={L+'任务实际完成时间'} maxLength={200} placeholder="例如 12月18日" value={r.finishedAt} onChange={e=>set(i,'finishedAt',e.target.value)}/></label>,
     result=<label className="sheet-field">任务完成情况（员工总结）<textarea aria-label={L+'任务完成情况'} maxLength={5000} value={r.result} onChange={e=>set(i,'result',e.target.value)}/></label>,
     source=<label className="sheet-field">数据来源（选填）<input aria-label={L+'数据来源'} maxLength={2000} value={r.source} onChange={e=>set(i,'source',e.target.value)}/></label>,
     selfScore=<><div className="work-sheet-pair"><Score optional={hrbp} label="自评时效分" value={r.selfTimeliness} onChange={(v:Any)=>set(i,'selfTimeliness',v)}/><Score optional={hrbp} label="自评质量分" value={r.selfQuality} onChange={(v:Any)=>set(i,'selfQuality',v)}/></div><label className="sheet-field">自评说明{must?'（必填）':'（选填）'}<textarea aria-label={L+'自评说明'} maxLength={3000} value={r.selfNote} onChange={e=>set(i,'selfNote',e.target.value)}/></label></>;
    if(locked)return <tr key={i}><td data-label="任务与交付标准"><TaskInfo r={r} index={i}/></td><td data-label="权重与时效">{finished}{source}</td><td data-label="完成情况">{result}</td><td data-label="自评">{selfScore}</td></tr>;
    return <tr key={i}>
    <td data-label="任务与交付标准"><span className="sheet-row-number">任务 {i+1}</span><label className="sheet-field">任务事项<input aria-label={L+'任务事项'} maxLength={300} value={r.title} onChange={e=>set(i,'title',e.target.value)}/></label><label className="sheet-field">交付标准要求<textarea aria-label={L+'交付标准要求'} maxLength={3000} value={r.standard} onChange={e=>set(i,'standard',e.target.value)}/></label></td>
    <td data-label="权重与时效"><label className="sheet-field">权重（%）<input aria-label={L+'权重'} type="number" min={0.01} max={100} step={0.01} value={Number.isFinite(r.weight)&&r.weight!==null?r.weight:''} onChange={e=>set(i,'weight',num(e.target.value))}/></label><label className="sheet-field">交付时效要求<input aria-label={L+'交付时效要求'} maxLength={300} placeholder="例如 12月20日前" value={r.due} onChange={e=>set(i,'due',e.target.value)}/></label>{hrbp?source:finished}</td>
    <td data-label={hrbp?'员工填写':'完成情况'}>{hrbp?<details open={!!(r.result||r.finishedAt||r.selfTimeliness!=null)||undefined}><summary>由员工填写，可先留空</summary>{result}{finished}{selfScore}</details>:<>{result}{source}</>}</td>
    <td data-label={hrbp?'上级评分':'自评'}>{!hrbp&&selfScore}
     {hrbp&&<details open={r.managerTimeliness!=null||undefined}><summary>由上级评分，可先留空</summary><div className="work-sheet-pair"><Score optional label="上级时效评分" value={r.managerTimeliness} onChange={(v:Any)=>set(i,'managerTimeliness',v)}/><Score optional label="上级质量评分" value={r.managerQuality} onChange={(v:Any)=>set(i,'managerQuality',v)}/></div><label className="sheet-field">上级评语{mMust?'（必填）':'（选填）'}<textarea aria-label={L+'上级评语'} maxLength={3000} value={r.managerComment} onChange={e=>set(i,'managerComment',e.target.value)}/></label></details>}
     {rows.length>1&&<button className="sheet-remove" type="button" onClick={()=>{R(rows.filter((_,n)=>n!==i));D(true);}}><Trash2 size={14}/>删除此项</button>}</td></tr>;})}</tbody></table></div>
   {!locked&&<button className="sheet-add" type="button" disabled={rows.length>=100} onClick={()=>{R([...rows,{...BLANK}]);D(true);}}><Plus size={16}/>新增一项任务</button>}
   {problems.length>0&&<details className="work-sheet-problems" open={problems.length<=4||undefined}><summary>还有 {problems.length} 处需要补充</summary><ul className="missing-list">{problems.map((p:string)=><li key={p}>{p}</li>)}</ul></details>}
   <div className="work-sheet-save"><small>{hrbp?'任务事项、权重、交付标准、时效要求必填，权重合计100%。员工和上级部分可留空；'+WORK_SHEET_RULE:WORK_SHEET_RULE+'除数据来源外均为必填，权重合计100%。'}</small><button type="button" onClick={()=>{if(!dirty||window.confirm('放弃当前未保存的填写？')){R(null);D(false);E('');N('');}}}>取消</button><button type="button" className="primary" disabled={busy||stale||problems.length>0} onClick={save}><Save size={16}/>保存考核表</button></div>
  </>:sheet?<><WorkSheetDetail sheet={sheet} waiting={kind==='employee'&&a.status==='active'?'结果发布后可查看':'待上级评分'}/><p className="subtle work-sheet-by">{sheet.importedByName||'—'} 于 {time(sheet.at)} 保存{sheet.filledAt&&<>；{sheet.filledByName} 于 {time(sheet.filledAt)} 填写完成情况和自评</>}{sheet.scoredAt&&<>；{sheet.scoredByName} 于 {time(sheet.scoredAt)} {sheet.scoredKind==='hrbp'?'随表导入上级评分':'评分'}</>}。{kind==='employee'&&problem&&a.status==='active'&&problem!=='只读'?problem+'。':''} <button type="button" className="text-button" onClick={()=>download(sheetsWorkbookBytes([['工作任务考核表',workSheetTable(sheet)]]),month+'_'+a.employeeName+'_工作任务考核表.xlsx',XLSX)}><Download size={14}/>下载 Excel</button></p></>:null}
 </section>;
}

// HRBP 批量导入：一个 Excel 里放多名员工，每名员工占几行。
export function WorkSheetImportButton({data,cycleId,onAction,busy}:Any){
 const [open,O]=useState(false),forms=useMemo(()=>workSheetForms(data,data.user,cycleId),[data,cycleId]);
 if(!forms.length)return null;
 return <><button onClick={()=>O(true)}><FileSpreadsheet size={14}/>批量导入考核表</button>{open&&<ImportDialog data={data} cycleId={cycleId} forms={forms} onAction={onAction} busy={busy} onClose={()=>O(false)}/>}</>;
}
function ImportDialog({data,cycleId,forms,onAction,busy,onClose}:Any){
 const month=data.cycles.find((c:Any)=>c.id===cycleId)?.month||'',[parsed,S]=useState<Any[]|null>(null),[paste,P]=useState(''),[error,E]=useState(''),[fileName,F]=useState(''),[done,D]=useState('');
 const groups=useMemo(()=>parsed?matchWorkSheets(parsed,forms):null,[parsed,forms]),ok=(groups||[]).filter((g:Any)=>!g.problems.length),bad=(groups||[]).filter((g:Any)=>g.problems.length);
 const load=(table:Any[][])=>{E('');D('');try{const x=parseWorkSheetTable(table,{plan:true});if(!x.length)throw Error('没有读到任务内容，请在模板表头下方填写');S(x);}catch(e:Any){S(null);E(e.message||'无法读取，请使用导入模板');}};
 async function file(f:File){F(f.name);try{load(await readTable(f));}catch{S(null);E('无法读取文件，请使用导入模板（.xlsx）或 CSV');}}
 async function confirm(){
  const old=ok.filter((g:Any)=>g.form.hasSheet||g.form.direct!=null).length;if(!window.confirm(`确认导入 ${month} 考核表 ${ok.length} 人？${old?`\n其中 ${old} 人已有考核表或分数，将按新表计算（原记录保留在历史中）。`:''}${bad.length?`\n有问题的 ${bad.length} 人不会导入。`:''}`))return;
  if(await onAction('importWorkSheets',{cycleId,items:ok.map((g:Any)=>({id:g.form.id,version:g.form.version,rows:g.rows}))},false)){D(`已导入 ${ok.length} 人的工作任务考核表。`);S(null);P('');F('');}
 }
 const state=(g:Any)=>g.rows[0]?.managerTimeliness!=null?'含上级评分':!g.rows.every(rowFilled)?(g.form?.hasSheet?'将替换现有任务，员工已填内容保留':'任务已设，待员工填写'):g.form?.hasSheet?'将替换现有考核表':g.form?.direct!=null?'将替换已录入的分数':'待上级评分';
 return <div className="overlay modal-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}><section className="modal okr-import" role="dialog" aria-modal="true" aria-label="批量导入工作任务考核表"><div className="drawer-top"><h3><FileSpreadsheet size={16}/> 批量导入 {month} 工作任务考核表 <span>{forms.length} 人可导入</span></h3><button className="icon-button" aria-label="关闭" onClick={onClose}><X/></button></div>
  <div className="modal-content">{done&&<p className="notice-inline" role="status">{done}</p>}
   <ol className="okr-import-steps"><li><b>下载模板</b>：已列出你负责、本月可导入的员工。<button type="button" onClick={()=>download(sheetsWorkbookBytes([['工作任务考核表',workSheetTemplate(forms)]]),month+'_工作任务考核表模板.xlsx',XLSX)}><Download size={14}/>下载模板（Excel）</button></li>
    <li><b>填写任务</b>：一人多项任务就写多行，同一人的员工ID和姓名可以只写第一行。任务事项、权重、交付标准、时效要求必填；完成情况和自评可以留空由员工填写，上级评分可以留空由上级评。{WORK_SHEET_RULE}加权得分由系统计算。</li>
    <li><b>上传</b>填好的文件，或复制含表头的区域粘贴到下方。<div className="okr-import-input"><label className="okr-file"><input type="file" accept=".xlsx,.csv,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)file(f);e.target.value='';}}/><Upload size={14}/>{fileName||'选择文件（.xlsx / .csv）'}</label><textarea aria-label="粘贴考核表内容" value={paste} placeholder="或粘贴 Excel / 飞书表格内容" onChange={e=>P(e.target.value)}/><button type="button" disabled={!paste.trim()} onClick={()=>{F('');load(parseTableText(paste));}}>识别粘贴内容</button></div></li></ol>
   {error&&<p className="notice-inline is-error" role="alert">{error}</p>}
   {groups&&<div className="okr-import-preview"><p><b className="ok">{ok.length}</b> 人可导入{bad.length>0&&<>，<b className="warn">{bad.length}</b> 人有问题不会导入</>}。</p><div className="table-scroll"><table className="people-table"><thead><tr><th>员工</th><th>任务</th><th>权重合计</th><th>结果</th></tr></thead><tbody>{groups.map((g:Any)=><tr key={g.lines[0]} className={g.problems.length?'is-bad':''}><td><b>{g.name}</b>{g.form&&<small>{g.form.department}</small>}</td><td>{g.rows.length} 项<small>第 {g.lines[0]}{g.lines.length>1?'—'+g.lines[g.lines.length-1]:''} 行</small></td><td>{totalWeight(g.rows)}%</td><td>{g.problems.length?<><span className="badge returned"><i/>不能导入</span><small>{g.problems.slice(0,3).join('；')}{g.problems.length>3?'；等 '+g.problems.length+' 处':''}</small></>:<span className="badge accepted"><i/>{state(g)}</span>}</td></tr>)}</tbody></table></div></div>}
  </div><div className="modal-footer"><button onClick={onClose}>{done?'完成':'取消'}</button><button className="primary" disabled={busy||!ok.length} onClick={confirm}>导入 {ok.length} 人的考核表</button></div></section></div>;
}
