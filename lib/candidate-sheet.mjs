// 候选打分：recognise the assessment sheets the company actually uses and score each one by its own written rule.
// Shared by the browser (preview, live total) and the server (the authority for what is stored).
import {ensure} from './errors.mjs';
import {FORM_TEMPLATE} from './form-engine.mjs';

const num=v=>{if(typeof v!=='string'||!v.trim())return null;const n=Number(v.trim().replace(/%$/,''));return Number.isFinite(n)?n:null;};
const flat=v=>String(v||'').replace(/\s+/g,'');
const cut=(v,max=6000)=>String(v||'').trim().slice(0,max);
export const round2=n=>Math.round((n+Number.EPSILON*Math.max(1,Math.abs(n)))*100+1e-7)/100;
const within=(v,max)=>v!==null&&v>=0&&v<=max?v:null;

const GRADES={
 okr_three:t=>t>=90?'优秀':t>=85?'良好':t>=75?'合格':t>=70?'待改进':'不合格',
 okr_work:(t,p)=>t<70?'不合格':t<75||p.work<75||p.core<75?'待改进':t>=90?'优秀':'合格',
 points_work:(t,p)=>t<70||p.work<70||p.core<70?'不合格':t<75||p.work<75||p.core<75?'待改进':t>=90?'优秀':t>=85?'良好':'合格',
 b_sales:t=>t>=95?'卓越':t>=85?'优秀':t>=75?'合格':t>=65?'不合格':'严重不合格',
 weekly:()=>null,
};
export const LAYOUTS={
 okr_three:{name:'OKR三部分考核表',rule:'总分 = OKR × 50% + 跨部门协作 × 20% + 核心素质 × 30% + 加分，最高100分。核心素质 = 上级 × 60% + HR × 40%。优秀≥90，良好≥85，合格≥75，待改进≥70，其余不合格。触碰红线为0分、不合格。'},
 okr_work:{name:'OKR任务部署考核表',rule:'工作事项 = OKR × 70% + 跨部门评分 × 30%；总分 = 工作事项 × 70% + 核心素质 × 30% + 加分，最高100分。核心素质 = 上级 × 60% + HR × 40%。优秀≥90，合格≥75，待改进≥70，其余不合格；工作事项或核心素质任一项低于75分，等级最高为待改进。触碰红线为0分、不合格。'},
 points_work:{name:'任务赋分考核表',rule:'工作任务 = 各项得分合计 ÷ 满分；工作事项 = 工作任务 × 70% + 跨部门协作 × 30%；总分 = 工作事项 × 70% + 核心素质 × 30% + 加分，最高100分。优秀≥90，良好≥85，合格≥75，待改进≥70，其余不合格；工作事项或核心素质低于75分最高为待改进，低于70分为不合格。'},
 b_sales:{name:'业务员行为考核表',rule:'总分 = 七个维度得分合计（满分100）± 加减分（10分封顶）。卓越≥95，优秀≥85，合格≥75，不合格≥65，低于65为严重不合格。考核评语必填。'},
 weekly:{name:'工作周报',rule:'原周报没有评分标准和权重：按“本周工作完成情况”的各工作项等权计算，每项0—10分，换算为百分制。不判定等级。'},
};

