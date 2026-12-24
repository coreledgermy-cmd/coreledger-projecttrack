/* CORELEDGER ProjectTrack — lightweight XLSX/CSV reader (no server upload) */
(function () {
  const decoder = new TextDecoder('utf-8');
  const encoder = new TextEncoder();
  const normalizePath = (base, target) => {
    if (target.startsWith('/')) return target.replace(/^\//, '');
    const parts = base.split('/'); parts.pop();
    for (const part of target.split('/')) { if (!part || part === '.') continue; if (part === '..') parts.pop(); else parts.push(part); }
    return parts.join('/');
  };
  function parseCsv(text) {
    const rows=[]; let row=[], field='', quoted=false;
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(quoted){ if(ch==='"'&&text[i+1]==='"'){field+='"';i++;} else if(ch==='"') quoted=false; else field+=ch; }
      else if(ch==='"'&&field==='') quoted=true;
      else if(ch===','){row.push(field);field='';}
      else if(ch==='\n'){row.push(field.replace(/\r$/,''));rows.push(row);row=[];field='';}
      else field+=ch;
    }
    if(field.length||row.length){row.push(field.replace(/\r$/,''));rows.push(row);}
    return rows;
  }
  function columnIndex(ref){let n=0;for(const c of ref.replace(/[0-9]/g,'')){n=n*26+c.toUpperCase().charCodeAt(0)-64;}return Math.max(0,n-1);}
  async function unzipEntries(buffer){
    const view=new DataView(buffer); let eocd=-1;
    for(let i=buffer.byteLength-22;i>=Math.max(0,buffer.byteLength-65558);i--){if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}}
    if(eocd<0) throw new Error('This file is not a valid .xlsx workbook.');
    const count=view.getUint16(eocd+10,true), cdOffset=view.getUint32(eocd+16,true), entries=new Map(); let p=cdOffset;
    for(let i=0;i<count;i++){
      if(view.getUint32(p,true)!==0x02014b50) throw new Error('Invalid Excel ZIP directory.');
      const method=view.getUint16(p+10,true), compressedSize=view.getUint32(p+20,true), nameLen=view.getUint16(p+28,true), extraLen=view.getUint16(p+30,true), commentLen=view.getUint16(p+32,true), localOffset=view.getUint32(p+42,true);
      const name=decoder.decode(new Uint8Array(buffer,p+46,nameLen)); entries.set(name,{method,compressedSize,localOffset}); p+=46+nameLen+extraLen+commentLen;
    }
    return async name=>{
      const entry=entries.get(name); if(!entry) return null;
      const lp=entry.localOffset; const nameLen=view.getUint16(lp+26,true), extraLen=view.getUint16(lp+28,true), start=lp+30+nameLen+extraLen;
      const compressed=new Uint8Array(buffer,start,entry.compressedSize);
      if(entry.method===0) return decoder.decode(compressed);
      if(entry.method!==8) throw new Error(`Unsupported Excel compression method (${entry.method}).`);
      if(typeof DecompressionStream==='undefined') throw new Error('This browser cannot read compressed Excel files. Please use the latest Chrome or Edge.');
      const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return decoder.decode(await new Response(stream).arrayBuffer());
    };
  }
  function xmlDoc(text){const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.querySelector('parsererror'))throw new Error('The Excel workbook contains invalid XML.');return doc;}
  async function parseXlsx(file){
    const read=await unzipEntries(await file.arrayBuffer());
    const workbookText=await read('xl/workbook.xml'); if(!workbookText)throw new Error('Cannot find workbook information in this .xlsx file.');
    const relsText=await read('xl/_rels/workbook.xml.rels'); const wb=xmlDoc(workbookText), rels=relsText?xmlDoc(relsText):null;
    const relMap={}; if(rels) [...rels.getElementsByTagName('Relationship')].forEach(r=>relMap[r.getAttribute('Id')]=r.getAttribute('Target'));
    const sheets=[...wb.getElementsByTagName('sheet')].map(s=>({name:s.getAttribute('name'),path:normalizePath('xl/workbook.xml',relMap[s.getAttribute('r:id')]||`worksheets/${s.getAttribute('name')}.xml`)}));
    const sharedText=await read('xl/sharedStrings.xml'); const shared=sharedText?[...xmlDoc(sharedText).getElementsByTagName('si')].map(si=>[...si.getElementsByTagName('t')].map(t=>t.textContent).join('')):[];
    const parsed=[];
    for(const sheet of sheets){
      const xml=await read(sheet.path); if(!xml)continue; const doc=xmlDoc(xml), grid=[];
      for(const rowEl of [...doc.getElementsByTagName('row')]){
        const row=[];
        for(const cell of [...rowEl.getElementsByTagName('c')]){
          const idx=columnIndex(cell.getAttribute('r')||'A1'); let value=''; const type=cell.getAttribute('t');
          if(type==='inlineStr') value=[...cell.getElementsByTagName('t')].map(t=>t.textContent).join('');
          else {const v=cell.getElementsByTagName('v')[0]?.textContent??''; if(type==='s')value=shared[Number(v)]??''; else if(type==='b')value=v==='1'; else value=v;}
          row[idx]=value;
        }
        grid.push(row.map(v=>v??''));
      }
      parsed.push({name:sheet.name,rows:grid});
    }
    return parsed;
  }
  async function readFile(file){
    const name=file.name.toLowerCase();
    if(name.endsWith('.csv')) return [{name:'CSV',rows:parseCsv((await file.text()).replace(/^\uFEFF/,''))}];
    if(name.endsWith('.xlsx')) return parseXlsx(file);
    if(name.endsWith('.xls')) throw new Error('Legacy .xls files are not supported in this build. Please open the file in Excel and Save As .xlsx or .csv.');
    throw new Error('Please select an .xlsx or .csv file.');
  }
  function excelSerialToISO(value){const n=Number(value);if(!Number.isFinite(n)||n<1||n>100000)return '';const d=new Date(Date.UTC(1899,11,30)+Math.floor(n)*86400000);return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;}
  function normalizeDate(value){
    if(value===null||value===undefined||value==='')return '';
    if(typeof value==='number'||/^\d+(\.\d+)?$/.test(String(value).trim()))return excelSerialToISO(value);
    const s=String(value).trim();
    let m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); if(m)return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if(m)return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
    const d=new Date(s); return Number.isNaN(d.getTime())?'':`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  window.ExcelImportEngine={readFile,normalizeDate,excelSerialToISO};
})();
