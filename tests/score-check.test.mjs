import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src=f=>fs.readFileSync(new URL('../app/'+f,import.meta.url),'utf8');
const body=src('score-check.tsx').match(/export const scoreMissing=\(value:string,number:boolean,min='0',max='10'\)=>(.*);/)[1];
const missing=new Function('value','number','min','max','return '+body);
test('未评分判断：空、超出范围算未完成，0分和说明文字算完成',()=>{
 for(const v of ['','  ','-1','10.1','12'])assert.equal(missing(v,true,'0','10'),true,v);
 for(const v of ['0','7.5','10'])assert.equal(missing(v,true,'0','10'),false,v);
 assert.equal(missing('83',true,'0','100'),false);assert.equal(missing(' ',false,'',''),true);assert.equal(missing('按期完成',false,'',''),false);
});
test('各评分身份提交前都先检查是否评完',()=>{
 for(const f of ['manager-review.tsx','hrbp-review.tsx'])assert.match(src(f),/if\(!part&&!check\.run\(\)\)return;/,f);
 for(const f of ['monthly-assessment-form.tsx','monthly-collaboration.tsx','work-sheet.tsx']){const t=src(f);assert(t.includes('check.run()'),f);assert(t.includes('<ScoreCheck'),f);assert(t.includes('data-score='),f);}
});
