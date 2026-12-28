export const MODULE_LABELS={quality:'核心素质',collaboration:'跨部门评分',okr:'OKR'};
// 不配置跨部门评分（HRBP按岗位设置）：只剩工作任务和价值观，跨部门的权重并入工作任务，照常合成总分。季度考核固定包含跨部门。
export const noCross=a=>a?.noCross===true&&a.kind!=='quarter';
export const moduleEnabled=(a,key)=>a?.moduleParticipation?.[key]!==false&&!(key==='collaboration'&&noCross(a));
export const supportedModuleControl=a=>a?.collaborationMode==='monthly'&&['hrbp_okr','ratings_only'].includes(a.assessmentScope);
export const availableModules=a=>(a?.assessmentScope==='ratings_only'?['quality','collaboration']:['quality','collaboration','okr']).filter(k=>k!=='collaboration'||!noCross(a));
export const formWeights=(a,w)=>noCross(a)&&w?{...w,okr:w.okr+w.collaboration,collaboration:0}:w;
export const hasModuleExemptions=a=>supportedModuleControl(a)&&availableModules(a).some(key=>!moduleEnabled(a,key));
export const isIndependentModules=a=>a?.assessmentScope==='ratings_only'||hasModuleExemptions(a);
export const allModulesDisabled=a=>supportedModuleControl(a)&&availableModules(a).every(key=>!moduleEnabled(a,key));
export const collaborationContext=a=>a?.moduleWorkflowId||a?.monthlySubmission?.id||'';
export function collaborationReady(a){
 if(!a||!moduleEnabled(a,'collaboration'))return false;
 if(a.monthlySubmission?.status==='submitted')return true;
 // 考评表提交维护确认后，跨部门评分立即开始，不等员工自评；员工被退回修改期间暂停，重新提交后再评。
 if(a.crossStartedAt&&a.moduleWorkflowId&&a.monthlySubmission?.status!=='returned')return true;
 return !!(a.moduleWorkflowId&&a.collaborationStartedByExemption&&(!moduleEnabled(a,'quality')||a.monthlySubmission?.status!=='returned'));
}
