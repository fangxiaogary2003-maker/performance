import {isHrbpOf} from '../lib/hrbp-of.mjs';
// 用绩效系统现有的飞书应用只读多维表格。不保存表格内容；同一人同时只读取一次。
import {AppError,ensure} from '../lib/errors.mjs';
import {parseBaseLink,tableColumns,columnIds,taskTablePreview} from '../lib/task-score-table.mjs';
import {readBaseV3Snapshot} from './base-v3-reader.mjs';
import {activeTaskLinks,taskLinksOf,applyTaskLink} from '../lib/task-links.mjs';
const SYNC_EVERY=15*60000;

const DENIED='绩效系统的飞书应用还不能读取这张表。请表格管理员打开该多维表格，在右上角“…”→“更多”→“添加文档应用”中加入绩效系统应用并给“可阅读”权限，再重试';
function explain(error,wiki){
 if(!error||error.http===undefined)return error;
 const code=String(error.code);
 if(wiki)return new AppError('系统不能识别这个知识库链接。请在飞书中打开原多维表格，复制 /base/ 开头的链接；或请管理员为飞书应用开通知识库读取权限（错误码：'+code+'）',409);
 if(error.http===403||code==='91403'||code==='1254302')return new AppError(DENIED+'（错误码：'+code+'）',409);
 if(error.http===404||['1254040','1254041','91402'].includes(code))return new AppError('没有找到链接对应的多维表格或数据表，请重新复制链接（错误码：'+code+'）',404);
 return error;
}
export function taskScoreTable({client,now=Date.now}){
 const reading=new Set(),checked=new Map();
 async function source(link){
  if(link.kind==='base')return link.token;
  let node;try{node=(await client.wikiNode(link.token)).data?.node;}catch(e){throw explain(e,true);}
  ensure(node?.obj_type==='bitable'&&node.obj_token,'这个知识库页面不是多维表格');return node.obj_token;
 }
 async function read(link){
  const appToken=await source(link);
  try{return await readBaseV3Snapshot({source:{appToken,tableId:link.tableId,viewId:link.viewId},request:client.readReview,fieldIds:fields=>columnIds(tableColumns(fields))});}catch(e){throw explain(e);}
 }
 // 联动：读取一个已保存的链接。读取失败也返回，由调用方记录提示。
 async function readLink(l){checked.set(l.id,now());try{return {snapshot:await read(parseBaseLink(l.link))};}catch(error){return {error};}}
 // 定时同步：每个链接约15分钟读取一次。读取在前、写入在后，写入时按最新数据重新比对。
 async function tick({load,save,mutate}){
  const {state}=await load(),ids=new Set(taskLinksOf(state).map(l=>l.id));for(const id of checked.keys())if(!ids.has(id))checked.delete(id);
  let updated=0,failed=0;
  for(const l of activeTaskLinks(state).filter(l=>now()-(checked.get(l.id)??0)>=SYNC_EVERY)){
   const found=await readLink(l),latest=await load(),result=applyTaskLink(latest.state,l.id,found,mutate);if(result.error)failed++;
   if(result.changed){await save(latest.revision,latest.state);updated+=result.updated;}
  }
  return {updated,failed};
 }
 async function preview(s,u,b){
  ensure(u.roles?.includes('hrbp'),'仅HRBP可以导入工作任务得分',403);
  // 老页面不传考核单编号，只能给表结构提示，不推测具体员工的关联状态。
  const mine=a=>a.cycleId===b?.cycleId&&isHrbpOf(u,a);
  if(b?.assessmentId!==undefined){
   const a=s.assessments.find(a=>a.id===b.assessmentId&&mine(a)&&a.employeeId!==u.id);
   ensure(a,'本月没有你负责的这张考核单',403);
   if(a.externalOkr){
    const month=s.cycles.find(c=>c.id===a.cycleId)?.month||'';
    const source=a.externalOkr.dashboardOrigin?'飞书绩效总分看板':'飞书原表';
    return {mode:'linked',message:a.employeeName+' '+month+' 的考核单已关联'+source+'，无需重复导入。请关闭窗口，刷新“考评表维护”查看同步状态。'};
   }
  }else ensure(s.assessments.some(mine),'本月没有你负责的员工',403);
  const link=parseBaseLink(b?.link);
  ensure(!reading.has(u.id),'正在读取上一张表，请稍候',409);reading.add(u.id);
  try{
   return {...taskTablePreview(s,u,b.cycleId,await read(link)),filtered:!!link.viewId};
  }finally{reading.delete(u.id);}
 }
 return {preview,readLink,tick};
}
