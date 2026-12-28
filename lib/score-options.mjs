import {SCORE_LEVELS,SCORE_GUIDES} from './work-sheet.mjs';
// 10分制评分统一按0.5分一档选择。
export const SCORE_STEP=0.5;
export const SCORE_VALUES=Array.from({length:21},(_,i)=>i*SCORE_STEP);
// 把“说明(9-10);说明(7.5-8.9);…;说明(<6)”拆成档位；格式不符合时返回 null，由界面显示原文。
export function parseBands(standard){
 const parts=String(standard||'').split(/[;；]/).map(x=>x.trim()).filter(Boolean),bands=[];
 for(const p of parts){const m=p.match(/^(.*?)[(（]\s*(?:([<＜])\s*([\d.]+)|([\d.]+)\s*[-—~]\s*([\d.]+))\s*[)）]$/);if(!m)return null;bands.push(m[2]?{from:0,range:'低于'+m[3],text:m[1]}:{from:Number(m[4]),range:m[4]+'—'+m[5],text:m[1]});}
 return bands.length>1&&bands.at(-1).from===0&&bands.every((b,i)=>!i||b.from<bands[i-1].from)?bands:null;
}
// 时效、质量评分标准。
export const taskGuide=key=>{const g=SCORE_GUIDES.find(g=>g.key===key);return {title:g.title,basis:g.basis,bands:SCORE_LEVELS.map(l=>({from:l.from,range:l.range,name:l.name,text:l[key]}))};};
export const itemGuide=item=>{const bands=parseBands(item.standard);return bands?{title:item.name+'评分标准',bands}:{title:item.name+'评分标准',basis:item.standard};};
export const levelGuide=(title,basis='')=>({title,basis});
// 每一档可选的分数，从高档到低档，档内从低到高。
export const bandScores=(bands,i)=>SCORE_VALUES.filter(v=>v>=bands[i].from&&(!i||v<bands[i-1].from));
// 键盘上下键每次0.5分；原有的非整档分数先靠到最近一档。
export const stepScore=(value,dir)=>{if(typeof value!=='number'||!Number.isFinite(value))return 7.5;const next=dir>0?Math.floor(value/SCORE_STEP+1e-9)+1:Math.ceil(value/SCORE_STEP-1e-9)-1;return Math.min(10,Math.max(0,next*SCORE_STEP));};
