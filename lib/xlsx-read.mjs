// Minimal .xlsx reader for imports: first worksheet as rows of strings. Uses the platform's DecompressionStream (browser and Node 18+).
const td=new TextDecoder();
async function inflate(bytes){const ds=new DecompressionStream('deflate-raw');const out=new Response(new Blob([bytes]).stream().pipeThrough(ds));return new Uint8Array(await out.arrayBuffer());}
async function unzip(buf){
 const b=new Uint8Array(buf),v=new DataView(b.buffer,b.byteOffset,b.byteLength);let eocd=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(v.getUint32(i,true)===0x06054b50){eocd=i;break;}
 if(eocd<0)throw Error('不是有效的 Excel（.xlsx）文件');
 const n=v.getUint16(eocd+10,true);let p=v.getUint32(eocd+16,true);const files={};
 for(let k=0;k<n;k++){if(v.getUint32(p,true)!==0x02014b50)break;const method=v.getUint16(p+10,true),size=v.getUint32(p+20,true),nl=v.getUint16(p+28,true),el=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),off=v.getUint32(p+42,true),name=td.decode(b.subarray(p+46,p+46+nl));
  files[name]={method,size,off};p+=46+nl+el+cl;}
 return async name=>{const f=files[name];if(!f)return null;const ln=v.getUint16(f.off+26,true),le=v.getUint16(f.off+28,true),start=f.off+30+ln+le,data=b.subarray(start,start+f.size);return td.decode(f.method===0?data:await inflate(data));};
}
const unxml=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&amp;/g,'&');
// 拼音标注（rPh）不是单元格内容。
const texts=x=>[...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g,'').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>unxml(m[1])).join('');
const colIndex=ref=>{let n=0;for(const ch of ref.replace(/\d+/g,''))n=n*26+ch.charCodeAt(0)-64;return n-1;};
// CSV 文本：Excel 另存的中文 CSV 多为 GBK 编码，按 UTF-8 读不通时改用 GBK。
export function decodeText(buf){try{return new TextDecoder('utf-8',{fatal:true}).decode(buf);}catch{return new TextDecoder('gb18030').decode(buf);}}
export async function readFirstSheet(buf){
 const get=await unzip(buf);
 const wb=await get('xl/workbook.xml'),rels=await get('xl/_rels/workbook.xml.rels');
 let path='xl/worksheets/sheet1.xml';
 const rid=wb&&(wb.match(/<sheet\b[^>]*r:id="([^"]+)"/)||[])[1];
 if(rid&&rels){const t=(rels.match(new RegExp('<Relationship\\b[^>]*Id="'+rid+'"[^>]*Target="([^"]+)"'))||rels.match(new RegExp('<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="'+rid+'"'))||[])[1];if(t)path=t.startsWith('/')?t.slice(1):'xl/'+t.replace(/^\.\//,'');}
 const sheet=await get(path);if(!sheet)throw Error('Excel 中没有找到工作表');
 const ss=await get('xl/sharedStrings.xml'),shared=ss?[...ss.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(m=>texts(m[1]||'')):[];
 const rows=[];
 for(const rm of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){const row=[];
  for(const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){const attrs=cm[1],body=cm[2]||'',ref=(attrs.match(/\br="([A-Z]+\d+)"/)||[])[1],t=(attrs.match(/\bt="([^"]+)"/)||[])[1],val=(body.match(/<v>([\s\S]*?)<\/v>/)||[])[1];
   let out='';if(t==='s')out=shared[+val]??'';else if(t==='inlineStr')out=texts(body);else if(val!=null)out=unxml(val);
   row[ref?colIndex(ref):row.length]=out;}
  rows.push(Array.from(row,c=>String(c??'').trim()));}
 return rows.filter(r=>r.some(Boolean));
}
