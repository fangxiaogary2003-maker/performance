import {zip,xml} from './exports.mjs';
// 单页考核表：把多个部分（概览、明细表、计算依据）依次排在同一张工作表上，横向打印时宽度适配一页。
// sections: [[title, rows, note?]]，rows[0] 为表头；note 为该部分标题下的一行说明。两列且表头首格为“项目”的部分按“项目—内容”排版，短内容两组并排。
// Column count follows the widest table (at least 12), so no detail column is ever cut off.
const widthsFor=cols=>[14,...Array(cols-1).fill(12)];
const S={text:1,num:2,head:3,section:4,title:5,note:6,label:7,value:8};
const letter=c=>String.fromCharCode(65+c);
const dispLen=v=>Array.from(String(v??'')).reduce((n,ch)=>n+(ch.codePointAt(0)>255?2:1),0);
const lines=(v,width)=>String(v??'').split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(dispLen(line)/Math.max(4,width-2))),0);
const isKv=rows=>rows[0]?.length===2&&rows[0][0]==='项目';
const blank=v=>v===null||v===undefined||v==='';
const STYLES=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5"><font><sz val="10"/><name val="Microsoft YaHei"/></font><font><b/><sz val="10"/><name val="Microsoft YaHei"/></font><font><b/><sz val="11"/><color rgb="FF173D2D"/><name val="Microsoft YaHei"/></font><font><b/><sz val="15"/><color rgb="FF173D2D"/><name val="Microsoft YaHei"/></font><font><sz val="9"/><color rgb="FF6B7F72"/><name val="Microsoft YaHei"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6F3EB"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3F6F4"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFC9D6CE"/></left><right style="thin"><color rgb="FFC9D6CE"/></right><top style="thin"><color rgb="FFC9D6CE"/></top><bottom style="thin"><color rgb="FFC9D6CE"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

// Lay out one row from [value, span, style] cells; returns the row and records merges.
function layout({title,note,sections}){
 const COLS=Math.max(12,...sections.map(([,rows])=>Math.max(0,...rows.map(r=>r.length)))),WIDTH=widthsFor(COLS),out=[],merges=[];
 const push=(cells,kind='')=>{const r=out.length+1;let c=0,xmlCells='',height=20;
  for(const [v,span,style] of cells){const width=WIDTH.slice(c,c+span).reduce((a,b)=>a+b,0);height=Math.max(height,lines(v,width)*15+7);
   const ref=letter(c)+r,num=typeof v==='number'&&Number.isFinite(v);xmlCells+=num?`<c r="${ref}" s="${style}"><v>${v}</v></c>`:`<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
   for(let k=1;k<span;k++)xmlCells+=`<c r="${letter(c+k)}${r}" s="${style}"/>`;
   if(span>1)merges.push(`${ref}:${letter(c+span-1)}${r}`);c+=span;}
  if(kind==='title')height=32;if(kind==='gap')height=8;
  out.push(`<row r="${r}" ht="${Math.min(409,height)}" customHeight="1">${xmlCells}</row>`);};
 push([[title,COLS,S.title]],'title');if(note)push([[note,COLS,S.note]]);
 for(const [name,rows,sectionNote] of sections){
  push([['',COLS,0]],'gap');push([[name,COLS,S.section]]);if(sectionNote)push([[sectionNote,COLS,S.value]]);
  if(isKv(rows)){
   const items=rows.slice(1).filter(r=>!blank(r[0])),short=v=>dispLen(v)<=26&&!String(v??'').includes('\n');
   for(let i=0;i<items.length;i++){const [k,v]=items[i],next=items[i+1];
    if(short(v)&&next&&short(next[1])){const half=Math.floor(COLS/2);push([[k,2,S.label],[blank(v)?'—':v,half-2,S.value],[next[0],2,S.label],[blank(next[1])?'—':next[1],COLS-half-2,S.value]]);i++;}
    else push([[k,2,S.label],[blank(v)?'—':v,COLS-2,S.value]]);}
   continue;
  }
  // Table: give spare columns to the column holding the longest text so every table fills the page width.
  const n=Math.min(COLS,Math.max(...rows.map(r=>r.length))),spans=Array(n).fill(1),weight=Array(n).fill(0);
  for(const r of rows.slice(1))r.slice(0,n).forEach((v,i)=>{weight[i]+=dispLen(v);});
  let extra=COLS-n;while(extra>0){const i=weight.indexOf(Math.max(...weight));spans[i]++;weight[i]/=2;extra--;}
  push(rows[0].slice(0,n).map((v,i)=>[v,spans[i],S.head]));
  if(rows.length<2)push([['无记录',COLS,S.text]]);
  // A trailing note row (e.g. 上级评分依据) stretches its last filled cell to the row end instead of sitting in one narrow column.
  for(const r of rows.slice(1)){const cells=Array.from({length:n},(_,i)=>[blank(r[i])?'':r[i],spans[i],typeof r[i]==='number'?S.num:S.text]),last=cells.map(c=>c[0]!=='').lastIndexOf(true),filled=cells.filter(c=>c[0]!=='').length;
   if(last>0&&last<n-1&&filled<=2){const span=cells.slice(last).reduce((a,c)=>a+c[1],0);push([...cells.slice(0,last),[cells[last][0],span,S.text]]);}else push(cells);}
 }
 return {rows:out,merges,cols:COLS};
}
export function singleSheetWorkbookBytes({sheetName='绩效考核表',title,note,sections}){
 const {rows,merges,cols}=layout({title,note,sections}),WIDTH=widthsFor(cols);
 const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><cols>${WIDTH.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData>${merges.length?`<mergeCells count="${merges.length}">${merges.map(m=>`<mergeCell ref="${m}"/>`).join('')}</mergeCells>`:''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
 return zip({
  '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
  '_rels/.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(sheetName.slice(0,31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml':sheet,'xl/styles.xml':STYLES});
}
export const singleSheetLayout=layout;
