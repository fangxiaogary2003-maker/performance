import {isHrbpOf} from '../lib/hrbp-of.mjs';
// 用绩效系统现有的飞书应用只读多维表格。不保存表格内容；同一人同时只读取一次。
import {AppError,ensure} from '../lib/errors.mjs';
import {parseBaseLink,tableColumns,columnIds,taskTablePreview} from '../lib/task-score-table.mjs';
import {readBaseV3Snapshot} from './base-v3-reader.mjs';

const DENIED='绩效系统的飞书应用还不能读取这张表。请表格管理员打开该多维表格，在右上角“…”→“更多”→“添加文档应用”中加入绩效系统应用并给“可阅读”权限，再重试';
function explain(error,wiki){
 if(!error||error.http===undefined)return error;
 const code=String(error.code);
 if(wiki)return new AppError('系统不能识别这个知识库链接。请在飞书中打开原多维表格，复制 /base/ 开头的链接；或请管理员为飞书应用开通知识库读取权限（错误码：'+code+'）',409);
 if(error.http===403||code==='91403'||code==='1254302')return new AppError(DENIED+'（错误码：'+code+'）',409);
 if(error.http===404||['1254040','1254041','91402'].includes(code))return new AppError('没有找到链接对应的多维表格或数据表，请重新复制链接（错误码：'+code+'）',404);
 return error;
}
export function taskScoreTable({client}){
 const reading=new Set();
 async function source(link){
  if(link.kind==='base')return link.token;
  let node;try{node=(await client.wikiNode(link.token)).data?.node;}catch(e){throw explain(e,true);}
  ensure(node?.obj_type==='bitable'&&node.obj_token,'这个知识库页面不是多维表格');return node.obj_token;
 }
 async function preview(s,u,b){
  ensure(u.roles?.includes('hrbp'),'仅HRBP可以导入工作任务得分',403);
  const link=parseBaseLink(b?.link);
  ensure(s.assessments.some(a=>a.cycleId===b.cycleId&&isHrbpOf(u,a)),'本月没有你负责的员工',403);
  ensure(!reading.has(u.id),'正在读取上一张表，请稍候',409);reading.add(u.id);
  try{
   const appToken=await source(link);let snapshot;
   try{snapshot=await readBaseV3Snapshot({source:{appToken,tableId:link.tableId,viewId:link.viewId},request:client.readReview,fieldIds:fields=>columnIds(tableColumns(fields))});}catch(e){throw explain(e);}
   return {...taskTablePreview(s,u,b.cycleId,snapshot),filtered:!!link.viewId};
  }finally{reading.delete(u.id);}
 }
 return {preview};
}
