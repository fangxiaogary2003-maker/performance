import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createDepartmentOkrSources} from '../local/department-okr-sources.mjs';
import {readDepartmentOkrSnapshot} from '../local/department-okr-reader.mjs';
import {externalOkrRegistry} from '../local/external-okr-registry.mjs';
import {EXTERNAL_OKR_SOURCE} from '../local/external-okr-service.mjs';
import {IP_OKR_SOURCE,readIpOkrSnapshot} from '../local/ip-okr-source.mjs';
import {STANDARD_OKR_PROFILES} from '../lib/seven-standard-okr.mjs';
import {COMPLEX_OKR_PROFILES} from '../lib/seven-complex-okr.mjs';

const sourceIds=['ai-team-okr','product-team-okr','independent-site-okr','overseas-warehouse-okr','amazon-second-team-okr','amazon-first-team-okr','demand-planning-okr'];
const sources=createDepartmentOkrSources();
const byId=id=>sources.find(source=>source.sourceId===id);

test('7个来源拥有稳定且各自唯一的来源、Base和真实数据表绑定',()=>{
 assert.deepEqual(sources.map(source=>source.sourceId),sourceIds);
 for(const key of ['sourceId','appToken','tableId'])assert.equal(new Set(sources.map(source=>source[key])).size,7);
 assert.equal(Object.isFrozen(sources),true);
 for(const source of sources){
  assert(Object.isFrozen(source)&&Object.isFrozen(source.scopes));assert(source.scopes.every(Object.isFrozen));
  const profiles=source.family==='complex'?COMPLEX_OKR_PROFILES:STANDARD_OKR_PROFILES;
  assert(profiles[source.profileKey]);assert.equal(source.tableId,profiles[source.profileKey].tableId);assert.match(source.tableId,/^tbl/);assert.match(source.dashboardId,/^blk/);
  assert(source.sourceName.includes('OKR 多维表格'));assert.equal(source.hour,9);assert.equal(source.timezone,'Asia/Shanghai');
 }
});

test('注册只绑定整张数据表，不加视图、当前月或按月表过滤',()=>{
 for(const source of sources){
  const url=new URL(source.sourceUrl);assert.equal(url.pathname,'/base/'+source.appToken);assert.deepEqual([...url.searchParams],[['table',source.tableId]]);
  for(const key of ['viewId','view_id','month','period','tables','filter'])assert.equal(Object.hasOwn(source,key),false);
 }
});

test('每源精确部门ID与完整路径保持原始人员范围，包括明确跨源重叠',()=>{
 const expected={
  'ai-team-okr':[['od-84d9114077a76a4bb172c77078c341d0','品牌事业部 > AI组'],['od-de14b44db565dc98b7fdf2e0419d86bd','业务中心']],
  'product-team-okr':[['od-5a2e26c1c9d7081f3a1987eb680910be','品牌事业部 > 产品市场组'],['od-d60f70b879f053bac0e3de93a542956f','研发中心'],['od-1a0ae4516313943a670246b7733a1acc','生产供应链中心 > 采购部'],['od-8f7dc6433a22d478e1e79967b8413066','生产供应链中心 > 品质部 > 内部执行组']],
  'independent-site-okr':[['od-24ebfe4afc8b33e2cafe81ca72bd3732','品牌事业部 > 独立站组']],
  'overseas-warehouse-okr':[['od-54cbd22f7776765d5714c4c505a3cb89','品牌事业部 > 海外仓']],
  'amazon-second-team-okr':[['od-e475869969029f6d116fe8ab9dfe40c8','品牌事业部 > 亚马逊组 > 亚马逊二组']],
  'amazon-first-team-okr':[['od-8649574fcc984374ff188f5827eca7a6','品牌事业部 > 亚马逊组 > 亚马逊一组'],['od-5a2e26c1c9d7081f3a1987eb680910be','品牌事业部 > 产品市场组'],['od-e475869969029f6d116fe8ab9dfe40c8','品牌事业部 > 亚马逊组 > 亚马逊二组']],
  'demand-planning-okr':[['od-f9cd6c4d701be23d54677e11478b1da9','品牌事业部 > 计划组']]
 };
 for(const source of sources)assert.deepEqual(source.scopes.map(scope=>[scope.departmentId,scope.departmentPath]),expected[source.sourceId]);
 const wang=byId('amazon-first-team-okr');assert(wang.scopes.some(scope=>scope.departmentId===byId('product-team-okr').scopes[0].departmentId));assert(wang.scopes.some(scope=>scope.departmentId===byId('amazon-second-team-okr').scopes[0].departmentId));
});

