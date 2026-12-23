/** Local-only PDF and ZIP exports. No data is sent to an external service. */
type Table={title:string;headers:string[];widths:number[];rows:string[][]};
const ascii=new TextEncoder();
const cp1252:Record<string,number>={'€':128,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'…':133};
function pdfText(value:string){return '<'+Array.from(value).map(c=>{const n=cp1252[c]??c.charCodeAt(0);return (n>=32&&n<=255?n:63).toString(16).padStart(2,'0');}).join('')+'>';}
function lines(s:string,chars:number):string[]{
 const result:string[]=[];
 for(const line of s.split(/\r?\n/)){
   let current='';
   for(const word of line.split(/\s+/)){
     if(current&&current.length+1+word.length>chars){result.push(current);current='';}
     if(word.length>chars){if(current){result.push(current);current='';}for(let i=0;i<word.length;i+=chars)result.push(word.slice(i,i+chars));}
     else current+=(current?' ':'')+word;
   }
   if(current||!line)result.push(current);
 }
 return result.length?result:['—'];
}
export function makeTablePdf(patient:string,tables:Table[]):Blob{
 const W=595,H=842,margin=36,space=523;const pages:string[][]=[];let cmds:string[]=[],y=0;
 const txt=(x:number,yy:number,value:string,size=9,bold=false,color='0.12 0.20 0.20')=>cmds.push(`BT /${bold?'F2':'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x} ${yy} Tm ${pdfText(value)} Tj ET`);
 const box=(x:number,top:number,w:number,h:number,fill:string)=>cmds.push(`${fill} rg ${x} ${top-h} ${w} ${h} re f 0.82 0.87 0.86 RG 0.5 w ${x} ${top-h} ${w} ${h} re S`);
 function page(){
   cmds=[];pages.push(cmds);txt(margin,H-42,'MEDFAMILY | HISTORIAL CLÍNICO',16,true,'0.08 0.38 0.34');
   const patientLines=lines(patient,70).slice(0,3);patientLines.forEach((line,i)=>txt(margin,H-60-i*13,line,10,true));
   y=H-68-patientLines.length*13;txt(margin,y,'Generado: '+new Date().toLocaleString('es-EC')+' | CONFIDENCIAL',8);y-=20;
   txt(margin,23,'MedFamily · Página '+pages.length,8);
 }
 page();
 for(const t of tables){
   const widths=t.widths.map(w=>w*space/t.widths.reduce((a,b)=>a+b,0));
   function head(continuation=false){txt(margin,y,t.title+(continuation?' (continuación)':''),11,true,'0.04 0.36 0.31');y-=10;let x=margin;
     t.headers.forEach((v,i)=>{box(x,y,widths[i],24,'0.88 0.95 0.94');lines(v,Math.max(5,Math.floor((widths[i]-12)/5.6))).slice(0,2).forEach((z,j)=>txt(x+5,y-10-j*10,z,8,true));x+=widths[i];});y-=24;}
   if(y<110)page();head();
   const rs=t.rows.length?t.rows:[['Sin registros.']];
   rs.forEach((row,idx)=>{
     const wrapped=t.headers.map((_,i)=>lines(row[i]||'—',Math.max(5,Math.floor((widths[i]-12)/5.6))));
     const count=Math.max(...wrapped.map(a=>a.length));let start=0;
     while(start<count){
       if(y<75){page();head(true);}
       const take=Math.min(count-start,Math.max(1,Math.floor((y-43-14)/11)));const h=take*11+12;let x=margin;
       wrapped.forEach((v,i)=>{box(x,y,widths[i],h,idx%2?'0.97 0.98 0.98':'1 1 1');v.slice(start,start+take).forEach((z,j)=>txt(x+5,y-12-j*11,z,8));x+=widths[i];});
       y-=h;start+=take;
     }
   });y-=25;
 }
 const objs:string[]=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
 const kids:number[]=[];
 for(const p of pages){const pageId=objs.length+1, streamId=pageId+1;const content=p.join('\n')+'\n';kids.push(pageId);objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`,`<< /Length ${ascii.encode(content).length} >>\nstream\n${content}endstream`);}
 objs[1]=`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(i=>i+' 0 R').join(' ')}] >>`;
 let out='%PDF-1.4\n';const offsets=[0];
 objs.forEach((o,i)=>{offsets.push(ascii.encode(out).length);out+=`${i+1} 0 obj\n${o}\nendobj\n`;});
 const xref=ascii.encode(out).length;
 out+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n ').join('\n')}\ntrailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return new Blob([out],{type:'application/pdf'});
}
const crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(value:Uint8Array){let c=0xffffffff;for(const b of value)c=(c>>>8)^crcTable[(c^b)&255];return (c^0xffffffff)>>>0;}
export const safeName=(s:string)=>s.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/^\.+|[. ]+$/g,'').slice(0,120)||'Archivo';
/** ZIP stored, UTF-8, CRC32. No library or external uploads required. */
export async function makeZip(files:{name:string;blob:Blob}[]):Promise<Blob>{
 const max=200*1024*1024;
 if(files.length>1000||files.reduce((sum,f)=>sum+f.blob.size,0)>max)throw new Error('El expediente supera el límite de 200 MB o 1000 archivos. Usa un período menor o descarga los archivos por separado.');
 const chunks:BlobPart[]=[],central:BlobPart[]=[];let offset=0,centralLength=0;
 for(const f of files){
   const name=ascii.encode(f.name),bytes=new Uint8Array(await f.blob.arrayBuffer()),crc=crc32(bytes);
   const local=new ArrayBuffer(30),lv=new DataView(local);lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint16(12,33,true);lv.setUint32(14,crc,true);lv.setUint32(18,bytes.length,true);lv.setUint32(22,bytes.length,true);lv.setUint16(26,name.length,true);
   const c=new ArrayBuffer(46),cv=new DataView(c);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(14,33,true);cv.setUint32(16,crc,true);cv.setUint32(20,bytes.length,true);cv.setUint32(24,bytes.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
   chunks.push(local,name,f.blob);central.push(c,name);centralLength+=46+name.length;offset+=30+name.length+bytes.length;
 }
 const end=new ArrayBuffer(22),ev=new DataView(end);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,centralLength,true);ev.setUint32(16,offset,true);
 return new Blob([...chunks,...central,end],{type:'application/zip'});
}
export function saveBlob(name:string,blob:Blob){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
