// The whole company's data shares one revision, so any save by anyone makes other open pages "stale" and the server
// answers 409 PAGE_REVISION_CONFLICT. revisionFetch is a drop-in fetch for page actions that:
//  1. tells the page to reload its data (event "performance:stale"), so the next click never fails for the same reason;
//  2. for actions the server fully re-checks against the current state, retries once with the latest revision.
export const STALE_EVENT='performance:stale';
export const STALE_MESSAGE='其他人刚更新了数据，页面已自动刷新，请核对后再操作一次';
// The server re-validates these against the live data (status, submission round, permissions), so a retry is safe.
export const RETRYABLE=new Set(['publish','publishResults','sendResultMail','testResultMail','returnToScorer','assignMonthlyCollaboration','carryMonthlyReviewers','importHrbpOkr','cycle-reports/nudge-person','cycle-reports/refresh','cycle-reports/nudge','cycle-reports/manual-nudge',
 // 架构管理 / 人员关系 / 本期名单 / 参评设置: the server re-checks permissions and current state (roster state, expectedVersion, “没有变化”).
 'setDepartment','setPersonRelations','setRosterParticipation','setAssessmentModules','enrollCycle',
 // 保存人员配置：带上打开弹窗时的人员指纹，服务器核对未被他人改过才保存。
 'savePerson',
 // 按员工类型更新等级：服务器逐人核对页面上看到的新类型和新等级仍然一致。
 'syncTypeGrades',
 // 工作任务考核表 / 季度考核：带考核表版本或上次保存时间，服务器核对没有被他人改过才保存。
 'setSelfScoring','submitHrbpReview','submitManagerReview','suggestScoreAdjust','withdrawScoreSuggestion','saveScoreAdjust','saveWorkSheet','removeSheetFile','importWorkSheets','removeWorkSheet','scoreWorkSheet','setQuarterProfit','saveAdjustRules','setPersonType','setAssessPlan','setCycleKind','startRegular','launchCycle','setCycleFinished','setCrossReview','setDirectScore','saveFormSetup','setFormPlan','confirmForms','removeTaskLink']);
export const actionOf=url=>{const m=String(url).match(/\/api\/([^?#]+)/);return m?m[1]:'';};
export const retryable=url=>{const a=actionOf(url);return RETRYABLE.has(a)||a.startsWith('collaboration/')||a.startsWith('cycle-reports/');};
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
export async function revisionFetch(url,init={},{fetchImpl=globalThis.fetch,notify=()=>{try{globalThis.dispatchEvent?.(new Event(STALE_EVENT));}catch{}}}={}){
 const first=await fetchImpl(url,init);
 if(first.status!==409||typeof init.body!=='string')return first;
 let x;try{x=await first.clone().json();}catch{return first;}
 if(x?.code!=='PAGE_REVISION_CONFLICT')return first;
 notify();
 if(retryable(url)&&Number.isSafeInteger(x.currentRevision)){
  let body;try{body=JSON.parse(init.body);}catch{return json(409,{...x,error:STALE_MESSAGE});}
  const again=await fetchImpl(url,{...init,body:JSON.stringify({...body,revision:x.currentRevision})});
  if(again.ok)notify();
  return again;
 }
 return json(409,{...x,error:STALE_MESSAGE});
}