test('4个来源显示待核对原因，说明本身不启用或修改同步开关',()=>{
 assert.deepEqual(sources.filter(source=>source.onboardingBlocker).map(source=>source.sourceId),['product-team-okr','independent-site-okr','overseas-warehouse-okr','amazon-first-team-okr']);
 assert(sources.every(source=>!Object.hasOwn(source,'enabled')));
});

test('海外仓无配置时没有个人身份，工厂只接受明确注入的有效app openID',()=>{
 assert.deepEqual(byId('overseas-warehouse-okr').profileOverrides,{ownerMap:{}});
 const first=createDepartmentOkrSources({warehouseOwnerOpenId:'ou_anonymous_warehouse_owner'}),warehouse=first.find(source=>source.profileKey==='warehouse');
 assert.deepEqual(warehouse.profileOverrides.ownerMap,{'廉浩':{openId:'ou_anonymous_warehouse_owner',name:'廉浩'}});assert(Object.isFrozen(warehouse.profileOverrides.ownerMap));
 for(const warehouseOwnerOpenId of [null,undefined,''])assert.deepEqual(createDepartmentOkrSources({warehouseOwnerOpenId}).find(source=>source.profileKey==='warehouse').profileOverrides.ownerMap,{});
 for(const warehouseOwnerOpenId of ['person-name','ou_has spaces',' ou_person',1,{},['ou_person']])assert.throws(()=>createDepartmentOkrSources({warehouseOwnerOpenId}),/飞书身份配置无效/);
 assert.deepEqual(createDepartmentOkrSources().find(source=>source.profileKey==='warehouse').profileOverrides.ownerMap,{});
});

test('与原客服及知识产权一起注册，7源使用新reader且旧reader保持独立',()=>{
 const sql=new DatabaseSync(':memory:'),created=[],all=[EXTERNAL_OKR_SOURCE,IP_OKR_SOURCE,...sources],snapshotReaders={[IP_OKR_SOURCE.sourceId]:readIpOkrSnapshot,...Object.fromEntries(sources.map(source=>[source.sourceId,readDepartmentOkrSnapshot]))};
 try{
  const registry=externalOkrRegistry(sql,{env:{DB:{}},sources:all,snapshotReaders,serviceFactory:(_sql,options)=>{created.push(options);return {status:()=>({enabled:false}),tick:async()=>({skipped:true})};}});
  assert.equal(registry.status().sources.length,9);assert.deepEqual(created.map(item=>item.sourceConfig.sourceId),['customer-service-okr','intellectual-property-okr',...sourceIds]);
  assert.equal(created[0].snapshotReader,undefined);assert.equal(created[1].snapshotReader,readIpOkrSnapshot);assert(created.slice(2).every(item=>item.snapshotReader===readDepartmentOkrSnapshot));
  assert.equal(created[0].sourceConfig.appToken,EXTERNAL_OKR_SOURCE.appToken);assert.deepEqual(created[1].sourceConfig.tables,IP_OKR_SOURCE.tables);
 }finally{sql.close();}
});

test('实际服务默认9源均关闭，原客服/IP持久化开关及每日进度保持不变',()=>{
 const sql=new DatabaseSync(':memory:');
 try{
  const registry=externalOkrRegistry(sql,{env:{DB:{}},sources:[EXTERNAL_OKR_SOURCE,IP_OKR_SOURCE,...sources],snapshotReaders:{[IP_OKR_SOURCE.sourceId]:readIpOkrSnapshot,...Object.fromEntries(sources.map(source=>[source.sourceId,readDepartmentOkrSnapshot]))}});
  assert(registry.status().sources.every(source=>source.enabled===false));
  for(const sourceId of ['customer-service-okr','intellectual-property-okr']){
   sql.prepare('INSERT INTO external_okr_settings(id,payload) VALUES(?,?)').run(sourceId,JSON.stringify({enabled:true,enabledAt:'2026-12-01T01:00:00Z'}));
   sql.prepare('INSERT INTO external_okr_sync_state(id,payload) VALUES(?,?)').run(sourceId,JSON.stringify({lastSuccessDate:'2026-12-10',lastSummary:{ready:3}}));
  }
  let status=registry.status().sources;assert(status.slice(0,2).every(source=>source.enabled&&source.lastSuccessDate==='2026-12-10'&&source.lastSummary.ready===3));assert(status.slice(2).every(source=>source.enabled===false));
  sql.prepare('INSERT INTO external_okr_settings(id,payload) VALUES(?,?)').run('ai-team-okr',JSON.stringify({enabled:true}));
  status=registry.status().sources;assert.equal(status.find(source=>source.sourceId==='ai-team-okr').enabled,true);assert(status.filter(source=>sourceIds.includes(source.sourceId)&&source.sourceId!=='ai-team-okr').every(source=>source.enabled===false));
 }finally{sql.close();}
});
