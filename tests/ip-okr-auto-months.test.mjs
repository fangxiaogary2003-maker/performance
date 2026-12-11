import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IP_OKR_SOURCE,readIpOkrSnapshot} from '../local/ip-okr-source.mjs';
import {IP_OKR_TABLE_BINDINGS} from '../lib/ip-okr-parser.mjs';
import {applyExternalOkrSnapshot,confirmExternalOkr} from '../lib/external-okr.mjs';
import {emptyState} from '../lib/performance.mjs';
import {AppError} from '../lib/errors.mjs';

const roles={
 owner:['负责人','user'],period:['考核周期','text'],weight:['权重','number'],score:['百分制分数','formula'],
 timeliness:['上级评价时效分','number'],quality:['上级评价质量分','number'],parent:['父记录','link'],title:['KR（关键结果）','text']
};
const clone=value=>structuredClone(value);
const source={...IP_OKR_SOURCE,autoDiscover:true};
function task({id='rec_active',owner='ou_active',period,weight=1,timeliness=8,quality=8,score,parent=null,title='顶层任务'}={}){
 return {id,values:{owner:[{id:owner,name:'同名员工'}],period,weight,score:score??String((timeliness+quality)/2*weight*10),timeliness,quality,parent,title}};
}
function table(binding,name,rows=[task({period:binding.month})]){
 return {...clone(binding),name,rev:20,rows,fields:Object.entries(binding.fieldIds).map(([role,id])=>({id,name:roles[role][0],type:roles[role][1]}))};
}
function newMonth(month,name,rows){
 const tag=month.replace('-','_'),fieldIds=Object.fromEntries(Object.keys(roles).map(role=>[role,'fld_'+tag+'_'+role]));
 return table({tableId:'tbl_'+tag,month,fieldIds},name,rows||[task({period:month,timeliness:9,quality:9})]);
}
function fixture(extra=[]){
 const defs=IP_OKR_TABLE_BINDINGS.map(b=>table(b,b.month.endsWith('11')?'11月OKR':'12月OKR'));
 defs.push(...extra);const calls=[];let hook=null;
 const request=async(path,body)=>{
  assert.equal(body,undefined,'自动发现只能读取飞书数据');
  const url=new URL('https://open.feishu.cn/open-apis'+path);calls.push(url);let data;
  if(url.pathname.endsWith('/tables')){
   const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||300);
   data={tables:defs.slice(offset,offset+limit).map(t=>({id:t.tableId,name:t.name,rev:t.rev,records_count:t.rows.length})),total:defs.length};
  }else{
   const id=url.pathname.split('/tables/')[1]?.split('/')[0],def=defs.find(t=>t.tableId===id);assert(def,'只能读取已列出的来源表');
   if(url.pathname.endsWith('/fields')){
    const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||300);
    data={fields:clone(def.fields.slice(offset,offset+limit)),total:def.fields.length};
   }else{
    assert(url.pathname.endsWith('/records'));const ids=url.searchParams.getAll('field_id');
    assert(ids.length>0,'记录读取必须投影明确字段');assert.equal(url.searchParams.has('view_id'),false);
    const byId=new Map(def.fields.map(f=>[f.id,f])),byRole=new Map(Object.entries(def.fieldIds).map(([role,id])=>[id,role]));
    assert(ids.every(id=>byId.has(id)),'不得投影缺失字段');
    const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||2000),rows=def.rows.slice(offset,offset+limit);
    data={fields:ids.map(id=>byId.get(id).name),field_id_list:ids,field_type_list:ids.map(id=>byId.get(id).type),record_id_list:rows.map(r=>r.id),data:rows.map(r=>ids.map(id=>r.values[byRole.get(id)]??null)),rev:def.rev,timezone:'Asia/Shanghai',has_more:offset+rows.length<def.rows.length,query_context:{field_scope:'selected_fields',record_scope:'all_records'}};
   }
  }
  const result={code:0,data};if(hook)await hook({url,result});return result;
 };
 return {defs,calls,onRead:fn=>{hook=fn;},read:options=>readIpOkrSnapshot({source,request,renewLock:()=>{},clock:()=>new Date('2031-08-20T01:00:00Z'),...options})};
}
const warningMentions=(snapshot,id)=>Array.isArray(snapshot.discoveryWarnings)&&snapshot.discoveryWarnings.length>0&&JSON.stringify(snapshot.discoveryWarnings).includes(id);
function businessState(){
 const s=emptyState(),person=(id,openId,extra={})=>({id,name:'同名员工',active:true,roles:[],dept:'知识产权法务部',departmentId:source.departmentId,departmentPath:source.departmentPath,feishuOpenId:openId,...extra});
 s.people=[{id:'admin',name:'管理员',active:true,roles:['admin']},person('active','ou_active'),person('inactive','ou_inactive',{active:false}),person('closed','ou_closed'),person('published','ou_published'),person('other','ou_other',{dept:'其他部门',departmentId:'department-other',departmentPath:'其他部门'}),person('csr','ou_csr',{dept:'客服组',departmentId:'department-csr',departmentPath:'品牌事业部 > 客服组'})];
 s.cycles=['2026-10','2026-11','2026-12','2027-01','2027-02'].map(month=>({id:'cycle-'+month,month}));
 const form=(id,employeeId,month,extra={})=>{const p=s.people.find(p=>p.id===employeeId);return {id,employeeId,employeeName:p.name,cycleId:'cycle-'+month,status:'active',assessmentScope:'hrbp_okr',collaborationMode:'monthly',department:p.dept,departmentId:p.departmentId,departmentPath:p.departmentPath,hrbpId:'admin',hrbpOkrEvaluation:{actorId:'admin',score:71,comment:'保留原手填记录'},...extra};};
 s.assessments=[form('nov','active','2026-11'),form('dec','active','2026-12'),form('jan','active','2027-01'),form('feb','active','2027-02'),form('inactive','inactive','2027-01'),form('closed','closed','2027-01',{moduleParticipation:{okr:false}}),form('published','published','2027-01',{status:'published'}),form('other','other','2027-01'),form('csr','csr','2027-01',{externalOkr:{sourceId:'customer-service-okr',state:'confirmed',score:88,marker:'既有客服确认分'}}),form('history','active','2026-10',{status:'published',finalScore:86})];
 return s;
}

