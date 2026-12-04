export const ACCOUNT_DISABLED_MESSAGE='该账号已被管理员停用，请联系管理员核对人员状态。已有绩效记录保留，无需重新申请开通。';
export const ACCOUNT_BINDING_CONFLICT_MESSAGE='飞书身份存在重复绑定，请联系管理员核对原账号，暂不能登录或新建人员。';
// Resolve all records, including disabled ones, before deciding an identity is new.
export function feishuPersonBinding(s,openId){
 const matches=openId?s.people.filter(p=>p.feishuOpenId===openId):[];
 if(matches.length>1)return {status:'conflict',person:null};
 const person=matches[0]||null;
 return {status:!person?'missing':person.active?'active':'disabled',person};
}
