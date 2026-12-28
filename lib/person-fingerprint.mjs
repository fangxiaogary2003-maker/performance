import {personType} from './employment-type.mjs';
import {assessPlan} from './assess-kind.mjs';
// “保存人员配置”的版本指纹：编辑弹窗打开时记下，保存时服务器核对。
// 相同才保存，这样页面过期时可以安全地自动重试，又不会覆盖别人刚改过的同一人员。
export const personFingerprint=p=>JSON.stringify([p?.name||'',p?.dept||'',p?.position||'',p?.managerId||null,p?.hrbpId||null,p?.hrdId||null,[...(p?.roles||[])].sort(),p?.active!==false,personType(p),...(assessPlan(p)!=='monthly'?['plan:'+assessPlan(p)]:[]),...(p?.coHrbpIds?.length?['co:'+[...p.coHrbpIds].sort().join(',')]:[])]);
