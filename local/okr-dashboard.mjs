import {ensure} from '../lib/errors.mjs';
import {round2} from '../lib/rounding.mjs';

// The reviewed chart schemas. Block IDs and staff assignments live only in the company store.
const profiles={
 'amazon-first-team-okr':{measure:'百分制分数',table:'王乃盈组OKR'},
 'product-team-okr':{measure:'百分制',table:'产品OKR',owner:'被考核人'},
 'customer-service-okr':{measure:'工作事项百分制总分',table:'客服组OKR'},
 'intellectual-property-okr':{measure:'百分制分数',multi:true},
 'ai-team-okr':{measure:'父项百分制得分',table:'AI组OKR考核'},
 'amazon-second-team-okr':{measure:'百分制分数',table:'小组OKR'},
 'demand-planning-okr':{measure:'单项得分*权重',table:'计划OKR',period:'OKR周期',owner:'负责人 (人员 )',scale:10},
 'design-lead-okr':{measure:'百分制绩效分',table:'设计部门OKR',period:'OKR周期（自动）'},
 'sales-lead-okr':{measure:'百分制分数',table:'销售支持部OKR考核'}
};
export function boardFor(state,sourceId){
 const pins=state.externalOkrLinks?.filter(l=>l.sourceId===sourceId&&l.dashboard)||[];
 if(!pins.length)return null;
 const {dashboardId,blockId}=pins[0].dashboard;
 ensure(profiles[sourceId]&&/^blk[a-zA-Z0-9]+$/.test(dashboardId)&&/^cht[a-zA-Z0-9]+$/.test(blockId)&&
  pins.every(l=>l.dashboard.dashboardId===dashboardId&&l.dashboard.blockId===blockId),'绩效总分看板绑定有冲突，请管理员核对',409);
 return {dashboardId,blockId};
}
function monthOf(v){
 const m=typeof v==='string'&&/^(\d{4})[年-](0?[1-9]|1[0-2])月?$/.exec(v.trim());
 return m?m[1]+'-'+m[2].padStart(2,'0'):null;
}
const check=(ok)=>ensure(ok,'飞书总分看板的分组、数据表或计分列已变化，请核对看板，本次保留原分',409);
export async function readBoard(source,board,request,renewLock){
 const {dashboardId,blockId}=board,base='/base/v3/bases/'+encodeURIComponent(source.appToken)+'/dashboards/';
 const {owner='负责人',period:fixedPeriod,measure,scale=1,table,multi}=profiles[source.sourceId];
 renewLock();
 const {data:meta}=await request(base+dashboardId+'/blocks/'+blockId);
 const cfg=meta?.data_config,sets=multi?cfg?.data_sources:[cfg];
 check(meta?.block_id===blockId&&Array.isArray(sets)&&sets.length&&sets.every(d=>
  (multi?d?.base_token===source.appToken:d?.table_name===table)&&
  d.series?.length===1&&d.series[0].field_name===measure&&d.series[0].rollup==='SUM'));
 renewLock();
 const {data}=await request(base+'blocks/'+blockId+'/data');
 const product=source.sourceId==='product-team-okr';
 const period=fixedPeriod||(product&&data?.dimensions?.some(d=>d.field_name==='OKR周期')?'OKR周期':undefined);
 if(source.sourceId==='design-lead-okr'){
  const c=cfg.filter?.conditions;
  check(c?.length===1&&c[0].field_name==='个人绩效纳入'&&c[0].operator==='is'&&c[0].value?.length===1&&c[0].value[0]==='纳入');
 }
 if(source.sourceId==='sales-lead-okr'||product)check(!cfg.filter?.conditions?.length);
 if(source.sourceId==='amazon-first-team-okr'){
  const expected=[['OKR周期','isNotEmpty'],['流程测试','is','0'],['早于10月OKR','isEmpty'],['评分参与状态','is','参与评分']];
  const filter=cfg.filter;
  check(filter?.conjunction==='and'&&filter.conditions?.length===expected.length&&
   expected.every(([name,operator,v])=>filter.conditions.some(c=>c.field_name===name&&c.operator===operator&&
    (v===undefined||c.value?.length===1&&c.value[0]===v))));
 }
 renewLock();
 check(Array.isArray(data?.main_data)&&data.dimensions?.length===(period?2:1)&&data.measures?.length===1);
 const nameKey=data.dimensions.find(x=>x.field_name===owner)?.alias;
 const monthKey=period&&data.dimensions.find(x=>x.field_name===period)?.alias;
 const metric=data.measures[0];
 check(nameKey&&(!period||monthKey)&&metric?.alias&&metric.aggregation==='sum'&&metric.field_name===measure);
 const rows=new Map();
 for(const row of data.main_data){
  const name=row[nameKey]?.value,month=period?monthOf(row[monthKey]?.value):'';
  if(!name||!month&&period)continue;
  check(typeof name==='string');
  const key=JSON.stringify([name.trim(),month]),value=row[metric.alias]?.value;
  const score=typeof value==='number'&&Number.isFinite(value)?round2(value*scale):null;
  // Ambiguous display labels must never select a person.
  rows.set(key,rows.has(key)?null:score);
 }
 if(product&&!period&&!board.checkingAlternate){
  // Another column on the same dashboard may carry the explicit year/month grouping.
  const {data:blocks}=await request(base+dashboardId+'/blocks?page_size=100');
  check(Array.isArray(blocks?.items)&&blocks.has_more===false);
  const alternatives=blocks.items.filter(b=>b.type==='column'&&b.block_id!==blockId);
  for(const b of alternatives){
   check(/^cht[A-Za-z0-9]+$/.test(b.block_id));
   const {data:other}=await request(base+dashboardId+'/blocks/'+b.block_id);
   const c=other?.data_config;
   if(c?.table_name!==table||c?.series?.[0]?.field_name!==measure||!c?.group_by?.some(g=>g.field_name==='OKR周期'))continue;
   return readBoard(source,{dashboardId,blockId:b.block_id,checkingAlternate:true},request,renewLock);
  }
 }
 return {...board,period,rows,url:'https://zcn9e8twl6ic.feishu.cn/base/'+encodeURIComponent(source.appToken)+'?table='+dashboardId};
}

