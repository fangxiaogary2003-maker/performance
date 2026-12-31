'use client';
import {ReviewSaveBar} from './review-parts';
import React,{useEffect,useState} from 'react';
import {Upload,Download,Plus,Trash2,Save,ClipboardPaste,PenLine} from 'lucide-react';
import {tasksOnly} from '../lib/module-policy.mjs';
import {WORK_SHEET_RULE,SHEET_TYPES,PRODUCTION_SHEET,typeName,productionGuideRows,sheetTypeProblem,rowsType,goalLabel,rowHasScore,sheetWorkValues,kpiGuideRows,scoreGuideRows,workSheetTemplate,workSheetTable,parseWorkSheetTable,fixPercentWeights,sheetProblems,rowWeighted,workSheetScore,sheetFilled,rowFilled,planLocked,keepFilled,ENTERED_BY} from '../lib/work-sheet.mjs';
import {parseTableText} from '../lib/hrbp-okr-import.mjs';
import {SheetGrid} from './sheet-grid';
import {ScoreCheck,useScoreCheck} from './score-check';
import {readFirstSheet,decodeText} from '../lib/xlsx-read.mjs';
import {sheetsWorkbookBytes,download} from '../lib/exports.mjs';
type Any=any;
const XLSX='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const r2=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
const time=(v:string)=>v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
const readTable=async(f:File)=>/\.xlsx$/i.test(f.name)?readFirstSheet(await f.arrayBuffer()):parseTableText(decodeText(await f.arrayBuffer()));
const totalWeight=(rows:Any[])=>r2(rows.reduce((n,r)=>n+(typeof r.weight==='number'&&Number.isFinite(r.weight)?r.weight:0),0));
const BLANK={title:'',weight:null,standard:'',due:'',result:'',finishedAt:'',selfTimeliness:null,selfQuality:null,selfNote:'',managerTimeliness:null,managerQuality:null,managerComment:'',source:''};
const BLANK_KPI={type:'kpi',title:'',weight:null,goal:'',standard:'',due:'',criteria:'',result:'',selfScore:null,selfNote:'',managerScore:null,managerComment:'',source:''};
const BLANK_PRODUCTION={type:'production',title:'',standard:'',goal:'',weight:null,result:'',managerScore:null};
const blank=(type:string):Any=>type==='production'?{...BLANK_PRODUCTION}:type==='kpi'?{...BLANK_KPI}:{...BLANK};
const editable=(rows:Any[])=>rows.map(r=>({...blank(r.type),...r}));
// 换指标类型：两种表共有的内容沿用，其余要重新填写。
const SHARED=['title','weight','standard','due','result','source'];
const convert=(rows:Any[],type:string)=>rows.map(r=>({...blank(type),...Object.fromEntries((type==='production'?['title','weight','standard','goal','result']:SHARED).map(k=>[k,r[k]??''])),...(r.id?{id:r.id}:{}),...(r.extra?{extra:r.extra}:{})}));
const dropsContent=(rows:Any[])=>rows.some(r=>Object.entries(r).some(([k,v])=>!SHARED.includes(k)&&!['id','type','extra'].includes(k)&&v!=null&&v!==''));
const downloadTemplate=(type:string,name:string,goal?:string)=>type==='production'?download(sheetsWorkbookBytes([[PRODUCTION_SHEET,workSheetTemplate(null,type)],['填写说明',productionGuideRows()]]),name+PRODUCTION_SHEET+'模板.xlsx',XLSX):download(sheetsWorkbookBytes([[type==='kpi'?'KPI指标考核表':'工作任务考核表',workSheetTemplate(null,type,goal)],['评分标准',type==='kpi'?kpiGuideRows():scoreGuideRows()]]),name+(type==='kpi'?'KPI指标考核表模板.xlsx':'工作任务考核表模板.xlsx'),XLSX);

