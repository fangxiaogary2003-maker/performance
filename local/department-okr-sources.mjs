import {ensure} from '../lib/errors.mjs';

const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
// These are exact departments verified against application-specific user IDs in
// the source records. A parent department never implicitly includes its children.
const scope=(departmentId,departmentPath)=>({departmentId,departmentPath});
const definitions=[
 {sourceId:'ai-team-okr',sourceName:'AI组 OKR 多维表格',family:'complex',profileKey:'ai',appToken:'EsOAb48uoa2AWcsSsRFcouOan2g',tableId:'tbl9fLEzmvioTRE7',dashboardId:'blk4QWsgczx82tle',scopes:[scope('od-84d9114077a76a4bb172c77078c341d0','品牌事业部 > AI组'),scope('od-de14b44db565dc98b7fdf2e0419d86bd','业务中心')]},
 {sourceId:'product-team-okr',sourceName:'产品周报 OKR 多维表格',family:'standard',profileKey:'product',appToken:'AYbgbHPagaGFDGsuSRIc0WTcnZb',tableId:'tblI8w2ade3K7pwL',dashboardId:'blkM0rbEXSXcm9B1',scopes:[scope('od-5a2e26c1c9d7081f3a1987eb680910be','品牌事业部 > 产品市场组'),scope('od-d60f70b879f053bac0e3de93a542956f','研发中心'),scope('od-1a0ae4516313943a670246b7733a1acc','生产供应链中心 > 采购部'),scope('od-8f7dc6433a22d478e1e79967b8413066','生产供应链中心 > 品质部 > 内部执行组')],onboardingBlocker:'产品周报存在负责人缺失及多人负责的计分记录，需核对看板过滤与实际归属'},
 {sourceId:'independent-site-okr',sourceName:'独立站组 OKR 多维表格',family:'standard',profileKey:'website',appToken:'IwkDbrLxIajJMusSs11cdEBdnqX',tableId:'tblRWeUwKFqfp6BC',dashboardId:'blkLBaMvmzgewBTJ',scopes:[scope('od-24ebfe4afc8b33e2cafe81ca72bd3732','品牌事业部 > 独立站组')],onboardingBlocker:'独立站存在考核月份缺失及多人负责的计分记录，需明确年份月份及负责人'},
 {sourceId:'overseas-warehouse-okr',sourceName:'海外仓 OKR 多维表格',family:'standard',profileKey:'warehouse',appToken:'CuSzbTaDPagGSmspqnIcQrztnNG',tableId:'tblNDEBvD0XiAAcD',dashboardId:'blknyJ9T0lUCMH9q',scopes:[scope('od-54cbd22f7776765d5714c4c505a3cb89','品牌事业部 > 海外仓')],onboardingBlocker:'海外仓须配置经核实的负责人飞书身份，并核对加权得分单位及看板汇总规则'},
 {sourceId:'amazon-second-team-okr',sourceName:'亚马逊二组 OKR 多维表格',family:'complex',profileKey:'mo',appToken:'DfMdbgoeyaWwvpsq0Tjcti9enAb',tableId:'tblegrHbA0sHjzep',dashboardId:'blkFYeoLbtYDlX8H',scopes:[scope('od-e475869969029f6d116fe8ab9dfe40c8','品牌事业部 > 亚马逊组 > 亚马逊二组')]},
 {sourceId:'amazon-first-team-okr',sourceName:'亚马逊一组 OKR 多维表格',family:'complex',profileKey:'wang',appToken:'ZSwnb1lgPax9zvsw2Qrc5YEQnre',tableId:'tbl7htgudEE60NVX',dashboardId:'blkQojDGQtPoRe5m',scopes:[scope('od-8649574fcc984374ff188f5827eca7a6','品牌事业部 > 亚马逊组 > 亚马逊一组'),scope('od-5a2e26c1c9d7081f3a1987eb680910be','品牌事业部 > 产品市场组'),scope('od-e475869969029f6d116fe8ab9dfe40c8','品牌事业部 > 亚马逊组 > 亚马逊二组')],onboardingBlocker:'亚马逊一组来源尚待核对绩效看板的真实计分过滤规则及跨来源重叠'},
 {sourceId:'demand-planning-okr',sourceName:'计划组 OKR 多维表格',family:'standard',profileKey:'planning',appToken:'T5hAbQX8dag57NsdIzwcKugZn4O',tableId:'tbl484DQXpHgpCNd',dashboardId:'blkDeQqEpXtqO0Ti',scopes:[scope('od-f9cd6c4d701be23d54677e11478b1da9','品牌事业部 > 计划组')]}
];

/** Registration does not enable a source. The existing per-source service
 * settings retain the default disabled state until an administrator enables it.
 * The warehouse account is reviewed operational configuration, never a name
 * lookup at runtime and never an employee identifier committed into this file.
 */
export function createDepartmentOkrSources({warehouseOwnerOpenId}={}){
 ensure(warehouseOwnerOpenId===undefined||warehouseOwnerOpenId===null||warehouseOwnerOpenId===''||typeof warehouseOwnerOpenId==='string'&&/^ou_[A-Za-z0-9_-]+$/.test(warehouseOwnerOpenId),'海外仓负责人飞书身份配置无效',500);
 return freeze(definitions.map(definition=>({
  ...structuredClone(definition),
  sourceUrl:`https://zcn9e8twl6ic.feishu.cn/base/${definition.appToken}?table=${definition.tableId}`,
  hour:9,timezone:'Asia/Shanghai',
  ...(definition.profileKey==='warehouse'?{profileOverrides:{ownerMap:warehouseOwnerOpenId?{'廉浩':{openId:warehouseOwnerOpenId,name:'廉浩'}}:{}}}:{})
 })));
}
