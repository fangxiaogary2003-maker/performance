'use client';
import React,{useEffect,useMemo,useState} from 'react';
import {Upload,Download,X,FileSpreadsheet,Plus,Trash2,Save,ClipboardPaste,PenLine} from 'lucide-react';
import {WORK_SHEET_RULE,SHEET_TYPES,rowsType,goalLabel,rowHasScore,sheetWorkValues,kpiGuideRows,scoreGuideRows,workSheetTemplate,workSheetTable,parseWorkSheetTable,fixPercentWeights,sheetProblems,rowWeighted,workSheetScore,workSheetForms,matchWorkSheets,sheetFilled,rowFilled,planLocked,keepFilled,ENTERED_BY,extraHeaders} from '../lib/work-sheet.mjs';
import {parseTableText} from '../lib/hrbp-okr-import.mjs';
import {SheetGrid} from './sheet-grid';
import {readFirstSheet} from '../lib/xlsx-read.mjs';
import {sheetsWorkbookBytes,download} from '../lib/exports.mjs';
type Any=any;
const XLSX='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const r2=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
const time=(v:string)=>v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
const readTable=async(f:File)=>/\.xlsx$/i.test(f.name)?readFirstSheet(await f.arrayBuffer()):parseTableText(await f.text());
const totalWeight=(rows:Any[])=>r2(rows.reduce((n,r)=>n+(typeof r.weight==='number'&&Number.isFinite(r.weight)?r.weight:0),0));
const BLANK={title:'',weight:null,standard:'',due:'',result:'',finishedAt:'',selfTimeliness:null,selfQuality:null,selfNote:'',managerTimeliness:null,managerQuality:null,managerComment:'',source:''};
const BLANK_KPI={type:'kpi',title:'',weight:null,goal:'',standard:'',due:'',criteria:'',result:'',selfScore:null,selfNote:'',managerScore:null,managerComment:'',source:''};
const blank=(type:string):Any=>type==='kpi'?{...BLANK_KPI}:{...BLANK};
const editable=(rows:Any[])=>rows.map(r=>({...blank(r.type),...r}));
// 换指标类型：两种表共有的内容沿用，其余要重新填写。
const SHARED=['title','weight','standard','due','result','source'];
const convert=(rows:Any[],type:string)=>rows.map(r=>({...blank(type),...Object.fromEntries(SHARED.map(k=>[k,r[k]])),...(r.id?{id:r.id}:{}),...(r.extra?{extra:r.extra}:{})}));
const dropsContent=(rows:Any[])=>rows.some(r=>Object.entries(r).some(([k,v])=>!SHARED.includes(k)&&!['id','type','extra'].includes(k)&&v!=null&&v!==''));
export const downloadTemplate=(type:string,name:string,forms:Any=null,goal?:string)=>download(sheetsWorkbookBytes([[type==='kpi'?'KPI指标考核表':'工作任务考核表',workSheetTemplate(forms,type,goal)],['评分标准',type==='kpi'?kpiGuideRows():scoreGuideRows()]]),name+(type==='kpi'?'KPI指标考核表模板.xlsx':'工作任务考核表模板.xlsx'),XLSX);