// 只读明细：与导入模板同样的列，附加列排在最后。
export function WorkSheetDetail({sheet,waiting='待评分',goal,files}:Any){
 const total=workSheetScore(sheet);
 return <><SheetGrid rows={sheet.rows} waiting={waiting} goal={goal} files={files}/>
  {total!==null&&<p className="work-sheet-total">工作任务得分 <b>{r2(total)}</b> 分（10分制），换算百分制 <b>{r2(total*10)}</b> 分</p>}</>;
}
const SCORING=['managerTimeliness','managerQuality','managerScore','managerComment'],SCORE_KEYS:Any={result:'result',managerTimeliness:'timeliness',managerQuality:'quality',managerScore:'score',managerComment:'comment'};
// 上级逐项评分：在同一张表的上级列里填写；和综合素质一起提交。
export function WorkSheetScoring({sheet,work,setRow,disabled,goal}:Any){
 const rows=sheet.rows.map((r:Any)=>{const e=work?.find((x:Any)=>x.id===r.id)||{};return r.type==='production'?{...r,managerScore:e.score===''?null:e.score,result:e.result||''}:r.type==='kpi'?{...r,managerScore:e.score===''?null:e.score,managerComment:e.comment||''}:{...r,managerTimeliness:e.timeliness===''?null:e.timeliness,managerQuality:e.quality===''?null:e.quality,managerComment:e.comment||''};});
 const fields=rowsType(rows)==='production'?['result',...SCORING.slice(0,3)]:SCORING,done=rows.filter((r:Any)=>rowWeighted(r)!==null),sum=done.reduce((n:number,r:Any)=>n+rowWeighted(r)!,0);
 return <div data-score="工作任务"><SheetGrid rows={rows} can={(k:string)=>fields.includes(k)} need={fields.slice(0,rowsType(rows)==='production'?4:3)} goal={goal} disabled={disabled} set={(i:number,k:string,v:Any)=>setRow(rows[i].id,SCORE_KEYS[k],v??'')}/>
  <p className="work-sheet-total">已评 {done.length} / {rows.length} 项{done.length===rows.length&&<>，工作任务得分 <b>{r2(sum)}</b> 分（10分制），换算百分制 <b>{r2(sum*10)}</b> 分</>}</p></div>;
}
export const WorkSheetScoringSection=({a,no='',...rest}:Any)=><section className="sheet-section" id={'work-sheet-'+a.id}><div className="sheet-section-title"><div><h4>{no}工作任务 · 逐项评分</h4><p>{rowsType(a.workSheet.rows)==='production'?'填写每个考核项目的目标完成情况说明并打分，加权得分自动计算。':(rowsType(a.workSheet.rows)==='kpi'?'对照每项指标的评分标准和目标完成情况打分。':'对照交付标准和员工总结，给每项任务的时效和质量打分。')+WORK_SHEET_RULE}</p></div><span>{typeName(rowsType(a.workSheet.rows))} · {a.workSheet.rows.length} 项</span></div><WorkSheetScoring goal={goalLabel(a)} sheet={a.workSheet} {...rest}/></section>;

