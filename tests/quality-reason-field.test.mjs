import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

// Verify actual rendered form controls, including HTML required semantics.
await mkdir(resolve('work'),{recursive:true});
const bundle=resolve('work','quality-reason-render-'+crypto.randomUUID()+'.mjs');
const built=await build({entryPoints:['app/monthly-assessment-form.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',write:false,logLevel:'silent'});
await writeFile(bundle,built.outputFiles[0].contents);
const {QualitySelfReasonField}=await import(pathToFileURL(bundle).href);
after(()=>unlink(bundle));
const render=(value,reason='')=>renderToStaticMarkup(React.createElement(QualitySelfReasonField,{item:{key:'q1',name:'整体目标导向'},value,reason,disabled:false,onChange(){},assessmentId:'render-test'}));

test('7.5至不足9分填写框保持打开且选填，9分开始必填',()=>{
 for(const value of [7.5,8,8.8,8.9,8.9999]){const html=render(value);assert(html.includes('<textarea'));assert(!html.includes('required=""'));assert(html.includes('（选填）'));}
 for(const value of [9,9.01,10]){const html=render(value);assert.match(html,/<textarea[^>]*required=""/);assert(html.includes('9分及以上'));assert(html.includes('本人贡献'));}
});
test('低于7.5分的界面明确要求具体事项和原因，未输入有效分数时可先写说明',()=>{
 for(const value of [0,6,7.4,7.4999]){const html=render(value);assert.match(html,/<textarea[^>]*required=""/);assert(html.includes('低分原因'));assert(html.includes('aria-describedby="self-reason-render-test-q1"'));}
 for(const value of ['',null,NaN,Infinity]){const html=render(value);assert(html.includes('<textarea'));assert(!html.includes('required=""'));}
});
test('分数进出必填区间时原说明保留，选填区间仍可编辑且内容安全转义',()=>{
 const reason='事项：主动补位，完成交付 <script>example</script>';
 const high=render(9.1,reason),middle=render(8.8,reason),back=render(9,reason);
 for(const html of [high,middle,back]){assert(html.includes('事项：主动补位'));assert(html.includes('&lt;script&gt;'));assert(!html.includes('<script>'));}
 assert(middle.includes('<textarea'));assert(!middle.includes('required=""'));assert.match(back,/<textarea[^>]*required=""/);
});
