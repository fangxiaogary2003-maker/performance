// CEO、品牌事业部总经理：按岗位判断。下属的考评表由HRBP或下属本人维护，这两位只查看、评分或确认。
export const isTopLeader=p=>!!p&&p.active!==false&&(/^(CEO|首席执行官)$/i.test((p.position||'').trim())||((p.position||'').trim()==='事业部总经理'&&/^品牌事业部/.test(p.departmentPath||p.dept||'')));