/* ---------- recognising a sheet ---------- */
const PERIOD=/(20\d{2})\s*[年.\-_/]\s*(0?[1-9]|1[0-2])(?!\d)/;
const monthIn=v=>{const m=PERIOD.exec(String(v||''));return m?m[1]+'-'+m[2].padStart(2,'0'):null;};
const serialMonth=v=>{const n=num(v);return n!==null&&n>43000&&n<60000?new Date(Date.UTC(1899,11,30)+Math.floor(n)*864e5).toISOString().slice(0,7):null;};
function labelled(rows,label){
 for(const row of rows.slice(0,8))for(let i=0;i<row.length;i++){
  const cell=row[i]||'',m=new RegExp('^'+label+'\\s*[:：]\\s*(.+)$','s').exec(cell);
  if(m)return m[1].trim();
  if(flat(cell).replace(/[:：]$/,'')===label){for(let j=i+1;j<row.length;j++)if(row[j])return /^(部门|岗位|姓名|考核月份|直属上级|上月得分|所属部门|当前档位.*|备注)$/s.test(flat(row[j]))?'':row[j].trim();return '';}
 }
 return '';
}
const headerAt=(rows,tests,from=0)=>{for(let i=from;i<rows.length;i++){const cells=rows[i].map(flat);if(tests.every(t=>cells.some(c=>t.test(c))))return i;}return -1;};
const col=(row,test,nth=0)=>row.map(flat).map((c,i)=>test.test(c)?i:-1).filter(i=>i>=0)[nth]??-1;
const slot=(key,label,share,max,self,preset)=>({key,label,share,max,...(within(self,max)!==null?{self}:{}),...(within(preset,max)!==null?{preset}:{})});
// Two blank official columns are one decision for the single rater; a filled one stays as recorded in the source sheet.
function pair(a,b,max=10){
 return a.preset===undefined&&b.preset===undefined?[slot('score','评分',1,max,a.self)]:[a,b];
}
const TEMPLATE_NAMES=FORM_TEMPLATE.quality.map(q=>({name:q.name,start:flat(q.standard).slice(0,8)}));
const templateName=standard=>TEMPLATE_NAMES.find(q=>flat(standard).startsWith(q.start))?.name||'';

