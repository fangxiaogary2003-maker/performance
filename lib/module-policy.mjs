export const MODULE_LABELS={quality:'核心素质',collaboration:'跨部门评分',okr:'OKR'};
export const moduleEnabled=(a,key)=>a?.moduleParticipation?.[key]!==false;
export const supportedModuleControl=a=>a?.collaborationMode==='monthly'&&['hrbp_okr','ratings_only'].includes(a.assessmentScope);
export const availableModules=a=>a?.assessmentScope==='ratings_only'?['quality','collaboration']:['quality','collaboration','okr'];
export const hasModuleExemptions=a=>supportedModuleControl(a)&&availableModules(a).some(key=>!moduleEnabled(a,key));
export const isIndependentModules=a=>a?.assessmentScope==='ratings_only'||hasModuleExemptions(a);
export const allModulesDisabled=a=>supportedModuleControl(a)&&availableModules(a).every(key=>!moduleEnabled(a,key));
export const collaborationContext=a=>a?.moduleWorkflowId||a?.monthlySubmission?.id||'';
export function collaborationReady(a){
 if(!a||!moduleEnabled(a,'collaboration'))return false;
 if(a.monthlySubmission?.status==='submitted')return true;
 return !!(a.moduleWorkflowId&&a.collaborationStartedByExemption&&(!moduleEnabled(a,'quality')||a.monthlySubmission?.status!=='returned'));
}