// Chart rows contain display labels only. The verified source identifies the account,
// working month and completion, including the difference between a real zero and a blank.
export function boardTotal(chart,state,p,month,entry,entries){
 const name=p.name.trim(),key=JSON.stringify([name,chart.period?month:'']);
 const value=chart.rows.get(key);
 const issue=problem=>({score:null,problems:[problem],origin:'waiting'});
 if(state.people.filter(q=>q.active&&q.name?.trim()===name).length!==1||value===null)
  return issue('看板姓名重复或总分无效，请核对飞书账号和看板分组');
 if(!entry)return issue('已关联，等待飞书提供本月数据');
 if(entry.score==null||entry.problems?.length){
  if(chart.period&&value>0&&value<=100)return issue('看板本月显示 '+value+' 分，评分或权重尚未完整，请核对后再确认');
  return issue('本月评分或权重尚未完整，暂不取分');
 }
 if(!Number.isFinite(entry.score)||entry.score<0||entry.score>100)return issue('本月总分超出百分制范围');
 if(value===entry.score)return {score:value,problems:[],origin:'chart'};
 // A saved month slicer may omit complete, independently verified monthly totals.
 if(entry.monthlyBoard&&(!chart.period||value===undefined))return {score:entry.score,problems:[],origin:'monthly'};
 if(!chart.period){
  // A slicer can hide months and an owner-only SUM can contain several months.
  // Split the identical score column by verified open_id and period, never copy a grand total.
  const months=entries.filter(e=>e.openId===entry.openId);
  if(value===undefined||months.some(e=>e.month!==month&&e.score!=null))
   return {score:entry.score,problems:[],origin:'monthly'};
 }
 return issue(value===undefined?'等待看板显示该员工的本月总分':'看板与本月来源分数不一致，请核对后再确认');
}