// 只读明细：与导入模板同样的列，附加列排在最后。
export function WorkSheetDetail({sheet,waiting='待评分',goal}:Any){
 const total=workSheetScore(sheet);
 return <><SheetGrid rows={sheet.rows} waiting={waiting} goal={goal}/>
  {total!==null&&<p className="work-sheet-total">工作任务得分 <b>{r2(total)}</b> 分（10分制），换算百分制 <b>{r2(total*10)}</b> 分</p>}</>;
}
const SCORING=['managerTimeliness','managerQuality','managerScore','managerComment'],SCORE_KEYS:Any={managerTimeliness:'timeliness',managerQuality:'quality',managerScore:'score',managerComment:'comment'};
// 上级逐项评分：在同一张表的上级列里填写；和综合素质一起提交。
export function WorkSheetScoring({sheet,work,setRow,disabled,goal}:Any){
 const rows=sheet.rows.map((r:Any)=>{const e=work?.find((x:Any)=>x.id===r.id)||{};return r.type==='kpi'?{...r,managerScore:e.score===''?null:e.score,managerComment:e.comment||''}:{...r,managerTimeliness:e.timeliness===''?null:e.timeliness,managerQuality:e.quality===''?null:e.quality,managerComment:e.comment||''};});
 const done=rows.filter((r:Any)=>rowWeighted(r)!==null),sum=done.reduce((n:number,r:Any)=>n+rowWeighted(r)!,0);
 return <><SheetGrid rows={rows} can={(k:string)=>SCORING.includes(k)} need={SCORING.slice(0,3)} goal={goal} disabled={disabled} set={(i:number,k:string,v:Any)=>setRow(rows[i].id,SCORE_KEYS[k],v??'')}/>
  <p className="work-sheet-total">已评 {done.length} / {rows.length} 项{done.length===rows.length&&<>，工作任务得分 <b>{r2(sum)}</b> 分（10分制），换算百分制 <b>{r2(sum*10)}</b> 分</>}</p></>;
}
export const WorkSheetScoringSection=({a,no='',...rest}:Any)=><section className="sheet-section" id={'work-sheet-'+a.id}><div className="sheet-section-title"><div><h4>{no}工作任务 · 逐项评分</h4><p>{rowsType(a.workSheet.rows)==='kpi'?'对照每项指标的评分标准和目标完成情况打分。':'对照交付标准和员工总结，给每项任务的时效和质量打分。'}{WORK_SHEET_RULE}</p></div><span>{(SHEET_TYPES as Any)[rowsType(a.workSheet.rows)]} · {a.workSheet.rows.length} 项</span></div><WorkSheetScoring goal={goalLabel(a)} sheet={a.workSheet} {...rest}/></section>;

// 综合素质已关闭、只评工作任务时使用的单独评分表。
export function WorkSheetScoreForm({a,onAction,busy,canEdit}:Any){
 const initial=()=>sheetWorkValues(a.workSheet);
 const [work,W]=useState<Any[]>(initial),[dirty,D]=useState(false),key=a.workSheet.version+':'+(a.workSheet.scoredAt||'');
 useEffect(()=>{W(initial());D(false);},[key]);useDirty(dirty);
 return <form className="monthly-sheet-form" onSubmit={async e=>{e.preventDefault();if(await onAction('scoreWorkSheet',{id:a.id,version:a.workSheet.version,rows:work},false))D(false);}}><WorkSheetScoringSection a={a} work={work} disabled={!canEdit||busy||!sheetFilled(a.workSheet)} setRow={(id:string,k:string,v:Any)=>{W(work.map(r=>r.id===id?{...r,[k]:v}:r));D(true);}}/>{canEdit&&(sheetFilled(a.workSheet)?<button className="primary" disabled={busy}><Save size={16}/>提交工作任务评分</button>:<p className="notice-inline">员工还没有填完完成情况和自评分，填完后即可评分。</p>)}</form>;
}
export function useDirty(dirty:boolean,on=true){
 useEffect(()=>{if(!on)return;(window as Any).__performanceSheetDirty=dirty;const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>{(window as Any).__performanceSheetDirty=false;window.removeEventListener('beforeunload',warn);};},[dirty,on]);
}