// OKR items are always scored 0—10. A standard written for another full mark is rescaled in proportion,
// and each band runs up to just below the next one so that every one-decimal score has a band.
export function tenPointStandard(text){
 const band=/[（(]\s*(\d+(?:\.\d+)?)\s*(?:[-—–~～]\s*(\d+(?:\.\d+)?)\s*)?分\s*[）)]/g,bands=[...text.matchAll(band)].map(m=>({low:Number(m[1]),high:Number(m[2]??m[1])}));
 const full=bands[0]?.high;
 if(bands.length<2||!full||full===10||bands.at(-1).low!==0||bands.some((b,i)=>b.low>b.high||i>0&&b.high>=bands[i-1].low))return text;
 const lows=bands.map(b=>Math.round(b.low/full*100)/10),show=n=>String(Math.round(n*10)/10);let i=0;
 return text.replace(band,()=>{const low=lows[i],high=i?lows[i-1]-.1:10;i++;return '（'+(show(low)===show(high)?'':show(low)+'-')+show(high)+'分）';});
}
function okrTasks(rows,h){
 const head=rows[h],c={group:col(head,/^承接目标/),name:col(head,/^任务描述/),standard:col(head,/^交付物标准/),timing:col(head,/^任务交付时间/),weight:col(head,/^权重$/),summary:col(head,/^员工总结/),
  ts:col(head,/^时效自评/),tm:col(head,/^时效上级评/),qs:col(head,/^质量自评/),qm:col(head,/^质量上级评/)};
 const items=[];
 for(let i=h+1;i<rows.length&&num(rows[i][0])!==null;i++){
  const r=rows[i];if(!r[c.name]&&!r[c.group])continue;
  const graded=/分[）)]/.test(r[c.name]||'')&&(r[c.name]||'').length>60;
  items.push({id:'t'+(items.length+1),group:cut(r[c.group],300),name:graded?cut(r[c.group],300):cut(r[c.name],2000),standard:tenPointStandard(graded?cut(r[c.name]):cut(r[c.standard])),
   ...(graded&&r[c.standard]?{deliverable:cut(r[c.standard])}:{}),timing:cut(r[c.timing],1000),weight:num(r[c.weight]),summary:cut(r[c.summary]),
   slots:[slot('time','时效',.5,10,num(r[c.ts]),num(r[c.tm])),slot('quality','质量',.5,10,num(r[c.qs]),num(r[c.qm]))]});
 }
 return items;
}
function crossItems(rows,h){
 const head=rows[h],points=col(head,/^评分标准/)>=0?col(head,/^评分标准/):-1,weight=col(head,/^权重/),self=col(head,/^自评/),r1=col(head,/^跨部门评(分1|分人1)/),r2=col(head,/^跨部门评(分2|分人2)/),items=[];
 for(let i=h+1;i<rows.length&&items.length<5;i++){
  const r=rows[i],w=num(r[weight]),standard=r[points]||'';if(w===null||!standard)break;
  const inline=/^\d\.\s*(\S+)\s*\n([\s\S]*)$/.exec(standard);
  items.push({id:'x'+(items.length+1),group:'',name:cut(inline?inline[1]:r[0],200),standard:cut(inline?inline[2]:standard),weight:w,
   slots:pair(slot('r1','跨部门评分 1',.5,10,num(r[self]),num(r[r1])),slot('r2','跨部门评分 2',.5,10,null,num(r[r2])))});
 }
 return items;
}
function coreItems(rows,h){
 const head=rows[h],standard=col(head,/^评分标准/),weight=col(head,/^权重/),self=col(head,/自评分/),cases=col(head,/典型事例|当月事例/),manager=col(head,/^上级评分/),hr=col(head,/^(HR|HRBP)评分/),items=[];let group='';
 for(let i=h+1;i<rows.length&&items.length<6;i++){
  const r=rows[i],w=num(r[weight]),text=r[standard]||'';if(w===null||!text)break;
  const named=standard>=2&&r[1]&&cases!==1&&!/评分/.test(r[1])?r[1]:'';if(r[0])group=r[0];
  items.push({id:'q'+(items.length+1),group:named?cut(group,200):'',name:cut(named||templateName(text)||r[0]||'核心素质 '+(items.length+1),200),standard:cut(text),weight:w,summary:cut(r[cases]),
   slots:pair(slot('manager','上级评分',.6,10,num(r[self]),num(r[manager])),slot('hr','HR评分',.4,10,null,num(r[hr])))});
 }
 return items;
}
function bonusOf(rows){
 const r=rows.find(r=>/^加分(项|（百分制）)?$/.test(flat(r[0]))&&/突出贡献/.test(r[2]||''));
 return [{id:'bonus',name:'加分',standard:cut(r?.[2]||'岗位职责之外对公司有突出贡献',500),min:0,max:10,sign:1}];
}
const redlineOf=rows=>{const r=rows.find(r=>flat(r[0])==='红线项');return r?cut(r[2],2000):'';};
function salesSheet(rows){
 const sections=[],adjustments=[];let current=null,columns=null;
 for(const r of rows){
  const first=r[0]||'',dim=/^维度.+?：(.+?)（(\d+)分）/.exec(first);
  if(dim){current={key:'d'+(sections.length+1),title:dim[1].trim(),note:(/评价人：(.+)$/.exec(first)||[])[1]?.trim()||'',weight:Number(dim[2]),items:[]};sections.push(current);columns=null;continue;}
  if(/^三、加减分项/.test(first)){current=null;continue;}
  if(flat(first)==='序号'&&current){columns={self:col(r,/^自评分/),score:col(r,/^得分/),note:col(r,/^备注/)};continue;}
  if(/^\d+\.\d+$/.test(first)){
   if(current&&columns){const max=num(r[2]);if(max===null)continue;current.items.push({id:'i'+first.replace('.','_'),group:first,name:cut(r[1],300),standard:cut(r[3]),weight:max,summary:cut(r[columns.note]),slots:[slot('score','得分',1,max,num(r[columns.self]),num(r[columns.score]))]});}
   else{const m=/^([+＋\-－−])\s*(\d+)\s*[~～—-]\s*(\d+)\s*分/.exec(r[3]||'');if(m)adjustments.push({id:'a'+first.replace('.','_'),name:cut(r[1],500),standard:cut(r[3],100),min:Number(m[2]),max:Number(m[3]),sign:/[+＋]/.test(m[1])?1:-1});}
  }
 }
 return {sections,adjustments};
}
function weeklySheet(rows){
 const items=[],plans=[];let part='',group='';
 for(const r of rows.slice(1)){
  const first=r[0]||'',detail=r[1]||'',status=r[2]||'';
  if(/^一、/.test(first)){part='done';continue;}if(/^二、/.test(first)){part='plan';continue;}
  if(!detail&&!status){group=first.replace(/^\d+\s*[.、]\s*/,'');continue;}
  if(flat(first)==='工作项目'||!first)continue;
  const row={group:cut(group,200),name:cut(first.replace(/^\d+\s*[.、]\s*/,''),300),text:cut(detail),status:cut(status.replace(/^\d+\s*[.、]\s*/,''),500)};
  if(part==='plan')plans.push(row);
  else if(part==='done')items.push({id:'w'+(items.length+1),group:row.group,name:row.name,standard:'',summary:row.text,status:row.status,weight:1,slots:[slot('score','评分',1,10)]});
 }
 return {items,plans};
}

