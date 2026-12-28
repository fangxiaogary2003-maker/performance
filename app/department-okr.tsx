import React,{useEffect,useRef,useState} from 'react';
import {ScoreInput} from './score-input';
import {taskGuide} from '../lib/score-options.mjs';
import {Check,ChevronDown,ChevronRight,ExternalLink,FileUp,Link2,Plus,Save,X} from 'lucide-react';
import {appPath,workspaceHeaders} from '../lib/app-path.mjs';
import {contribution,linkedChildren,parseReviewChildren,parseReviewTasks,summarizeReview} from '../lib/department-review.mjs';

type Task={id:string,title:string,weight:number|null,problem?:string,pending?:{conflict:boolean},remote?:Rating,time:number|null,quality:number|null,progress?:string,evidence?:string,selfNote?:string,sourceUrl?:string,projectUrl?:string};
type Rating={time?:number|null,quality?:number|null,note?:string};
type Department={id:string,name:string,owner:string,group:string|null,groupRevision:number,editable:boolean,version:number,updatedBy?:string,updatedAt?:string,
  sync?:{busy?:boolean,checkedAt?:string,error?:string,state?:string,score?:number|null,locked?:boolean,sourceUrl:string,problem?:string},
  record:{tasks:Task[],ratings:Record<string,Rating>,children?:Record<string,any[]>,taskLinks?:Record<string,any>,excluded?:any[],payrollUrl?:string}};