// 综合素质已关闭、只评工作任务时使用的单独评分表。
export function WorkSheetScoreForm({a,onAction,busy,canEdit,next}:Any){
 const initial=()=>sheetWorkValues(a.workSheet);
 const [work,W]=useState<Any[]>(initial),[dirty,D]=useState(false),key=a.workSheet.version+':'+(a.workSheet.scoredAt||''),check=useScoreCheck();
 useEffect(()=>{W(initial());D(false);},[key]);useDirty(dirty);
 async function submit(){if(!check.run())return;if(await onAction('scoreWorkSheet',{id:a.id,version:a.workSheet.version,rows:work},false)){D(false);check.done();}}
 return <ScoreCheck check={check} title={a.employeeName+' · 工作任务评分'}><form className="monthly-sheet-form" noValidate onSubmit={e=>{e.preventDefault();submit();}}><WorkSheetScoringSection a={a} work={work} disabled={!canEdit||busy||!sheetFilled(a.workSheet)} setRow={(id:string,k:string,v:Any)=>{W(work.map(r=>r.id===id?{...r,[k]:v}:r));D(true);}}/>{canEdit&&(sheetFilled(a.workSheet)?<ReviewSaveBar finished={next&&!check.open&&!dirty&&workSheetScore(a.workSheet)!==null?next:null} left={check.left} onNext={check.next} dirty={dirty} disabled={busy} onSubmit={submit} submitLabel="提交工作任务评分" hint="全部项目评完后提交。"/>:<p className="notice-inline">员工还没有填完完成情况和自评分，填完后即可评分。</p>)}</form></ScoreCheck>;
}
export function useDirty(dirty:boolean,on=true){
 useEffect(()=>{if(!on)return;(window as Any).__performanceSheetDirty=dirty;const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>{(window as Any).__performanceSheetDirty=false;window.removeEventListener('beforeunload',warn);};},[dirty,on]);
}