export function parseCandidateSheet(input,fileName=''){
 ensure(Array.isArray(input)&&input.length>0&&input.length<=2000&&input.every(r=>Array.isArray(r)&&r.length<=300),'没有读到表格内容，请核对文件');
 const rows=input.map(r=>Array.from(r,c=>String(c??'').trim())),title=rows[0].find(Boolean)||'',warnings=[];
 const file=cut(fileName,200),okr=headerAt(rows,[/^任务描述/,/^交付物标准/,/^权重$/]),points=headerAt(rows,[/^核心考核项/,/^赋分$/,/^上级评分/]);
 const cross=headerAt(rows,[/^跨部门评(分1|分人1)/]),core=headerAt(rows,[/^权重/,/^上级评分/,/^(HR|HRBP)评分/]);
 let layout,sections=[],adjustments=[],redline='',plans;
 if(okr>=0){
  layout=rows.some(r=>/^一、OKR绩效考评/.test(flat(r[0])))?'okr_three':'okr_work';
  const share=layout==='okr_three'?[50,20,30]:[49,21,30];
  sections=[{key:'okr',title:'OKR任务',part:layout==='okr_work'?'work':undefined,weight:share[0],items:okrTasks(rows,okr)},
   {key:'cross',title:layout==='okr_three'?'跨部门协作':'跨部门评分',part:layout==='okr_work'?'work':undefined,weight:share[1],items:cross<0?[]:crossItems(rows,cross)},
   {key:'core',title:'核心素质',part:'core',weight:share[2],items:core<0?[]:coreItems(rows,core)}];
  adjustments=bonusOf(rows);redline=redlineOf(rows);
 }else if(points>=0){
  layout='points_work';const head=rows[points],c={group:col(head,/^项目类别/),name:col(head,/^核心考核项/),detail:col(head,/^任务细项/),summary:col(head,/^工作总结/),standard:col(head,/^评分标准/),max:col(head,/^赋分$/),self:col(head,/^自评分/),score:col(head,/^上级评分/)},items=[];
  let group='',name='',detail='',summary='';
  for(let i=points+1;i<rows.length&&!/^合计/.test(rows[i][0]||'');i++){
   const r=rows[i],max=num(r[c.max]);if(max===null)continue;
   if(r[c.group]){group=r[c.group];name=r[c.name]||'';detail=r[c.detail]||'';summary=r[c.summary]||'';}
   const heading=(r[c.standard]||'').split(/[：:\n]/)[0].replace(/^\d+\s*、\s*/,'').trim();
   items.push({id:'t'+(items.length+1),group:cut(group,300),name:cut(heading||name,300),standard:cut(r[c.standard]),...(r[c.group]?{deliverable:cut(name,2000),summary:cut([detail,summary].filter(Boolean).join('\n\n'))}:{}),weight:max,slots:[slot('score','得分',1,max,num(r[c.self]),num(r[c.score]))]});
  }
  sections=[{key:'task',title:'工作任务',part:'work',weight:49,items},{key:'cross',title:'跨部门协作',part:'work',weight:21,items:cross<0?[]:crossItems(rows,cross)},{key:'core',title:'核心素质',part:'core',weight:30,items:core<0?[]:coreItems(rows,core)}];
  adjustments=bonusOf(rows);redline=redlineOf(rows);
 }else if(rows.some(r=>/^维度.+（\d+分）/.test(r[0]||''))){
  layout='b_sales';({sections,adjustments}=salesSheet(rows));
 }else if(headerAt(rows,[/^工作项目$/,/^执行情况$/,/^完成状态$/])>=0){
  layout='weekly';const weekly=weeklySheet(rows);plans=weekly.plans;sections=[{key:'weekly',title:'本周工作完成情况',weight:100,items:weekly.items}];
  warnings.push('原周报没有评分标准和权重，系统按各工作项等权计算');
 }
 ensure(layout,'没有识别出这份表的格式。目前支持：OKR任务考核表、任务赋分考核表、业务员行为考核表和工作周报');
 for(const s of sections){
  ensure(s.items.length>0&&s.items.length<=200,'“'+s.title+'”没有识别到考核项，请核对表格');
  ensure(s.items.every(i=>typeof i.weight==='number'&&i.weight>0),'“'+s.title+'”有考核项缺少权重或分值，请在原表补齐');
  const total=s.items.reduce((n,i)=>n+i.weight,0);
  if(['okr_three','okr_work'].includes(layout)||s.key==='cross'||s.key==='core')ensure(Math.abs(total-1)<1e-6||Math.abs(total-100)<1e-6,'“'+s.title+'”的权重合计不是100%，请核对原表');
  if(layout==='b_sales')ensure(Math.abs(total-s.weight)<1e-6,'“'+s.title+'”的分值合计与维度满分不一致，请核对原表');
 }
 ensure(Math.abs(sections.reduce((n,s)=>n+s.weight,0)-100)<1e-6,'各部分满分合计不是100分，请核对原表');
 const name=labelled(rows,'姓名')||labelled(rows,'被考核人'),periods=[labelled(rows,'考核周期'),labelled(rows,'考核月份')],stated=monthIn(periods[0])||monthIn(periods[1])||serialMonth(periods[1]);
 const month=monthIn(title)||monthIn(file)||stated;
 if(stated&&month&&stated!==month)warnings.push('表内考核周期写的是 '+stated+'，标题或文件名是 '+month+'，按 '+month+' 识别');
 return {layout,title:cut(title,200),fileName:file,name:cut(name,60),month,department:cut(labelled(rows,'部门')||labelled(rows,'所属部门'),100),position:cut(labelled(rows,'岗位'),100),sections,adjustments,redline,...(plans?.length?{plans}:{}),warnings};
}
// The name written in the sheet wins; a file name is used only when it contains exactly one known person.
export function matchCandidate(sheet,people){
 const exact=sheet.name?people.filter(p=>p.name===sheet.name):[];
 if(exact.length)return exact.length===1?exact[0]:null;
 if(sheet.name)return null;
 const hits=people.filter(p=>p.name.length>=2&&sheet.fileName.includes(p.name)),longest=hits.filter(p=>!hits.some(q=>q!==p&&q.name.length>p.name.length&&q.name.includes(p.name)));
 return longest.length===1?longest[0]:null;
}
// Reuse a colleague's items for someone added without a sheet: no self-review, summary or recorded score carries over.
export function blankCandidateSheet(sheet){
 return {...structuredClone(sheet),name:'',department:'',position:'',warnings:sheet.layout==='weekly'?sheet.warnings.slice(0,1):[],plans:undefined,
  sections:sheet.sections.map(s=>({...s,items:s.items.map(({summary,status,slots,...i})=>({...i,slots:slots.some(x=>x.key==='time')?slots.map(({self,preset,...x})=>x):[slot('score',s.key==='cross'||s.key==='core'?'评分':slots[0].label,1,slots[0].max)]}))}))};
}

