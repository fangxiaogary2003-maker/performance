import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {SCORE_VALUES,parseBands,taskGuide,itemGuide,bandScores,stepScore} from '../lib/score-options.mjs';
import {scoreLevel} from '../lib/work-sheet.mjs';
import {FORM_TEMPLATE} from '../lib/form-engine.mjs';
import {TALENT_ITEMS,crossItems,qualityItems} from '../lib/quarter-items.mjs';
const all=g=>g.bands.flatMap((b,i)=>bandScores(g.bands,i)).sort((a,b)=>a-b);
test('评分按0.5分一档，从0到10共21个分值',()=>{assert.equal(SCORE_VALUES.length,21);assert.equal(SCORE_VALUES[0],0);assert.equal(SCORE_VALUES.at(-1),10);assert(SCORE_VALUES.every((v,i)=>v===i*0.5));});
test('时效、质量的每个分值都归在对应等级里，不漏不重',()=>{
 for(const k of ['timeliness','quality']){const g=taskGuide(k);assert.deepEqual(all(g),SCORE_VALUES);g.bands.forEach((b,i)=>{for(const v of bandScores(g.bands,i))assert.equal(scoreLevel(v),b.name);assert(b.text);});}
 assert.match(taskGuide('timeliness').basis,/交付时效要求/);assert.match(taskGuide('quality').basis,/交付标准要求/);
});
test('综合素质、跨部门、价值观、人才建设的标准都能拆成档位并覆盖全部分值',()=>{
 for(const i of [...FORM_TEMPLATE.quality,...FORM_TEMPLATE.collaboration,...TALENT_ITEMS,...crossItems({kind:'quarter'}),...qualityItems({kind:'quarter'})]){const g=itemGuide(i);assert(g.bands,i.name);assert.deepEqual(all(g),SCORE_VALUES,i.name);for(const b of g.bands)assert(i.standard.includes(b.text),i.name);}
});
test('标准格式无法拆分时显示原文，不影响选分',()=>{assert.equal(parseBands('按目标完成率打分'),null);assert.equal(parseBands(''),null);const g=itemGuide({name:'指标',standard:'按完成率'});assert.equal(g.bands,undefined);assert.equal(g.basis,'按完成率');});
test('键盘每次调整0.5分；原有的非整档分数先靠到相邻一档',()=>{assert.equal(stepScore(8,1),8.5);assert.equal(stepScore(8,-1),7.5);assert.equal(stepScore(8.8,1),9);assert.equal(stepScore(8.8,-1),8.5);assert.equal(stepScore(10,1),10);assert.equal(stepScore(0,-1),0);assert.equal(stepScore(null,1),7.5);});
test('10分制评分框全部用同一个选分组件',()=>{for(const f of fs.readdirSync(new URL('../app/',import.meta.url)).filter(f=>f.endsWith('.tsx')&&f!=='score-input.tsx')){const t=fs.readFileSync(new URL('../app/'+f,import.meta.url),'utf8');assert(!/step=(\{0\.1\}|"0\.1")[^>]*评分|评分[^>]*step=(\{0\.1\}|"0\.1")/.test(t),f);}});