const PLAN=['title','weight','goal','standard','due','criteria'],SELF=['result','finishedAt','selfTimeliness','selfQuality','selfScore'];
// 考核单里的“工作任务考核表”：员工本人、直属上级或负责HRBP填写、导入；其他人只读。
// way：考评表维护中按所选方式显示，online 在线录入、excel 导入、copy 引用。
// setup：在考评表设置弹窗里使用，指标类型在弹窗表头下选择，内容由弹窗的“保存设置”一起保存。
export function WorkSheetSection({data,a,kind,onAction,busy,way='',setup}:Any){
 const access=a.workSheetAccess,standIn=kind==='hrbp'&&access?.standIn!==undefined,problem=standIn?access.standIn:kind==='manager'?access?.managerProblem===undefined?'只读':access.managerProblem:access?.kind===kind?access.problem:'只读',canEdit=!!access&&!problem,sheet=a.workSheet,month=data.cycles.find((c:Any)=>c.id===a.cycleId)?.month||'',hrbp=kind==='hrbp'&&!standIn,waiting=kind==='employee'&&!!a.setupGate,manager=kind==='manager'||waiting||standIn,plan=hrbp||manager,locked=kind==='employee'&&!waiting&&!!sheet&&(access?.locked??planLocked(sheet));
 const [rows,R]=useState<Any[]|null>(way==='online'&&canEdit&&!sheet?[blank(setup?.type)]:null),[baseVersion,BV]=useState(sheet?.version||0),[dirty,D]=useState(false),[error,E]=useState(''),[note,N]=useState(''),[paste,P]=useState<string|null>(null);
 const type=rows||sheet?rowsType(rows||sheet?.rows):tasksOnly(a)?'production':setup?setup.type:a.formPlan?.type||'okr',kpi=type==='kpi',production=type==='production',noun=production?'考核项目':kpi?'指标':'任务',goal=goalLabel(a);
 function switchType(next:string){if(next===type)return true;const list=rows||(sheet?editable(sheet.rows):null);if(!list)return true;if(!sheet&&!dirty){R([blank(next)]);return true;}if(next!=='production'&&dropsContent(list)&&!window.confirm('改为'+(SHEET_TYPES as Any)[next]+'后，名称、权重、交付标准、时间要求和完成情况会保留；目标、评分标准、自评和上级评分需要重新填写。确认更换？'))return false;if(!rows)BV(sheet?.version||0);R(convert(list,next));D(true);E('');return true;}
 // 附件随时上传、立即保存，显示以服务器上的为准。
 const files={formId:a.id,canEdit:canEdit&&kind==='employee'&&!waiting&&!production&&!!sheet,of:(r:Any)=>sheet?.rows.find((x:Any)=>x.id===r.id)?.files||[]};
 useDirty(dirty,!setup);const stale=rows!==null&&baseVersion!==(sheet?.version||0);
 const open=(next:Any[],changed:boolean)=>{R(editable(next));BV(sheet?.version||0);D(changed);E('');};
 const set=(i:number,k:string,v:Any)=>{R(rows!.map((r,n)=>n===i?{...r,[k]:v}:r));D(true);};
 const setExtra=(i:number,k:string,v:string)=>{R(rows!.map((r,n)=>n!==i?r:{...r,extra:(r.extra||[]).some(([x]:Any)=>x===k)?r.extra.map(([x,y]:Any)=>x===k?[x,v]:[x,y]):[...(r.extra||[]),[k,v]]}));D(true);};
 const add=()=>{R([...rows!,blank(type)]);D(true);};
 const can=(k:string)=>k==='weighted'?false:hrbp||k==='source'||(!locked&&PLAN.includes(k))||(!manager&&(SELF.includes(k)||k==='selfNote'));
 function load(table:Any[][]){
  E('');N('');try{const parsed=parseWorkSheetTable(table,{plan}),people=new Set(parsed.map((p:Any)=>p.personId||p.personName).filter(Boolean));
   if(people.size>1)throw Error('这份表里有多名员工，请只保留'+(plan?a.employeeName:'你自己')+'的任务');
   const own=data.people.find((p:Any)=>p.id===a.employeeId),who=parsed[0];if(who&&((who.personId&&who.personId!==a.employeeId)||(who.personName&&who.personName!==(own?.name||a.employeeName))))throw Error('表里写的员工不是'+a.employeeName+'，请核对文件');
   if(!parsed.length)throw Error('没有读到任务内容，请在模板表头下方填写');
   const mismatch=sheetTypeProblem(a,parsed.map((p:Any)=>p.row));if(mismatch)throw Error(mismatch);
   const read=fixPercentWeights(parsed.map((p:Any)=>hrbp?p.row:p.row.type==='production'?{...p.row,result:'',managerScore:null}:{...p.row,...(p.row.type==='kpi'?{managerScore:null}:{managerTimeliness:null,managerQuality:null}),managerComment:'',...(manager?{result:'',selfNote:'',...(p.row.type==='kpi'?{selfScore:null}:{finishedAt:'',selfTimeliness:null,selfQuality:null})}:{})})),next=plan?keepFilled(sheet?.rows,read):read;open(next,true);P(null);N('已读取 '+next.length+' 项'+(rowsType(next)==='production'?'考核项目':rowsType(next)==='kpi'?'KPI指标':'任务')+'，请核对后点'+(setup?'下方的“保存设置”':'“保存考核表”')+'。'+(waiting?'完成情况和自评要等HRBP确认后再填，这次没有带入。':production?'完成情况说明和评分由直属上级填写。':plan?'员工负责的部分由员工填写。':'上级评分由直属上级在系统里填写。'));
  }catch(e:Any){E(e.message||'无法读取，请使用导入模板');}
 }
 async function file(f:File){try{load(await readTable(f));}catch{E('无法读取文件，请使用导入模板（.xlsx）或 CSV');}}
 const clean=(list:Any[])=>list.map(({id,files,managerTimeliness,managerQuality,managerScore,managerComment,...r})=>hrbp?{...(id?{id}:{}),...r,...(r.type==='production'?{managerScore}:{...(r.type==='kpi'?{managerScore}:{managerTimeliness,managerQuality}),managerComment})}:locked||manager?{...(id?{id}:{}),...r}:r);
 const problems=rows&&rows.length?sheetProblems(clean(rows),{withManager:hrbp,plan}):[];
 // 弹窗内切换“Excel 导入 / 在线录入”时，已填内容保留。
 useEffect(()=>{if(!setup||!canEdit||sheet)return;if(way==='online'&&!rows){BV(0);R([blank(type)]);}else if(way!=='online'&&!dirty)R(null);},[way,!sheet]);
 useEffect(()=>{setup?.onChange({dirty,type});},[dirty,type]);
 useEffect(()=>{if(setup)setup.api.current={switchType,saved:()=>{R(null);D(false);E('');N('');},
  load:(next:Any[],message:string)=>{const now=dirty&&rows?rows:sheet?.rows||[];if(now.length&&!window.confirm(`引用后将替换当前的 ${now.length} 项。名称相同的，员工已填的内容会保留${now.some(rowHasScore)?'；已有的上级评分会清除，需要重新评分':''}。确认引用？`))return;open(keepFilled(sheet?.rows,next),true);N(message);setTimeout(()=>document.getElementById('work-sheet-'+a.id)?.scrollIntoView({behavior:'smooth',block:'start'}),50);},
  collect:()=>{
  if(stale)return {error:'考核表刚被更新，请先查看最新内容'};if(!rows?.length||problems.length){E(problems[0]||'请先填写任务');return {error:'工作任务考核表'+(problems.length?'还有 '+problems.length+' 处需要补充':'还没有内容')};}
  return {version:baseVersion,rows:clean(rows)};}};});
 async function save(){
  if(!rows||problems.length){E(problems[0]||'请先填写任务');return;}
  if(hrbp&&a.hrbpOkrEvaluation&&!window.confirm('这位员工已直接录入 '+a.hrbpOkrEvaluation.score+' 分。保存考核表后改按考核表计分，原分数保留在历史记录中。确认保存？'))return;
  if(await onAction('saveWorkSheet',{id:a.id,kind,version:baseVersion,rows:clean(rows)},false)){R(null);D(false);E('');N(production?'考核项目已保存。HRBP提交维护确认后，由直属上级填写完成情况并评分。':waiting?'任务已保存，直属上级和HRBP现在就能看到。HRBP确认前你可以继续修改；确认后，再填写完成情况和自评。':manager?'任务已保存，已同步到HRBP的考评表维护和员工的“我的绩效”；HRBP确认后由员工填写。':hrbp?rows.every(rowFilled)?'考核表已保存。':'考核表已保存。提交维护确认后，员工填写完成情况和自评。':'考核表已保存，已同步到HRBP的考评表维护。');}
 }
 if(!sheet&&(!canEdit||(way==='copy'&&!rows)))return null;
 const weight=rows?totalWeight(rows):sheet?totalWeight(sheet.rows):0;
 return <section className="sheet-section work-sheet" id={'work-sheet-'+a.id} aria-label="工作任务考核表"><div className="sheet-section-title"><div><h4>{production?PRODUCTION_SHEET:'工作任务考核表'}{!setup&&!production&&(sheet||rows)&&<small className="sheet-type">{typeName(type)}</small>}</h4><p>{production?(canEdit?'填写考核项目、指标定义、目标和权重，权重合计100%；目标完成情况说明和评分由直属上级填写，员工不用自评。':kind==='employee'?'考核项目由HRBP或直属上级设置，由直属上级填写完成情况并评分，你不用填写。':'考核项目、目标完成情况和上级评分。'):waiting?sheet?noun+'已录入。'+(canEdit?'HRBP确认考评表前可以修改，确认后不能再改，届时填写完成情况和自评。':'HRBP确认考评表后，再填写完成情况和自评。'):'先填报本期的'+(kpi?'考核指标、权重、目标、交付标准、时间要求和评分标准':'任务事项、权重、交付标准和时效要求')+'。保存后直属上级和HRBP可以同步查看，HRBP确认后再填写完成情况和自评。':locked?noun+(sheet.kind==='employee'||!data.pilot?'已由HRBP确认':'已由'+(sheet.kind==='manager'?'直属上级':'HRBP')+'录入')+'，请填写每项'+(kpi?'指标的目标完成情况和自评分。':'任务的完成情况、实际完成时间和自评分。'):kind==='employee'?'把本期的工作任务（OKR）或指标（KPI）、完成情况和自评填在这里，可以在线填写，也可以用 Excel 导入。上级会按这张表逐项评分。':standIn&&canEdit?'填写'+noun+'名称、权重、交付标准和时效要求，权重合计100%；完成情况和自评由员工填写，评分由直属上级填写。':manager&&canEdit?sheet?noun+'已录入。HRBP确认考评表前可以修改，确认后不能再改。员工填写完成情况和自评后，你再逐项评分。':'录入这位下属的'+(kpi?'考核指标、权重、目标、交付标准、时间要求和评分标准':'任务事项、权重、交付标准和时效要求')+'，保存后自动同步到HRBP的考评表维护；员工填写完成情况和自评后，你再逐项评分。':kind==='manager'&&problem&&problem!=='只读'?problem+'。员工填写完成情况和自评后，你再逐项评分。':hrbp?'填写'+(kpi?'考核指标、权重、目标、交付标准、时间要求和评分标准':'任务事项、权重、交付标准和时效要求')+'即可保存；完成情况和自评由员工填写，评分由直属上级填写，加权得分由系统计算。':'员工填写内容和上级评分。'}</p></div>{(rows||sheet)&&<span className={rows&&Math.abs(weight-100)>0.001?'weight-invalid':''}>权重合计 {weight}%</span>}</div>
  {note&&<p className="notice-inline" role="status">{note}</p>}{error&&<p className="notice-inline is-error" role="alert">{error}</p>}
  {stale&&<div className="sheet-warning">考核表刚被更新，你当前的填写仍保留。<button type="button" onClick={()=>{if(window.confirm('放弃当前填写，查看最新的考核表？')){R(null);D(false);}}}>查看最新内容</button></div>}
  {canEdit&&<div className="work-sheet-tools">
   {!rows&&(way==='online'||!way||sheet)&&<button type="button" className={sheet&&!(locked&&!sheetFilled(sheet))?'':'primary'} onClick={()=>open(sheet?.rows||[blank(type)],false)}><PenLine size={15}/>{locked?(sheetFilled(sheet)?'修改我的填写':'填写完成情况和自评'):sheet?(manager?'修改任务':'修改考核表'):waiting?'填报工作任务':'在线录入'}</button>}
   {(!way||way==='excel')&&!locked&&<><label className="okr-file"><input type="file" accept=".xlsx,.csv,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)file(f);e.target.value='';}}/><Upload size={14}/>导入 Excel</label>
   <button type="button" onClick={()=>P(paste===null?'':null)}><ClipboardPaste size={14}/>粘贴表格</button>{(production?['production']:Object.keys(SHEET_TYPES).filter(t=>!setup||t===type)).map(t=><button type="button" key={t} onClick={()=>downloadTemplate(t,month+'_',goal)}><Download size={14}/>{setup?'下载':''}{t==='production'?'':t==='kpi'?'KPI':'OKR'}模板</button>)}</>}
   {hrbp&&sheet&&!rows&&<button type="button" className="work-sheet-remove" disabled={busy} onClick={()=>{if(window.confirm('移除'+a.employeeName+'的考核表？内容和评分会保留在历史记录中，之后可以直接录入分数或重新导入。'))onAction('removeWorkSheet',{id:a.id,version:sheet.version},false);}}><Trash2 size={14}/>移除考核表</button>}
  </div>}
  {paste!==null&&canEdit&&<div className="work-sheet-paste"><textarea aria-label="粘贴考核表内容" placeholder="从 Excel 或飞书表格复制（包含表头），粘贴到这里" value={paste} onChange={e=>P(e.target.value)}/><button type="button" disabled={!paste.trim()} onClick={()=>load(parseTableText(paste))}>识别内容</button></div>}
  {rows&&canEdit?<>
   {!locked&&!setup&&!production&&<div className="sheet-types"><b>指标类型</b><div className="publish-scope" role="group" aria-label="指标类型">{Object.entries(SHEET_TYPES).map(([t,l])=><button type="button" key={t} className={type===t?'is-active':''} aria-pressed={type===t} onClick={()=>switchType(t)}>{l}</button>)}</div><small>{kpi?'按指标和目标考核，每项一个评分。':'按工作任务考核，每项评时效和质量。'}</small></div>}
   {manager&&sheet?.linkId&&<p className="notice-inline">这份任务由多维表格联动。在这里修改并保存后，表格更新不再覆盖。</p>}
   <div data-score={kind==='employee'&&!waiting?'工作任务':undefined}><SheetGrid files={files} goal={goal} rows={rows} can={can} need={plan?PLAN:locked?SELF:[...PLAN,...SELF]} set={set} setExtra={locked?undefined:setExtra} onAdd={locked||rows.length>=100?undefined:add} onRemove={locked?undefined:(i:number)=>{R(rows.filter((_,n)=>n!==i));D(true);}} waiting={kind==='employee'?'由上级填写':'待评分'}/></div>
   {!locked&&<button className="sheet-add" type="button" disabled={rows.length>=100} onClick={add}><Plus size={16}/>{production?'新增考核项目':'新增一项'+noun}</button>}
   {problems.length>0&&<details className="work-sheet-problems" open={problems.length<=4||undefined}><summary>还有 {problems.length} 处需要补充</summary><ul className="missing-list">{problems.map((p:string)=><li key={p}>{p}</li>)}</ul></details>}
   <div className="work-sheet-save"><small>{production?'考核项目、指标定义、目标、权重必填，权重合计100%。完成情况说明和评分可留给直属上级填写。':plan?(kpi?'考核指标、权重、目标、交付标准、时间要求、评分标准必填，权重合计100%。':'任务事项、权重、交付标准、时效要求必填，权重合计100%。')+(hrbp?'员工和上级部分可留空；'+WORK_SHEET_RULE:'完成情况和自评由员工填写。'):WORK_SHEET_RULE+'除数据来源外均为必填，权重合计100%。'}</small><button type="button" onClick={()=>{if(!dirty||window.confirm('放弃当前未保存的填写？')){R(null);D(false);E('');N('');}}}>{setup?'取消修改':'取消'}</button>{!setup&&<button type="button" className="primary" disabled={busy||stale||problems.length>0} onClick={save}><Save size={16}/>保存考核表</button>}</div>
  </>:sheet?<><WorkSheetDetail files={files} goal={goal} sheet={sheet} waiting={kind==='employee'&&a.status==='active'?'发布后可见':'待评分'}/><p className="subtle work-sheet-by">{sheet.importedByName||'—'}{sheet.kind&&'（'+(ENTERED_BY as Any)[sheet.kind]+'）'} 于 {time(sheet.at)} 保存{sheet.editedAt&&<>；{sheet.editedByName} 于 {time(sheet.editedAt)} 修改任务</>}{sheet.filledAt&&<>；{sheet.filledByName} 于 {time(sheet.filledAt)} 填写完成情况和自评</>}{sheet.scoredAt&&<>；{sheet.scoredByName} 于 {time(sheet.scoredAt)} {sheet.scoredKind==='hrbp'?'随表导入上级评分':'评分'}</>}。{kind==='employee'&&!waiting&&!production&&problem&&a.status==='active'&&problem!=='只读'?problem+'。':''} <button type="button" className="text-button" onClick={()=>download(sheetsWorkbookBytes([[production?PRODUCTION_SHEET:'工作任务考核表',workSheetTable(sheet,goal)]]),month+'_'+a.employeeName+'_'+(production?PRODUCTION_SHEET:'工作任务考核表')+'.xlsx',XLSX)}><Download size={14}/>下载 Excel</button></p></>:null}
 </section>;
}