/* ---------- scoring ---------- */
export const sheetItems=sheet=>sheet.sections.flatMap(s=>s.items);
const value=(item,x,ratings)=>x.preset??ratings?.[item.id]?.[x.key]??null;
// 0—1, or null until every official score of the item is present.
export function itemScore(item,ratings){
 let sum=0;for(const x of item.slots){const v=value(item,x,ratings);if(v===null)return null;sum+=v/x.max*x.share;}
 return sum;
}
export function summarizeCandidate(sheet,record){
 const {ratings={},adjustments={},redline=false}=record||{};let open=0,filled=0;const parts={},partWeight={};
 const sections=sheet.sections.map(s=>{
  let score=0,complete=true;const weight=s.items.reduce((n,i)=>n+i.weight,0);
  for(const i of s.items){for(const x of i.slots)if(x.preset===undefined){open++;if(value(i,x,ratings)!==null)filled++;}
   const v=itemScore(i,ratings);if(v===null)complete=false;else score+=v*i.weight/weight;}
  const result=complete?score*100:null;
  if(s.part){partWeight[s.part]=(partWeight[s.part]||0)+s.weight;parts[s.part]=result===null||parts[s.part]===null?null:(parts[s.part]||0)+result*s.weight;}
  return {key:s.key,title:s.title,weight:s.weight,score:result===null?null:round2(result),raw:result};
 });
 for(const k of Object.keys(parts))if(parts[k]!==null)parts[k]=round2(parts[k]/partWeight[k]);
 const adjust=Math.max(-10,Math.min(10,sheet.adjustments.reduce((n,a)=>n+(adjustments[a.id]||0)*a.sign,0))),complete=sections.every(s=>s.raw!==null);
 const total=redline&&sheet.redline?0:complete?round2(Math.max(0,Math.min(100,sections.reduce((n,s)=>n+s.raw*s.weight/100,0)+adjust))):null;
 return {open,filled,complete:total!==null,adjust,total,grade:total===null?null:redline&&sheet.redline?'不合格（红线）':GRADES[sheet.layout](total,parts),parts,sections:sections.map(({raw,...s})=>s)};
}
// Validate what the rater sends; unknown items, filled official scores and out-of-range values are refused.
export function cleanCandidateScores(sheet,b){
 const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{},items=new Map(sheetItems(sheet).map(i=>[i.id,i])),ratings={},notes={},adjustments={};
 for(const [id,row] of Object.entries(plain(b.ratings))){
  const item=items.get(id);ensure(item,'考核项已更改，请刷新后重新核对',409);
  for(const [key,v] of Object.entries(plain(row))){
   if(v===null||v==='')continue;
   const x=item.slots.find(x=>x.key===key);ensure(x&&x.preset===undefined,'“'+item.name+'”的这项分数不能修改',409);
   ensure(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=x.max&&Math.abs(v*10-Math.round(v*10))<1e-9,'“'+item.name+'”须填写0—'+x.max+'分，最多一位小数');
   (ratings[id]||={})[key]=v;
  }
 }
 for(const [id,v] of Object.entries(plain(b.notes))){if(!v)continue;ensure(items.has(id)&&typeof v==='string'&&v.length<=1000,'评分说明最多1000字');if(v.trim())notes[id]=v.trim();}
 for(const [id,v] of Object.entries(plain(b.adjustments))){
  if(v===null||v===''||v===0)continue;const a=sheet.adjustments.find(a=>a.id===id);ensure(a,'加减分项已更改，请刷新后重新核对',409);
  ensure(typeof v==='number'&&Number.isFinite(v)&&v>=a.min&&v<=a.max&&Math.abs(v*10-Math.round(v*10))<1e-9,'“'+a.name+'”的分值须在'+a.min+'—'+a.max+'之间，最多一位小数');adjustments[id]=v;
 }
 ensure(b.comment==null||(typeof b.comment==='string'&&b.comment.length<=3000),'评语最多3000字');
 ensure(b.redline!==true||sheet.redline,'这份表没有红线项');
 return {ratings,notes,adjustments,redline:b.redline===true,comment:(b.comment||'').trim()};
}