test('新1月与2月表按明确2027周期自动接入，保留确认分及其他人员历史且不造新单',async()=>{
 const f=fixture(),s=businessState(),config={...source,enabled:true};
 applyExternalOkrSnapshot(s,await f.read(),config);
 const nov=s.assessments.find(a=>a.id==='nov');
 confirmExternalOkr(s,s.people[0],nov,{fingerprint:nov.externalOkr.fingerprint},'2031-08-20T02:00:00Z');
 const frozen=clone(nov),protectedIds=['inactive','closed','published','other','csr','history'],protectedForms=clone(s.assessments.filter(a=>protectedIds.includes(a.id))),manual=clone(s.assessments.find(a=>a.id==='jan').hrbpOkrEvaluation),count=s.assessments.length,people=clone(s.people),cycles=clone(s.cycles);
 f.defs[0].rows[0]=task({period:'2026-11',timeliness:3,quality:3});f.defs[0].rev++;
 const protectedOwners=['ou_inactive','ou_closed','ou_published','ou_other','ou_csr'];
 f.defs.push(newMonth('2027-01','1月OKR',[task({period:'2027年1月',timeliness:9,quality:9}),...protectedOwners.map((owner,i)=>task({id:'rec_protected_'+i,owner,period:'2027-01',timeliness:9,quality:9}))]),newMonth('2027-02','2027年2月OKR',[task({period:'2027-02',timeliness:9.5,quality:9.5})]));
 const snapshot=await f.read(),applied=applyExternalOkrSnapshot(s,snapshot,config);
 assert.deepEqual([...new Set(snapshot.entries.map(e=>e.month))].sort(),['2026-11','2026-12','2027-01','2027-02']);
 assert.deepEqual(s.assessments.find(a=>a.id==='nov'),frozen);assert.deepEqual(s.assessments.filter(a=>protectedIds.includes(a.id)),protectedForms);
 assert.equal(s.assessments.find(a=>a.id==='jan').externalOkr.score,90);assert.equal(s.assessments.find(a=>a.id==='feb').externalOkr.score,95);assert.equal(applied.updated,2);
 assert.equal(s.assessments.find(a=>a.id==='jan').externalOkr.month,'2027-01');assert.equal(s.assessments.find(a=>a.id==='jan').externalOkr.state,'pending');
 assert.deepEqual(s.assessments.find(a=>a.id==='jan').hrbpOkrEvaluation,manual);assert.equal(s.assessments.length,count);assert.deepEqual(s.people,people);assert.deepEqual(s.cycles,cycles);
});

