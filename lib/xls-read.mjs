// Minimal legacy .xls (BIFF8 in an OLE compound file) reader: first worksheet as rows of strings.
// Same output shape as readFirstSheet for .xlsx. Runs in the browser and in Node, without a library.
import {readFirstSheet} from './xlsx-read.mjs';
const bad=()=>Error('这个 .xls 文件无法读取，请在 Excel 中另存为 .xlsx 后重新上传');
const END=0xfffffffa;
function workbookStream(b,v){
 const size=1<<v.getUint16(30,true),mini=1<<v.getUint16(32,true),cutoff=v.getUint32(56,true);
 if(![512,4096].includes(size)||mini!==64)throw bad();
 const at=s=>(s+1)*size,limit=Math.ceil(b.length/size)+1,fat=[];
 const addFat=s=>{for(let i=0;i<size/4;i++)fat.push(v.getUint32(at(s)+i*4,true));};
 for(let i=0;i<109;i++){const s=v.getUint32(76+i*4,true);if(s<END)addFat(s);}
 for(let s=v.getUint32(68,true),n=0;s<END;n++){if(n>limit)throw bad();for(let i=0;i<size/4-1;i++){const f=v.getUint32(at(s)+i*4,true);if(f<END)addFat(f);}s=v.getUint32(at(s)+size-4,true);}
 const chain=(start,table)=>{const out=[];for(let s=start;s<END;s=table[s]){if(s===undefined||out.length>table.length)throw bad();out.push(s);}return out;};
 const join=(parts,length)=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let o=0;for(const p of parts){out.set(p,o);o+=p.length;}return length===undefined?out:out.subarray(0,length);};
 const read=(start,length)=>join(chain(start,fat).map(s=>b.subarray(at(s),at(s)+size)),length);
 const dir=read(v.getUint32(48,true)),dv=new DataView(dir.buffer),entries=[];
 for(let o=0;o+128<=dir.length;o+=128){const n=dv.getUint16(o+64,true);let name='';for(let i=0;i<n/2-1&&i<32;i++)name+=String.fromCharCode(dv.getUint16(o+i*2,true));
  entries.push({name,type:dir[o+66],start:dv.getUint32(o+116,true),size:dv.getUint32(o+120,true)});}
 const book=entries.find(e=>e.type===2&&e.name==='Workbook'),root=entries.find(e=>e.type===5);
 if(!book||!root)throw bad();
 if(book.size>=cutoff)return read(book.start,book.size);
 const store=read(root.start),mf=read(v.getUint32(60,true)),mv=new DataView(mf.buffer),miniFat=[];
 for(let i=0;i+4<=mf.length;i+=4)miniFat.push(mv.getUint32(i,true));
 return join(chain(book.start,miniFat).map(s=>store.subarray(s*64,s*64+64)),book.size);
}
// Shared strings may continue in the next record at any character; each continued piece restates its character width.
function sharedStrings(parts){
 let p=0,o=0;const strings=[];
 const next=()=>{p++;o=0;if(p>=parts.length)throw bad();};
 const byte=()=>{while(o>=parts[p].length)next();return parts[p][o++];};
 const u16=()=>byte()|byte()<<8,u32=()=>(u16()|u16()<<16)>>>0;
 const skip=n=>{while(n>0){while(o>=parts[p].length)next();const k=Math.min(n,parts[p].length-o);o+=k;n-=k;}};
 u32();const count=u32();
 for(let i=0;i<count;i++){
  const length=u16();let flags=byte();const runs=flags&8?u16():0,ext=flags&4?u32():0;let out='';
  for(let k=0;k<length;k++){
   if(o>=parts[p].length){next();flags=byte();}
   out+=String.fromCharCode(flags&1?byte()|byte()<<8:byte());
  }
  skip(runs*4+ext);strings.push(out);
 }
 return strings;
}
const rk=n=>{let value;if(n&2)value=n>>2;else{const d=new DataView(new ArrayBuffer(8));d.setUint32(4,(n&0xfffffffc)>>>0,true);value=d.getFloat64(0,true);}return n&1?value/100:value;};
const text=(d,v,o)=>{const n=v.getUint16(o,true),wide=d[o+2]&1;let s='';for(let i=0;i<n;i++)s+=String.fromCharCode(wide?v.getUint16(o+3+i*2,true):d[o+3+i]);return s;};
export function readXlsRows(buf){
 const b=new Uint8Array(buf);
 try{
  const book=workbookStream(b,new DataView(b.buffer,b.byteOffset,b.byteLength)),v=new DataView(book.buffer,book.byteOffset,book.byteLength);
  const records=start=>{const out=[];for(let o=start;o+4<=book.length;){const type=v.getUint16(o,true),n=v.getUint16(o+2,true);out.push({type,o:o+4,n,data:book.subarray(o+4,o+4+n)});o+=4+n;if(type===10)break;}return out;};
  const globals=records(0);
  if(globals[0]?.type!==0x809||v.getUint16(globals[0].o,true)!==0x600||globals.some(r=>r.type===0x2f))throw bad();
  const sheet=globals.find(r=>r.type===0x85&&r.data[5]===0&&(r.data[4]&3)===0);if(!sheet)throw bad();
  const at=globals.findIndex(r=>r.type===0xfc),parts=[];
  if(at>=0){parts.push(globals[at].data);for(let i=at+1;globals[i]?.type===0x3c;i++)parts.push(globals[i].data);}
  const strings=at>=0?sharedStrings(parts):[],rows=[];let pending=null;
  const put=(r,c,value)=>{(rows[r]||=[])[c]=typeof value==='number'?String(Number(value.toPrecision(15))):value;};
  for(const {type,o,n,data} of records(v.getUint32(sheet.o,true))){
   if(n<4)continue;
   const r=v.getUint16(o,true),c=v.getUint16(o+2,true);
   if(type===0xfd)put(r,c,strings[v.getUint32(o+6,true)]??'');
   else if(type===0x203)put(r,c,v.getFloat64(o+6,true));
   else if(type===0x27e)put(r,c,rk(v.getInt32(o+6,true)));
   else if(type===0xbd){for(let i=0;i<(n-6)/6;i++)put(r,c+i,rk(v.getInt32(o+6+i*6,true)));}
   else if(type===0x204)put(r,c,text(data,new DataView(data.buffer,data.byteOffset,n),6));
   else if(type===6){if(v.getUint16(o+12,true)!==0xffff)put(r,c,v.getFloat64(o+6,true));else if(data[6]===0)pending=[r,c];}
   else if(type===0x207&&pending){put(...pending,text(data,new DataView(data.buffer,data.byteOffset,n),0));pending=null;}
  }
  return Array.from(rows,row=>Array.from(row||[],c=>String(c??'').trim())).filter(row=>row.some(Boolean));
 }catch(e){throw e instanceof RangeError||e instanceof TypeError?bad():e;}
}
export async function readSheetRows(buf){
 const b=new Uint8Array(buf);
 if(b[0]===0xd0&&b[1]===0xcf&&b[2]===0x11&&b[3]===0xe0)return readXlsRows(buf);
 return readFirstSheet(buf);
}