type Data={month:string,groups:string[],departments:Department[],admin:boolean,candidates:{id:string,name:string,dept:string,existing:boolean}[]};
type Editor={action:'add'|'regroup'|'import'|'links'|'children'|'payroll',task?:Task};
const numberLabel=(n:number|null)=>n==null?'—':n.toFixed(2);
const savedAt=(at:string)=>new Date(at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
function Link({url,children}:{url?:string,children:React.ReactNode}){
  return url && /^https:\/\//i.test(url)?<a href={url} target="_blank" rel="noreferrer noopener">{children} <ExternalLink size={13}/></a>:null;
}
function EditDialog({editor,dept,data,group,submit,close,busy,error}:any){
  const {action,task}=editor;
  const [query,search]=useState('');
  const [picked,pick]=useState<string[]>([]);
  const options=action!=='add'?[]:(data as Data).candidates.filter(p=>(p.name+' '+p.dept).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>Number(b.existing)-Number(a.existing)||a.name.localeCompare(b.name,'zh-CN'));
  const ref=useRef<HTMLDialogElement>(null);
  const config=dept?.record.taskLinks?.[task?.id];
  const [input,setInput]=useState<string>(action==='links'?(config?.children||[]).map((c:any)=>[c.title,c.url].join('\t')).join('\n'):'');
  const [replace,setReplace]=useState(false);
  const [problem,setProblem]=useState('');
  const titles:Record<string,string>={add:group+' · 添加人员',regroup:'调整部门',import:'导入月度考核项',children:'关联子任务',links:'设置任务关联',payroll:'设置工资任务项链接'};
  useEffect(()=>{ref.current?.showModal();},[]);
  function save(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setProblem('');
    const b:any={...Object.fromEntries(new FormData(event.currentTarget)),action,taskId:task?.id,input,replace};
    try{
      if(action==='add'){
        if(!picked.length||picked.length>100)throw Error('请一次选择 1 至 100 位负责人');
        return submit({action,group,ownerIds:picked});
      }
      if(action==='regroup')return submit({action,group:b.group==='remove'?null:b.group,groupRevision:dept.groupRevision});
      if(action==='import'){
        const tasks=parseReviewTasks(input);
        const existing=new Map<string,Task>(replace?[]:dept.record.tasks.map((t:Task)=>[t.id,t]));
        tasks.forEach((t:Task)=>existing.set(t.id,t));
        const total=[...existing.values()].reduce((sum,t)=>sum+t.weight,0);
        if(!window.confirm(dept.name+' · '+data.month+' 将'+(replace?'替换':'合并')+'导入 '+tasks.length+' 项，导入后共 '+existing.size+' 项，权重合计 '+Number(total.toFixed(4))+'%。确认保存吗？'))return;
      }
      if(action==='children')parseReviewChildren(input);
      submit(b);
    }catch(e:any){setProblem(e.message);}
  }
  return <dialog className="dor-dialog" ref={ref} aria-labelledby="dor-title" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onSubmit={save}>
      <div className="dor-line"><h3 id="dor-title">{titles[action]}</h3><button type="button" aria-label="关闭" className="icon-button" onClick={close} disabled={busy}><X size={18}/></button></div>
      {action==='add'?<>
        <p>从当月可考核人员中选择。名单跨月沿用，已有任务和评分会保留。</p>
        <label>搜索人员<input type="search" placeholder="输入姓名或部门" value={query} onChange={e=>search(e.target.value)}/></label>
        <div className="dor-people" role="group" aria-label="可添加的负责人">
          {options.map(p=><label className="dor-check" key={p.id}>
            <input type="checkbox" checked={picked.includes(p.id)} disabled={busy||(picked.length>=100&&!picked.includes(p.id))} onChange={e=>pick(e.target.checked?[...picked,p.id]:picked.filter(id=>id!==p.id))}/>
            <span>{p.name}<small>{p.dept}</small></span>{p.existing&&<small>待归组</small>}
          </label>)}
          {!options.length&&<p className="dor-empty">{query?'没有匹配的人员':'暂无可添加人员，请核对当月 OKR 参评名单。'}</p>}
        </div>
        <small role="status">已选 {picked.length} 人 · {picked.length>=100?'每次最多添加 100 人':'已归组人员可在详情中调整部门'}</small>
      </>:action==='regroup'?<>
        <p>{dept.owner} · {dept.name}　当前{dept.group?'属于'+dept.group:'待归组'}</p>
        <label>调整至<select name="group" defaultValue="" required>
          <option value="" disabled>请选择部门</option>
          {data.groups.filter((g:string)=>g!==dept.group).map((g:string)=><option value={g} key={g}>{g}</option>)}
          {dept.group&&<option value="remove">移出部门</option>}
        </select></label>
        <p>调整适用于所有月份，不改变评分权限。移出后已有任务可在“待归组”中查看，飞书同步保持不变。</p>
      </>:<p>{[data.month,dept?.name,dept?.owner,task?.title].filter(Boolean).join(' · ')}</p>}
      {action==='import'&&<>
        <label>从表格复制以下列，用制表符分隔
          <small>源记录ID　任务事项　权重　时效自评　质量自评　完成情况　成果或凭证　自评说明</small>
          <textarea value={input} onChange={e=>setInput(e.target.value)} rows={6} placeholder="每行一项，前三列必填。权重可以填 25% 或 25。" required/></label>
        {dept.record.tasks.length>0&&<label className="dor-check"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>替换本月任务清单（默认按记录 ID 合并）</label>}
        <small>导入会更新相同 ID 的任务明细，保留已有上级评分。请勿重复导入子任务。</small></>}
      {action==='children'&&<label>从表格复制子任务，每行一条
        <small>子任务记录ID　任务名称　完成情况　成果或凭证　飞书链接</small>
        <textarea value={input} onChange={e=>setInput(e.target.value)} rows={6} placeholder="前两列必填，列间用制表符分隔。子任务仅供查阅。" required/></label>}
      {(action==='payroll'||action==='links')&&<label>{action==='payroll'?'当月工资任务项链接':'飞书任务记录链接'}<input type="url" name="url" placeholder="https://…" maxLength={2048} defaultValue={action==='payroll'?dept.record.payrollUrl:config?.url||task?.sourceUrl}/></label>}
      {action==='links'&&<label>补充子任务<textarea rows={4} placeholder="每行一条，名称后可用制表符添加链接" value={input} onChange={e=>setInput(e.target.value)}/></label>}
      {(problem||error)&&<p className="dor-error" role="alert">{problem||error}</p>}
      <div className="dor-actions"><button type="button" onClick={close} disabled={busy}>取消</button><button className="primary" disabled={busy||(action==='add'&&(!picked.length||picked.length>100))}>{busy?'保存中…':action==='add'?'确认添加':action==='import'?'核对并导入':'保存'}</button></div>
    </form>
  </dialog>;
}

export function DepartmentOkr({actor,month}:{actor:string,month:string}){
  const [data,setData]=useState<Data|null>(null),[selected,select]=useState(''),[error,setError]=useState('');
  const [group,setGroup]=useState('');
  const [changes,setChanges]=useState<Record<string,Rating>>({}),[busy,setBusy]=useState(false),[editor,setEditor]=useState<Editor|null>(null);
  const [opened,expand]=useState<Set<string>>(new Set());
  const [invalid,setInvalid]=useState<Set<string>>(new Set());
  const lock=useRef(false);
  const endpoint=appPath('/api/department-reviews');
  const dept=data?.departments.find(d=>d.id===selected);
  const dirty=Object.keys(changes).length>0 || invalid.size>0;
  const record=dept && {...dept.record,ratings:{...dept.record.ratings,...changes}};
  const summary=record && summarizeReview(record);
  const detail=useRef<HTMLElement>(null);
  async function request(url:string,body?:any,signal?:AbortSignal){
    const response=await fetch(url,{headers:workspaceHeaders(actor),cache:'no-store',signal,...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'操作失败，请重试');
    return result;
  }
  function display(value:Data,id:string,preferred:string){
    const found=value.departments.find(d=>d.id===id);
    const active=found?.group||preferred||value.departments.find(d=>d.group)?.group||value.groups[0];
    setData(value);setGroup(active);
    select(found?.id||value.departments.find(d=>d.group===active)?.id||'');
  }
  async function load(id='',signal?:AbortSignal,preferred=group){
    setError('');
    try{
      const value:Data=await request(endpoint+'?month='+encodeURIComponent(month),undefined,signal);
      if(signal?.aborted)return;
      display(value,id,preferred);
      setChanges({});setInvalid(new Set());expand(new Set());
    }catch(e:any){if(!signal?.aborted)setError(e.message);}
  }
  useEffect(()=>{const controller=new AbortController();load('',controller.signal);return()=>controller.abort();},[month,actor]);
  useEffect(()=>{
    if(!dept?.sync||dirty||busy||editor||error)return;
    const controller=new AbortController();
    const refresh=async()=>{
      if(document.hidden||lock.current||detail.current?.contains(document.activeElement)&&document.activeElement?.matches('input,textarea'))return;
      try{
        const value:Data=await request(endpoint+'?month='+encodeURIComponent(month),undefined,controller.signal);
        if(!controller.signal.aborted&&!lock.current)display(value,selected,group);
      }catch(e:any){if(!controller.signal.aborted)setError(e.message);}
    };
    const timer=setInterval(refresh,dept.sync.busy||dept.record.tasks.some(t=>t.pending)?5000:15000);
    return()=>{clearInterval(timer);controller.abort();};
  },[month,actor,selected,dept,group,dirty,busy,editor,error]);
  useEffect(()=>{
    if(!dirty&&!busy)return;
    (window as any).__departmentReviewDirty=true;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>{delete (window as any).__departmentReviewDirty;window.removeEventListener('beforeunload',warn);};
  },[dirty,busy]);
  async function send(body:any){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{
      const result=await request(endpoint,{...body,id:dept?.id,month,version:dept?.version});
      if(body.action==='add'||body.action==='regroup'){await load(result.group?result.id:'',undefined,result.group||group);}
      else{
        setData(prev=>prev&&({...prev,departments:prev.departments.map(d=>d.id===result.id?{...d,...result}:d)}));
        if(body.action==='rate'){
          // Keep newer keystrokes made while this request was in flight.
          setChanges(prev=>Object.fromEntries(Object.entries(prev).filter(([id,r])=>changes[id]!==r)));
        }
        if(body.action==='children'||body.action==='links')expand(prev=>new Set(prev).add(body.taskId));
      }
      setEditor(null);
    }catch(e:any){setError(e.message);}
    finally{setBusy(false);lock.current=false;}
  }
  const save=()=>send({action:'rate',ratings:Object.entries(changes).map(([id,r])=>({id,...r}))});
  useEffect(()=>{
    if(!dirty||invalid.size||busy||error||editor)return;
    const timer=setTimeout(save,900);return()=>clearTimeout(timer);
  },[changes,busy,invalid,error,editor]);
  function open(e:Editor){setError('');setEditor(e);}
  function choose(id:string,nextGroup=group,scroll=true){
    if(busy || (id!==selected&&dirty&&!window.confirm('评分尚未保存，确定放弃本次修改并切换吗？')))return;
    setGroup(nextGroup);
    if(id!==selected){select(id);setChanges({});setError('');setInvalid(new Set());expand(new Set());}
    if(scroll)requestAnimationFrame(()=>detail.current?.scrollIntoView({block:'start',behavior:'smooth'}));
  }
  function edit(id:string,field:string,val:string,bad=false){
    const key=id+':'+field;
    setInvalid(prev=>{const next=new Set(prev);if(bad)next.add(key);else next.delete(key);return next;});
    setChanges(prev=>({...prev,[id]:{...(prev[id]||dept?.record.ratings[id]),[field]:field==='note'?val:val===''?null:Number(val)}}));
  }
  if(!data)return <section className="panel dor-empty">{error?<><p role="alert">{error}</p><button onClick={()=>load()}>重新加载</button></>:'正在加载部门评分…'}</section>;
  const blocked=busy||dirty;
  const members=data.departments.filter(d=>d.group===group);
  const pending=data.departments.filter(d=>!d.group);
  return <div className="dor">
    <section className="panel">
      <div className="dor-line dor-head dor-toolbar">
        <div className="dor-groups" role="group" aria-label="负责人所属部门">
          {data.groups.map(g=>{
            const people=data.departments.filter(d=>d.group===g);
            return <button key={g} aria-pressed={g===group} disabled={busy}
              onClick={()=>{if(g!==group||!dept?.group)choose(people[0]?.id||'',g,false);}}>
              {g}<span>{people.length} 人</span>
            </button>;
          })}
        </div>
        {data.admin&&<button className="primary" onClick={()=>open({action:'add'})} disabled={blocked}><Plus size={15}/>添加人员</button>}
      </div>
      {members.length>0?<div className="dor-grid">
        <div className="dor-columns"><span>负责人 / 所属团队</span><span>评分进度</span><span>权重合计</span><span>百分制总分</span><span>状态</span><span/></div>
        {members.map(d=>{
          const active=d.id===selected,r=active?summary!:summarizeReview(d.record);
          return <button key={d.id} className="dor-columns" aria-pressed={active} onClick={()=>choose(d.id)} disabled={busy}>
            <span><strong>{d.owner}</strong><small>{d.name}</small></span>
            <span><progress max={r.size||1} value={r.count}/>{r.count} / {r.size}</span>
            <span className={r.size&&!r.valid?'dor-warn':''}>{r.size?r.weight+'%':'—'}</span>
            <strong>{numberLabel(r.total)}</strong>
            <span><b className={'dor-pill '+(r.total!=null?'ok':r.size&&!r.valid?'warn':'')}>{d.sync?.locked?'已确认':d.sync?.error?'同步异常':d.record.tasks.some(t=>t.pending?.conflict)?'评分冲突':d.record.tasks.some(t=>t.pending)?'待同步':r.status}</b></span>
            <ChevronRight size={17}/></button>;
        })}
      </div>:<p className="dor-empty dor-no-members">{group}本月暂无{data.admin?'负责人。点击“添加人员”选择负责人。':'可查看的负责人。'}</p>}
      {pending.length>0&&<details className="dor-pending" open={!data.departments.some(d=>d.group)||!!(dept&&!dept.group)}>
        <summary>待归组 · {pending.length} 人</summary>
        <p>{data.admin?'点姓名查看已有任务，或通过“添加人员”将负责人归入所选部门。':'点击姓名查看原任务，归组由管理员处理。'}</p>
        <div>{pending.map(d=><button key={d.id} disabled={busy} aria-pressed={d.id===selected} onClick={()=>choose(d.id)}>
          {d.owner}<small>{d.name}</small><ChevronRight size={14}/>
        </button>)}</div>
      </details>}
    </section>
    {!editor&&error&&<div role="alert" className="dor-error">{error} <button onClick={()=>{if(!dirty||window.confirm('重新载入会丢弃尚未保存的评分，确定继续吗？'))load(selected);}}>重新载入</button></div>}
    {dept&&record&&summary&&<section ref={detail} className="panel dor-review" key={dept.id}>
      <div className="dor-line dor-head">
        <div><h3>{dept.owner} <small>{dept.group||'待归组'} · {dept.name} · {month}</small></h3>
        <p>上级时效、质量各占 50%，每项 0–10 分。展开任务可查阅明细，子任务不重复计分。</p></div>
        <div className="dor-actions">
          {data.admin&&<button disabled={blocked} onClick={()=>open({action:'regroup'})}>调整部门</button>}
          {dept.sync?<Link url={dept.sync.sourceUrl}>打开飞书原表</Link>:dept.editable&&<button disabled={blocked} onClick={()=>open({action:'import'})}><FileUp size={15}/>导入任务</button>}
        </div>
      </div>
      {dept.sync&&<div className="dor-sync" role="status">
        <div><strong>飞书双向同步</strong> · {dept.sync.locked?'管理员已确认，分数已锁定':dept.sync.busy?'同步中…':dept.sync.error|| (dept.sync.checkedAt?'已核对 '+savedAt(dept.sync.checkedAt):'等待自动核对')}
          <small>每分钟检查原表。每项的两列上级评分填齐后自动写回，评语仅保存在绩效系统。</small>
        </div>
        <div><strong>个人 OKR　{numberLabel(dept.sync.score??null)}</strong>
          <small>{dept.sync.locked?'已确认':dept.sync.state==='pending'?'待管理员确认':dept.sync.problem?.replace(/^rec[a-zA-Z0-9_-]+：/,'')||'等待来源评分'}</small>
        </div>
      </div>}
      {summary.size>0&&!summary.valid&&<p className="dor-warning">{record.tasks.some(t=>t.problem)?'部分任务待核对，请查看下方提示。':('已填权重合计 '+summary.weight+'%，请补齐每项权重并核对至 100% 后再查看总分。')}</p>}
      {record.tasks.length===0?<p className="dor-empty">{dept.sync?'本月暂无已纳入的飞书任务。':'本月尚未导入任务。'}{dept.editable&&!dept.sync?'可从飞书表格复制明细，点击“导入任务”。':''}</p>:
        <div className="dor-table"><table>
          <thead><tr><th>任务事项</th><th>权重</th><th>自评 · 时效 / 质量</th><th>上级时效</th><th>上级质量</th><th>上级评语</th><th>加权分</th></tr></thead>
          <tbody>{record.tasks.map(t=>{
            const rating=record.ratings[t.id]||{},active=opened.has(t.id),children=linkedChildren(record,t.id);
            const url=record.taskLinks?.[t.id]?.url||t.sourceUrl;
            return <React.Fragment key={t.id}>
              <tr><td><button className="dor-task" aria-expanded={active} onClick={()=>expand(prev=>{const next=new Set(prev);if(active)next.delete(t.id);else next.add(t.id);return next;})}>
                {active?<ChevronDown size={16}/>:<ChevronRight size={16}/>}<span>{t.title}{!!children.length&&<small>{children.length} 条子任务</small>}</span>
              </button>{t.progress&&<small className="dor-text">{t.progress}</small>}</td>
              <td>{t.weight==null?'待填写':t.weight+'%'}</td><td>{t.time??'—'} / {t.quality??'—'}</td>
              {(['time','quality'] as const).map(field=><td key={field}>
                <ScoreInput guide={taskGuide(field==='time'?'timeliness':'quality')} disabled={!dept.editable||!!t.problem||!!t.pending?.conflict||!!(dept.sync&&!t.remote)}
                  label={t.title+(field==='time'?' 上级时效':' 上级质量')} value={rating[field]}
                  onChange={(v:number|'')=>edit(t.id,field,String(v),false)}/>
              </td>)}
              <td><textarea aria-label={t.title+' 上级评语'} rows={2} maxLength={2000} placeholder="选填" disabled={!dept.editable||!!t.problem||!!t.pending?.conflict||!!(dept.sync&&!t.remote)} value={rating.note??''} onChange={e=>edit(t.id,'note',e.target.value)}/></td>
              <td><strong>{numberLabel(contribution(t,rating))}</strong></td></tr>
              {(t.problem||t.pending)&&<tr><td colSpan={7} className="dor-sync-note">
                {t.problem|| (t.pending?.conflict?
                  <><b>两端评分有变化</b>　飞书时效 / 质量为 {t.remote?.time??'—'} / {t.remote?.quality??'—'}，系统分数见上方。
                    {dept.editable&&<><button disabled={blocked} onClick={()=>send({action:'resolve',taskId:t.id,keep:'sheet'})}>采用飞书评分</button>
                    <button disabled={blocked} onClick={()=>send({action:'resolve',taskId:t.id,keep:'local'})}>保留系统评分并写回</button></>}</>:
                  rating.time==null||rating.quality==null?'草稿已保存，两项填齐后写回飞书。':'评分已保存，等待飞书读回核对。')}
              </td></tr>}
              {active&&<tr><td colSpan={7} className="dor-detail">
                <div className="dor-line"><strong>完成情况与凭证</strong>
                  <div className="dor-actions"><Link url={url}>飞书任务记录</Link><Link url={t.projectUrl}>关联周报</Link>
                  {dept.editable&&<><button disabled={blocked} onClick={()=>open({action:'links',task:t})}><Link2 size={14}/>设置关联</button>
                    <button disabled={blocked} onClick={()=>open({action:'children',task:t})}>导入子任务</button></>}</div>
                </div>
                <p>{t.progress||'暂无进度说明'}</p>
                {t.evidence&&<p>{t.evidence}</p>}{t.selfNote&&<p>自评说明 · {t.selfNote}</p>}
                {!!children.length&&<ol>{children.map((c:any,i:number)=><li key={i}>
                  {c.url?<Link url={c.url}>{c.title}</Link>:<b>{c.title}</b>} {c.status&&<small>{c.status}</small>}{c.evidence&&<p>{c.evidence}</p>}
                </li>)}</ol>}
              </td></tr>}
            </React.Fragment>;
          })}</tbody>
        </table></div>}
      {!!record.excluded?.length&&<details><summary>未纳入考核的源记录 · {record.excluded.length} 条</summary><ol>{record.excluded.map((item,i)=><li key={i}><Link url={item.url}>{item.title}</Link> · {item.reason}</li>)}</ol></details>}
      <div className="dor-head">
        <h3>月度汇总 <small>{dept.name} · {dept.owner}</small></h3>
        <dl className="dor-results">
          <div><dt>已评任务</dt><dd>{summary.count} / {summary.size}</dd></div>
          <div><dt>权重合计</dt><dd>{summary.size?summary.weight+'%':'—'}</dd></div>
          <div><dt>加权自评（参考）</dt><dd>{numberLabel(summary.self)}</dd></div>
          <div><dt>百分制总分</dt><dd>{numberLabel(summary.total)}</dd></div>
          <div><dt>工资任务项</dt><dd>{record.payrollUrl?<Link url={record.payrollUrl}>打开链接</Link>:'未关联'}
            {dept.editable&&<button className="text-button" disabled={blocked} onClick={()=>open({action:'payroll'})}>设置</button>}</dd></div>
        </dl>
        <p>{dept.sync?'个人 OKR 以飞书读回的百分制得分为准，管理员确认后锁定。工资数据不会自动修改。':'这里的分数用于部门负责人评分汇总。个人绩效单和工资数据不会自动改写。'}</p>
      </div>
      <div className="dor-line dor-save"><span role="status">{invalid.size?'请填写 0–10 分，最多一位小数':!dept.editable?'只读':busy?'正在保存…':error&&dirty?'保存失败，请核对提示':dirty?'有未保存的评分':dept.updatedBy==='源文件'?'已导入月度快照':dept.updatedAt?<><Check size={16}/> {dept.updatedBy} 已保存 · {savedAt(dept.updatedAt)}</>:'等待导入'}</span>
      {dept.editable&&<button disabled={busy||!dirty||invalid.size>0} className="primary" onClick={save}><Save size={15}/>保存评分</button>}</div>
    </section>}
    {editor&&<EditDialog group={group} editor={editor} dept={dept} data={data} submit={send} close={()=>{setEditor(null);setError('');}} busy={busy} error={error}/>}
  </div>;
}