test('无年份的新月表未填周期时保留旧月，补齐明确周期后下一次读取自动关联',async()=>{
 const jan=newMonth('2027-01','1月OKR',[task({period:null,timeliness:9,quality:9})]),f=fixture([jan]),s=businessState(),config={...source,enabled:true};
 const first=await f.read();assert(warningMentions(first,jan.tableId));assert(!first.entries.some(e=>e.month==='2027-01'));
 applyExternalOkrSnapshot(s,first,config);const prior=clone(s.assessments.filter(a=>['nov','dec'].includes(a.id)));assert(s.assessments.find(a=>a.id==='jan').externalOkr===undefined);
 jan.rows[0].values.period='2027年1月';jan.rev++;
 const second=await f.read({previousBindings:first.discoveredBindings||[]});applyExternalOkrSnapshot(s,second,config);
 assert.equal(s.assessments.find(a=>a.id==='jan').externalOkr.score,90);assert.deepEqual(s.assessments.filter(a=>['nov','dec'].includes(a.id)),prior);
});

test('新增月表模板缺字段给出发现问题，不使已读取的11月12月分数消失',async()=>{
 const jan=newMonth('2027-01','2027年1月OKR');jan.fields=jan.fields.filter(f=>f.id!==jan.fieldIds.weight);
 const f=fixture([jan]),snapshot=await f.read();assert(warningMentions(snapshot,jan.tableId));
 assert.deepEqual(snapshot.entries.map(e=>[e.month,e.score]),[['2026-11',80],['2026-12',80]]);
 const s=businessState();applyExternalOkrSnapshot(s,snapshot,{...source,enabled:true});assert.equal(s.assessments.find(a=>a.id==='jan').externalOkr,undefined);assert.equal(s.assessments.find(a=>a.id==='nov').externalOkr.score,80);
});

test('新月份记录接口失败时整源拒绝，不能把失败伪装为无记录或部分快照',async()=>{
 const jan=newMonth('2027-01','1月OKR'),f=fixture([jan]);
 f.onRead(({url})=>{if(url.pathname.includes(jan.tableId)&&url.pathname.endsWith('/records'))throw new AppError('新月份网络故障',502);});
 await assert.rejects(()=>f.read(),error=>error.status===502);
});

test('复制旧月份后未改考核周期不会误绑成来年1月或重复计入12月',async()=>{
 const jan=newMonth('2027-01','1月OKR',[task({period:'2026年12月',timeliness:9,quality:9})]),f=fixture([jan]),snapshot=await f.read();
 assert(warningMentions(snapshot,jan.tableId));assert.deepEqual(snapshot.entries.map(e=>[e.month,e.score]),[['2026-11',80],['2026-12',80]]);
 assert(!snapshot.entries.some(e=>e.recordIds.some(id=>id.startsWith(jan.tableId+':'))));
});

test('已发现的年月与字段绑定带入后，表名和列名改变仍按稳定ID读取同一月份',async()=>{
 const jan=newMonth('2027-01','1月OKR'),f=fixture([jan]),first=await f.read();
 assert.equal(first.entries.find(e=>e.month==='2027-01')?.score,90);
 const binding=first.discoveredBindings?.find(b=>b.tableId===jan.tableId);assert(binding,'必须返回可持久化的已发现绑定');assert.equal(binding.month,'2027-01');assert.deepEqual(binding.fieldIds,jan.fieldIds);
 jan.name='归档一月';for(const field of jan.fields)field.name='已改名_'+field.id;jan.rev++;
 const second=await f.read({previousBindings:first.discoveredBindings});
 assert.equal(second.entries.find(e=>e.month==='2027-01')?.score,90);assert.deepEqual(second.discoveredBindings.find(b=>b.tableId===jan.tableId).fieldIds,binding.fieldIds);
});

test('首次候选的目录名称或成员在读取中变化时拒绝结果，不遗漏刚增加的月份',async()=>{
 for(const change of ['rename','addition']){
  const jan=newMonth('2027-01','1月OKR'),f=fixture([jan]);let catalogues=0;
  f.onRead(({url,result})=>{if(!url.pathname.endsWith('/tables')||++catalogues<2)return;if(change==='rename')result.data.tables.find(t=>t.id===jan.tableId).name='2月OKR';else{result.data.tables.push({id:'tbl_new_february',name:'2月OKR',rev:1});result.data.total++;}});
  await assert.rejects(()=>f.read(),/候选月份目录、名称或版本/);
 }
});

test('同一人员同一月份出现两张完整候选表时拒绝，不能任选一张覆盖',async()=>{
 const jan=newMonth('2027-01','1月OKR'),copy=newMonth('2027-01','2027年1月OKR');copy.tableId='tbl_duplicate_january';
 await assert.rejects(()=>fixture([jan,copy]).read(),/人员月份.*重复/);
});