const PLAN=['title','weight','goal','standard','due','criteria'],SELF=['result','finishedAt','selfTimeliness','selfQuality','selfScore'];
// 考核单里的“工作任务考核表”：员工本人、直属上级或负责HRBP填写、导入；其他人只读。
// way：考评表维护中按所选方式显示，online 在线录入、excel 导入。
// setup：在考评表设置弹窗里使用，指标类型在弹窗表头下选择，内容由弹窗的“保存设置”一起保存。
export function WorkSheetSection({data,a,kind,onAction,busy,way='',setup}:Any){
 const access=a.workSheetAccess,problem=kind==='manager'?access?.managerProblem===undefined?'只读':access.managerProblem:access?.kind===kind?access.problem:'只读',canEdit=!!access&&!problem,sheet=a.workSheet,month=data.cycles.find((c:Any)=>c.id===a.cycleId)?.month||'',hrbp=kind==='hrbp',manager=kind==='manager',plan=hrbp||manager,locked=kind==='employee'&&planLocked(sheet);
 const [rows,R]=useState<Any[]|null>(way==='online'&&canEdit&&!sheet?[blank(setup?.type)]:null),[baseVersion,BV]=useState(sheet?.version||0),[dirty,D]=useState(false),[error,E]=useState(''),[note,N]=useState(''),[paste,P]=useState<string|null>(null);
 const type=rows||sheet||!setup?rowsType(rows||sheet?.rows):setup.type,kpi=type==='kpi',noun=kpi?'指标':'任务',goal=goalLabel(a);
 function switchType(next:string){if(next===type)return true;const list=rows||(sheet?editable(sheet.rows):null);if(!list)return true;if(!sheet&&!dirty){R([blank(next)]);return true;}if(dropsContent(list)&&!window.confirm('改为'+(SHEET_TYPES as Any)[next]+'后，名称、权重、交付标准、时间要求和完成情况会保留；目标、评分标准、自评和上级评分需要重新填写。确认更换？'))return false;if(!rows)BV(sheet?.version||0);R(convert(list,next));D(true);E('');return true;}
 useDirty(dirty,!setup);const stale=rows!==null&&baseVersion!==(sheet?.version||0);
 const open=(next:Any[],changed:boolean)=>{R(editable(next));BV(sheet?.version||0);D(changed);E('');};
 const set=(i:number,k:string,v:Any)=>{R(rows!.map((r,n)=>n===i?{...r,[k]:v}:r));D(true);};
 const setExtra=(i:number,k:string,v:string)=>{R(rows!.map((r,n)=>n!==i?r:{...r,extra:(r.extra||[]).some(([x]:Any)=>x===k)?r.extra.map(([x,y]:Any)=>x===k?[x,v]:[x,y]):[...(r.extra||[]),[k,v]]}));D(true);};
 const add=()=>{R([...rows!,blank(type)]);D(true);};
 const can=(k:string)=>k==='weighted'?false:hrbp||k==='source'||(!locked&&PLAN.includes(k))||(!manager&&(SELF.includes(k)||k==='selfNote'));
 function load(table:Any[][]){
  E('');N('');try{const parsed=parseWorkSheetTable(table,{plan}),people=new Set(parsed.map((p:Any)=>p.personId||p.personName).filter(Boolean));
   if(people.size>1)throw Error(hrbp?'这份表里有多名员工，请用“考评表维护”名单上方的“批量导入考核表”上传':'这份表里有多名员工，请只保留'+(manager?a.employeeName:'你自己')+'的任务');
   const own=data.people.find((p:Any)=>p.id===a.employeeId),who=parsed[0];if(who&&((who.personId&&who.personId!==a.employeeId)||(who.personName&&who.personName!==(own?.name||a.employeeName))))throw Error('表里写的员工不是'+a.employeeName+'，请核对文件');
   if(!parsed.length)throw Error('没有读到任务内容，请在模板表头下方填写');
   const read=fixPercentWeights(parsed.map((p:Any)=>hrbp?p.row:{...p.row,...(p.row.type==='kpi'?{managerScore:null}:{managerTimeliness:null,managerQuality:null}),managerComment:'',...(manager?{result:'',selfNote:'',...(p.row.type==='kpi'?{selfScore:null}:{finishedAt:'',selfTimeliness:null,selfQuality:null})}:{})})),next=plan?keepFilled(sheet?.rows,read):read;open(next,true);P(null);N('已读取 '+next.length+' 项'+(rowsType(next)==='kpi'?'KPI指标':'任务')+'，请核对后点'+(setup?'下方的“保存设置”':'“保存考核表”')+'。'+(plan?'员工负责的部分由员工填写。':'上级评分由直属上级在系统里填写。'));
  }catch(e:Any){E(e.message||'无法读取，请使用导入模板');}
 }
 async function file(f:File){try{load(await readTable(f));}catch{E('无法读取文件，请使用导入模板（.xlsx）或 CSV');}}
 const clean=(list:Any[])=>list.map(({id,managerTimeliness,managerQuality,managerScore,managerComment,...r})=>hrbp?{...r,...(r.type==='kpi'?{managerScore}:{managerTimeliness,managerQuality}),managerComment}:locked||manager?{...(id?{id}:{}),...r}:r);
 const problems=rows&&rows.length?sheetProblems(clean(rows),{withManager:hrbp,plan}):[];
 // 弹窗内切换“Excel 导入 / 在线录入”时，已填内容保留。
 useEffect(()=>{if(!setup||!canEdit||sheet)return;if(way==='online'&&!rows){BV(0);R([blank(type)]);}else if(way==='excel'&&!dirty)R(null);},[way,!sheet]);
 useEffect(()=>{setup?.onChange({dirty,type});},[dirty,type]);
 useEffect(()=>{if(setup)setup.api.current={switchType,saved:()=>{R(null);D(false);E('');N('');},collect:()=>{
  if(stale)return {error:'考核表刚被更新，请先查看最新内容'};if(!rows?.length||problems.length){E(problems[0]||'请先填写任务');return {error:'工作任务考核表'+(problems.length?'还有 '+problems.length+' 处需要补充':'还没有内容')};}
  return {version:baseVersion,rows:clean(rows)};}};});
 async function save(){
  if(!rows||problems.length){E(problems[0]||'请先填写任务');return;}
  if(hrbp&&a.hrbpOkrEvaluation&&!window.confirm('这位员工已直接录入 '+a.hrbpOkrEvaluation.score+' 分。保存考核表后改按考核表计分，原分数保留在历史记录中。确认保存？'))return;
  if(await onAction('saveWorkSheet',{id:a.id,kind,version:baseVersion,rows:clean(rows)},false)){R(null);D(false);E('');N(manager?'任务已保存，已同步到HRBP的考评表维护和员工的“我的绩效”。':hrbp?rows.every(rowFilled)?'考核表已保存。':'考核表已保存，已同步到员工的“我的绩效”，由员工填写完成情况和自评。':'考核表已保存，已同步到HRBP的考评表维护。');}
 }
 if(!sheet&&!canEdit)return null;
 const weight=rows?totalWeight(rows):sheet?totalWeight(sheet.rows):0;
 return <section className="sheet-section work-sheet" id={'work-sheet-'+a.id} aria-label="工作任务考核表"><div className="sheet-section-title"><div><h4>工作任务考核表{!setup&&(sheet||rows)&&<small className="sheet-type">{(SHEET_TYPES as Any)[type]}</small>}</h4><p>{locked?noun+'已由'+(sheet.kind==='manager'?'直属上级':'HRBP')+'录入，请填写每项'+(kpi?'指标的目标完成情况和自评分。':'任务的完成情况、实际完成时间和自评分。'):kind==='employee'?'把本期的工作任务（OKR）或指标（KPI）、完成情况和自评填在这里，可以在线填写，也可以用 Excel 导入。上级会按这张表逐项评分。':manager&&canEdit?'录入这位下属的'+(kpi?'考核指标、权重、目标、交付标准、时间要求和评分标准':'任务事项、权重、交付标准和时效要求')+'，保存后自动同步到HRBP的考评表维护；员工填写完成情况和自评后，你再逐项评分。':hrbp?'填写'+(kpi?'考核指标、权重、目标、交付标准、时间要求和评分标准':'任务事项、权重、交付标准和时效要求')+'即可保存；完成情况和自评由员工填写，评分由直属上级填写，加权得分由系统计算。':'员工填写内容和上级评分。'}</p></div>{(rows||sheet)&&<span className={rows&&Math.abs(weight-100)>0.001?'weight-invalid':''}>权重合计 {weight}%</span>}</div>
  {note&&<p className="notice-inline" role="status">{note}</p>}{error&&<p className="notice-inline is-error" role="alert">{error}</p>}
  {stale&&<div className="sheet-warning">考核表刚被更新，你当前的填写仍保留。<button type="button" onClick={()=>{if(window.confirm('放弃当前填写，查看最新的考核表？')){R(null);D(false);}}}>查看最新内容</button></div>}
  {canEdit&&<div className="work-sheet-tools">
   {!rows&&(way!=='excel'||sheet)&&<button type="button" className={sheet&&!(locked&&!sheetFilled(sheet))?'':'primary'} onClick={()=>open(sheet?.rows||[BLANK],false)}><PenLine size={15}/>{locked?(sheetFilled(sheet)?'修改我的填写':'填写完成情况和自评'):sheet?(manager?'修改任务':'修改考核表'):'在线录入'}</button>}
   {way!=='online'&&!locked&&<><label className="okr-file"><input type="file" accept=".xlsx,.csv,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)file(f);e.target.value='';}}/><Upload size={14}/>导入 Excel</label>
   <button type="button" onClick={()=>P(paste===null?'':null)}><ClipboardPaste size={14}/>粘贴表格</button>{Object.keys(SHEET_TYPES).filter(t=>!setup||t===type).map(t=><button type="button" key={t} onClick={()=>downloadTemplate(t,month+'_',null,goal)}><Download size={14}/>{setup?'下载':''}{t==='kpi'?'KPI':'OKR'}模板</button>)}</>}
   {hrbp&&sheet&&!rows&&<button type="button" className="work-sheet-remove" disabled={busy} onClick={()=>{if(window.confirm('移除'+a.employeeName+'的考核表？内容和评分会保留在历史记录中，之后可以直接录入分数或重新导入。'))onAction('removeWorkSheet',{id:a.id,version:sheet.version},false);}}><Trash2 size={14}/>移除考核表</button>}
  </div>}
  {paste!==null&&canEdit&&<div className="work-sheet-paste"><textarea aria-label="粘贴考核表内容" placeholder="从 Excel 或飞书表格复制（包含表头），粘贴到这里" value={paste} onChange={e=>P(e.target.value)}/><button type="button" disabled={!paste.trim()} onClick={()=>load(parseTableText(paste))}>识别内容</button></div>}
  {rows&&canEdit?<>
   {!locked&&!setup&&<div className="sheet-types"><b>指标类型</b><div className="publish-scope" role="group" aria-label="指标类型">{Object.entries(SHEET_TYPES).map(([t,l])=><button type="button" key={t} className={type===t?'is-active':''} aria-pressed={type===t} onClick={()=>switchType(t)}>{l}</button>)}</div><small>{kpi?'按指标和目标考核，每项一个评分。':'按工作任务考核，每项评时效和质量。'}</small></div>}
   <SheetGrid goal={goal} rows={rows} can={can} need={plan?PLAN:locked?SELF:[...PLAN,...SELF]} set={set} setExtra={locked?undefined:setExtra} onAdd={locked||rows.length>=100?undefined:add} onRemove={locked?undefined:(i:number)=>{R(rows.filter((_,n)=>n!==i));D(true);}} waiting={kind==='employee'?'由上级填写':'待评分'}/>
   {!locked&&<button className="sheet-add" type="button" disabled={rows.length>=100} onClick={add}><Plus size={16}/>新增一项{noun}</button>}
   {problems.length>0&&<details className="work-sheet-problems" open={problems.length<=4||undefined}><summary>还有 {problems.length} 处需要补充</summary><ul className="missing-list">{problems.map((p:string)=><li key={p}>{p}</li>)}</ul></details>}
   <div className="work-sheet-save"><small>{plan?(kpi?'考核指标、权重、目标、交付标准、时间要求、评分标准必填，权重合计100%。':'任务事项、权重、交付标准、时效要求必填，权重合计100%。')+(hrbp?'员工和上级部分可留空；'+WORK_SHEET_RULE:'完成情况和自评由员工填写。'):WORK_SHEET_RULE+'除数据来源外均为必填，权重合计100%。'}</small><button type="button" onClick={()=>{if(!dirty||window.confirm('放弃当前未保存的填写？')){R(null);D(false);E('');N('');}}}>{setup?'取消修改':'取消'}</button>{!setup&&<button type="button" className="primary" disabled={busy||stale||problems.length>0} onClick={save}><Save size={16}/>保存考核表</button>}</div>
  </>:sheet?<><WorkSheetDetail goal={goal} sheet={sheet} waiting={kind==='employee'&&a.status==='active'?'发布后可见':'待评分'}/><p className="subtle work-sheet-by">{sheet.importedByName||'—'}{sheet.kind&&'（'+(ENTERED_BY as Any)[sheet.kind]+'）'} 于 {time(sheet.at)} 保存{sheet.filledAt&&<>；{sheet.filledByName} 于 {time(sheet.filledAt)} 填写完成情况和自评</>}{sheet.scoredAt&&<>；{sheet.scoredByName} 于 {time(sheet.scoredAt)} {sheet.scoredKind==='hrbp'?'随表导入上级评分':'评分'}</>}。{kind==='employee'&&problem&&a.status==='active'&&problem!=='只读'?problem+'。':''} <button type="button" className="text-button" onClick={()=>download(sheetsWorkbookBytes([['工作任务考核表',workSheetTable(sheet,goal)]]),month+'_'+a.employeeName+'_工作任务考核表.xlsx',XLSX)}><Download size={14}/>下载 Excel</button></p></>:null}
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
 const goal=forms.every((f:Any)=>f.kind==='quarter')?'季度目标':forms.every((f:Any)=>f.kind==='monthly')?'月度目标':'考核目标';
 const state=(g:Any)=>rowHasScore(g.rows[0])?'含上级评分':!g.rows.every(rowFilled)?(g.form?.hasSheet?'将替换现有任务，员工已填内容保留':'任务已设，待员工填写'):g.form?.hasSheet?'将替换现有考核表':g.form?.direct!=null?'将替换已录入的分数':'待上级评分';
 return <div className="overlay modal-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}><section className="modal okr-import" role="dialog" aria-modal="true" aria-label="批量导入工作任务考核表"><div className="drawer-top"><h3><FileSpreadsheet size={16}/> 批量导入 {month} 工作任务考核表 <span>{forms.length} 人可导入</span></h3><button className="icon-button" aria-label="关闭" onClick={onClose}><X/></button></div>
  <div className="modal-content">{done&&<p className="notice-inline" role="status">{done}</p>}
   <ol className="okr-import-steps"><li><b>下载模板</b>：已列出你负责、本月可导入的员工。OKR任务和KPI指标分别用各自的模板，每人只用一种；没有填写内容的行不会导入。<span className="template-buttons">{Object.entries(SHEET_TYPES).map(([t,l])=><button type="button" key={t} onClick={()=>downloadTemplate(t,month+'_',forms,goal)}><Download size={14}/>{l}模板</button>)}</span></li>
    <li><b>填写内容</b>：一人多项就写多行，同一人的员工ID和姓名可以只写第一行。任务或指标、权重、目标、标准和时间要求必填；完成情况和自评可以留空由员工填写，上级评分可以留空由上级评。分数按<b>10分制</b>填写，说明见模板第二页；每人权重合计须为100%，上传后自动检查。{WORK_SHEET_RULE}加权得分由系统计算。</li>
    <li><b>上传</b>填好的文件，或复制含表头的区域粘贴到下方。<div className="okr-import-input"><label className="okr-file"><input type="file" accept=".xlsx,.csv,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)file(f);e.target.value='';}}/><Upload size={14}/>{fileName||'选择文件（.xlsx / .csv）'}</label><textarea aria-label="粘贴考核表内容" value={paste} placeholder="或粘贴 Excel / 飞书表格内容" onChange={e=>P(e.target.value)}/><button type="button" disabled={!paste.trim()} onClick={()=>{F('');load(parseTableText(paste));}}>识别粘贴内容</button></div></li></ol>
   {error&&<p className="notice-inline is-error" role="alert">{error}</p>}
   {groups&&<div className="okr-import-preview"><p><b className="ok">{ok.length}</b> 人可导入{bad.length>0&&<>，<b className="warn">{bad.length}</b> 人有问题不会导入</>}。</p><div className="table-scroll"><table className="people-table"><thead><tr><th>员工</th><th>任务</th><th>权重合计</th><th>结果</th></tr></thead><tbody>{groups.map((g:Any)=><tr key={g.lines[0]} className={g.problems.length?'is-bad':''}><td><b>{g.name}</b>{g.form&&<small>{g.form.department}</small>}</td><td>{rowsType(g.rows)==='kpi'?'KPI':'OKR'} {g.rows.length} 项{extraHeaders(g.rows).length>0&&<small>附加列：{extraHeaders(g.rows).join('、')}</small>}<small>第 {g.lines[0]}{g.lines.length>1?'—'+g.lines[g.lines.length-1]:''} 行</small></td><td>{totalWeight(g.rows)}%</td><td>{g.problems.length?<><span className="badge returned"><i/>不能导入</span><small>{g.problems.slice(0,3).join('；')}{g.problems.length>3?'；等 '+g.problems.length+' 处':''}</small></>:<span className="badge accepted"><i/>{state(g)}</span>}</td></tr>)}</tbody></table></div></div>}
  </div><div className="modal-footer"><button onClick={onClose}>{done?'完成':'取消'}</button><button className="primary" disabled={busy||!ok.length} onClick={confirm}>导入 {ok.length} 人的考核表</button></div></section></div>;
}
