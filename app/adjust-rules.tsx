'use client';
import React,{useEffect,useState} from 'react';
import {PenLine,Plus,Minus,Save,Trash2,X} from 'lucide-react';
import {ADJUST_LIMIT,MAX_EXTRA,normalizeRules,ruleEffect} from '../lib/score-adjust.mjs';
type Any=any;
const KIND:Any={plus:'加分',minus:'减分'};
const typeOf=(r:Any)=>r.effect==='zero'?'zero':r.kind,TYPES:Any={plus:{kind:'plus',effect:'points'},minus:{kind:'minus',effect:'points'},zero:{kind:'minus',effect:'zero'}};
// 考评表维护：统一加减分规则。所有员工类别和考核类别共用一份，HRBP可以修改文字；额外的加减分项在单个员工的考评表里添加。
export function AdjustRulesPanel({data,onAction,busy}:Any){
 const [open,O]=useState(false),x=data.adjustRules;if(!x)return null;
 return <section className="panel"><div className="panel-heading"><h3>统一加减分规则 <span>{x.rules.length} 条 · 所有员工类别、考核类别均适用</span></h3>{x.canEdit&&<button disabled={busy} onClick={()=>O(true)}><PenLine size={14}/>修改文字</button>}</div>
  <div className="form-template"><p className="subtle">在绩效总分的基础上加减。直属上级或部门负责人可以建议，HRBP 填写或采纳后计入。严重违规、触碰季度考核红线项直接判 0 分，不论其他得分和加分。要给某位员工额外添加加减分项，请在上方名单点“设置”，在该员工的考评表里添加。</p>
   <div className="table-scroll"><table className="people-table rule-table"><thead><tr><th>类别</th><th>规则</th><th>适用情形</th><th>计分</th></tr></thead><tbody>{x.rules.map((r:Any)=><tr key={r.id}><td><b className={'adjust-'+r.kind}>{KIND[r.kind]}</b></td><td><b>{r.name}</b>{r.only==='quarter'&&<small className="rule-only">仅季度考核</small>}</td><td className="rule-text">{r.text}</td><td>{ruleEffect(r)}</td></tr>)}</tbody></table></div>
   {x.at&&<p className="subtle">{x.byName?x.byName+' ':''}于 {new Date(x.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})} 更新</p>}</div>
  {open&&<RulesDialog x={x} busy={busy} onAction={onAction} onClose={()=>O(false)}/>}</section>;
}
function RulesDialog({x,busy,onAction,onClose}:Any){
 const [rows,R]=useState<Any[]>(()=>structuredClone(x.rules)),[from]=useState(x.at),[error,E]=useState('');
 const dirty=JSON.stringify(rows)!==JSON.stringify(x.rules),close=()=>{if(!dirty||window.confirm('放弃未保存的规则修改？'))onClose();};
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 async function save(){let rules;try{rules=normalizeRules(rows);}catch(e:Any){E(e.message);return;}if(await onAction('saveAdjustRules',{expected:from,rules},false))onClose();}
 return <div className="overlay modal-overlay" onClick={e=>{if(e.target===e.currentTarget)close();}}><section className="modal form-setup" role="dialog" aria-modal="true" aria-label="修改统一加减分规则"><div className="drawer-top"><h3>修改统一加减分规则</h3><button className="icon-button" aria-label="关闭" onClick={close}><X/></button></div>
  <div className="modal-content"><p className="subtle">规则全公司共用，保存后对之后填写的加减分生效；已经填写的加减分保持原判定。这里只修改文字，不能增删；季度考核红线项只用于季度考核。</p>
   <RuleRows rows={rows} busy={busy} fixed onChange={(x:Any)=>{R(x);E('');}}/>
   {error&&<p className="notice-inline is-error" role="alert">{error}</p>}</div>
  <div className="modal-footer"><small>每人加分合计、减分合计各不超过 {ADJUST_LIMIT} 分。</small><button type="button" onClick={close}>取消</button><button type="button" className="primary" disabled={busy||!dirty} onClick={save}><Save size={15}/>保存规则</button></div></section></div>;
}
// 规则编辑行。fixed：统一规则，只能改文字；否则可以增删、选择类别和分数。
export function RuleRows({rows,onChange,busy,fixed=false,noun='规则'}:Any){
 const set=(n:number,patch:Any)=>onChange(rows.map((r:Any,i:number)=>i===n?{...r,...patch}:r)),add=(t:string)=>onChange([...rows,{id:crypto.randomUUID(),...TYPES[t],max:t==='plus'?ADJUST_LIMIT:5,name:'',text:''}]),full=busy||rows.length>=MAX_EXTRA;
 return <div className="adjust-editor">{rows.map((r:Any,n:number)=>{const at='第'+(n+1)+'条'+noun;return <div className={'rule-row is-'+r.kind} key={r.id}>
    <div className="rule-row-top"><label className="sheet-field">类别<select aria-label={at+'类别'} value={typeOf(r)} disabled={fixed||busy} onChange={e=>set(n,{...TYPES[e.target.value],max:e.target.value==='zero'?undefined:r.max??5})}><option value="plus">加分</option><option value="minus">减分（按分数）</option><option value="zero">减分（直接判0分）</option></select></label>
     <label className="sheet-field">名称<input aria-label={at+'名称'} maxLength={40} value={r.name} disabled={busy} onChange={e=>set(n,{name:e.target.value})}/></label>
     {r.effect==='zero'?<div className="rule-zero">总分直接判 0 分</div>:<label className="sheet-field">最多{KIND[r.kind]}<input aria-label={at+'最多分数'} type="number" min={0.01} max={ADJUST_LIMIT} step={0.01} value={r.max??''} disabled={fixed||busy} onChange={e=>set(n,{max:e.target.value===''?'':Number(e.target.value)})}/></label>}
     {fixed?<span className="subtle rule-base">{r.only==='quarter'?'仅季度考核':'所有考核'}</span>:<button type="button" className="sheet-remove" aria-label={'删除'+at} disabled={busy} onClick={()=>onChange(rows.filter((_:Any,i:number)=>i!==n))}><Trash2 size={14}/>删除</button>}</div>
    <label className="sheet-field">适用情形<textarea aria-label={at+'适用情形'} rows={r.text.split('\n').length+1} maxLength={2000} value={r.text} disabled={busy} placeholder="写明什么情况下适用" onChange={e=>set(n,{text:e.target.value})}/></label></div>;})}
    {!fixed&&<div className="button-row"><button type="button" disabled={full} onClick={()=>add('plus')}><Plus size={15}/>添加加分项</button><button type="button" disabled={full} onClick={()=>add('minus')}><Minus size={15}/>添加减分项</button></div>}</div>;
}
