'use client';
import {isHrbpOf} from '../lib/hrbp-of.mjs';
import React,{useState} from 'react';
import {FileDown} from 'lucide-react';
import {appPath,workspaceHeaders} from '../lib/app-path.mjs';
import {download} from '../lib/exports.mjs';
// 导出单个员工的绩效考核表（Excel：考核内容与打分明细）。只给管理员和该员工的HRBP显示；服务器再次校验权限。
export function canShowSheetExport(data:any,a:any){
 const u=data?.user;if(!u||!a||data.pilot)return false;
 if(u.roles?.includes('admin'))return true;
 return a.employeeId!==u.id&&u.roles?.includes('hrbp')&&(isHrbpOf(u,a)||isHrbpOf(u,(data.people||[]).find((p:any)=>p.id===a.employeeId)));
}
export function AssessmentSheetButton({data,id,className='',label='导出考核表',compact=false}:any){
 const [busy,B]=useState(false),[error,E]=useState('');
 async function run(){B(true);E('');try{
  const r=await fetch(appPath('/api/assessment-sheet/'+encodeURIComponent(id)),{headers:workspaceHeaders(data.user.id),cache:'no-store'});
  if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'导出失败');
  const name=decodeURIComponent((r.headers.get('content-disposition')||'').match(/filename\*=UTF-8''([^;]+)/)?.[1]||'绩效考核表.xlsx');
  download(new Uint8Array(await r.arrayBuffer()),name,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
 }catch(e:any){E(e.message);}finally{B(false);}}
 return <><button type="button" className={className} disabled={busy} title="导出该员工本月的绩效考核表：考核内容与打分明细（Excel）" onClick={run}><FileDown size={13}/>{busy?'正在导出…':compact?'导出':label}</button>{error&&<small role="alert" className="sheet-export-error">{error}</small>}</>;
}
