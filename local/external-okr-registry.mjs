import {ensure,AppError} from '../lib/errors.mjs';
import {readStore,actorFor} from '../lib/performance.mjs';
import {externalOkrService,EXTERNAL_OKR_SOURCE} from './external-okr-service.mjs';

// Every source retains its own settings, daily cursor, parser, lock and confirmed
// assessments. Only the bound source ID read from the company selects a service.
export function externalOkrRegistry(sql,{env,sources=[EXTERNAL_OKR_SOURCE],snapshotReaders={},serviceFactory=externalOkrService,demo=false,...singleServiceOptions}={}){
 ensure(env?.DB,'OKR来源注册表缺少工作区存储',500);
 ensure(Array.isArray(sources)&&sources.length>0,'请配置至少一个OKR来源',500);
 ensure(typeof serviceFactory==='function','OKR来源服务工厂无效',500);
 const ids=new Set();
 for(const source of sources){
  ensure(source&&typeof source==='object'&&!Array.isArray(source)&&typeof source.sourceId==='string'&&source.sourceId.trim()===source.sourceId&&/^[A-Za-z0-9][A-Za-z0-9:_-]{0,99}$/.test(source.sourceId),'OKR来源标识无效',500);
  ensure(!ids.has(source.sourceId),'OKR来源标识重复',500);ids.add(source.sourceId);
 }
 const services=new Map(sources.map(source=>[source.sourceId,serviceFactory(sql,{...singleServiceOptions,env,demo,sourceConfig:{...source},...(Object.hasOwn(snapshotReaders,source.sourceId)?{snapshotReader:snapshotReaders[source.sourceId]}:{})})]));
 function forSource(sourceId){const service=services.get(sourceId);ensure(service,'OKR来源尚未配置',409);return service;}
 async function serviceFor(actorId,assessmentId){
  ensure(!demo,'演示环境不操作真实多维表格OKR',409);
  ensure(typeof actorId==='string'&&actorId,'请先登录管理员账号',403);
  const {state}=await readStore(env.DB,'company',false);
  ensure(!state.pilotWorkspace,'仅正式公司工作区支持多维表格OKR',403);
  const actor=actorFor(state,actorId);ensure(actor.roles?.includes('admin'),'仅系统管理员可操作多维表格OKR',403);
  ensure(typeof assessmentId==='string'&&assessmentId&&assessmentId.length<=100,'请指定要核对的考核单',400);
  const assessment=state.assessments.find(a=>a.id===assessmentId);ensure(assessment,'考核单不存在',404);
  const sourceId=assessment.externalOkr?.sourceId;ensure(typeof sourceId==='string'&&services.has(sourceId),'该考核单未绑定已配置的OKR来源',409);
  return forSource(sourceId);
 }
 async function sync({force=false,actorId,assessmentId}={}){const service=await serviceFor(actorId,assessmentId);return service.sync({force,actorId,assessmentId});}
 async function confirm(actorId,assessmentId,fingerprint){const service=await serviceFor(actorId,assessmentId);return service.confirm(actorId,assessmentId,fingerprint);}
 async function unlock(actorId,assessmentId,reason){const service=await serviceFor(actorId,assessmentId);return service.unlock(actorId,assessmentId,reason);}
 const failure=(sourceId,error)=>({sourceId,failed:true,error:error instanceof AppError?error.message:'该OKR来源暂未完成，请稍后重试'});
 function status(){return {sources:[...services].map(([sourceId,service])=>{try{return {...service.status(),sourceId};}catch(error){return failure(sourceId,error);}})};}
 async function tick(){
  if(demo)return {sources:[...services.keys()].map(sourceId=>({sourceId,skipped:true,reason:'demo'}))};
  const results=[];
  for(const [sourceId,service]of services){try{const result=await service.tick();results.push({...result,sourceId});}catch(error){results.push(failure(sourceId,error));}}
  return {sources:results};
 }
 return {sync,confirm,unlock,forSource,status,tick};
}
