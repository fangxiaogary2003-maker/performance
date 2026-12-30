'use client';
import React,{createContext,useContext,useState} from 'react';
import {Paperclip,X,Upload,Download} from 'lucide-react';
import {FILES_PER_ROW,FILE_RULE,fileProblem,sizeText} from '../lib/sheet-files.mjs';
type Any=any;
// 工作台提供上传、删除、下载；upload、remove 返回错误文字，成功为空。
export const SheetFilesContext=createContext<Any>(null);
export function SheetFiles({files=[],formId,rowId,canEdit=false,label='附件'}:Any){
 const io=useContext(SheetFilesContext),[state,S]=useState(''),[error,E]=useState('');if(!canEdit&&!files.length)return null;
 async function add(list:File[]){
  E('');const bad:string[]=[],good=list.filter(f=>{const p=fileProblem(f.name,f.size);if(p)bad.push(f.name+'：'+p);return !p;}),room=FILES_PER_ROW-files.length;
  if(good.length>room)bad.push('每项最多'+FILES_PER_ROW+'个附件，超出的没有上传');
  for(const f of good.slice(0,room)){S(f.name);const p=await io.upload(formId,rowId,f);if(p){bad.push(f.name+'：'+p);break;}}
  S('');E(bad.join('；'));
 }
 return <div className="sheet-files"><span className="wt-label">附件{canEdit&&<em>选填，{FILE_RULE}</em>}</span>
  {files.length>0&&<ul aria-label={label}>{files.map((f:Any)=><li key={f.id}><button type="button" className="sheet-file" title={'下载 '+f.name} onClick={()=>io?.download(f)}>{canEdit?<Paperclip size={14}/>:<Download size={14}/>}<span>{f.name}</span><small>{sizeText(f.size)}</small></button>{canEdit&&<button type="button" className="icon-button" aria-label={'删除附件 '+f.name} title="删除" disabled={!!state} onClick={async()=>{if(!window.confirm('删除附件“'+f.name+'”？'))return;S(f.name);E(await io.remove(formId,rowId,f.id));S('');}}><X size={14}/></button>}</li>)}</ul>}
  {canEdit&&(rowId?files.length<FILES_PER_ROW&&<label className={'okr-file'+(state?' is-busy':'')}><input type="file" multiple disabled={!!state||!io} aria-label={'上传'+label} onChange={e=>{const list=[...(e.target.files||[])];e.target.value='';if(list.length)add(list);}}/><Upload size={14}/>{state?'正在处理 '+state:'上传附件'}</label>:<p className="subtle">保存考核表后可以上传附件。</p>)}
  {error&&<p className="sheet-files-error" role="alert">{error}</p>}</div>;
}
