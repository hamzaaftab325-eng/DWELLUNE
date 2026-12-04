export const inventoryCsvHeader = ["sku","expected_available","delta","kind","reference"] as const;
export type StockRow = {sku:string;expected:number;delta:number;kind:string;reference:string};
const kinds=new Set(["receipt","count_correction","damage","other"]);
export function parseStockRow(sku:string,expected:string,delta:string,kind:string,reference:string):StockRow{
 const ref=reference.trim(),count=Number(expected),change=Number(delta);
 if(!/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(sku)||!/^\d{1,10}$/.test(expected)||!Number.isSafeInteger(count)||count>2147483647||! /^-?\d{1,7}$/.test(delta)||!Number.isInteger(change)||change===0||Math.abs(change)>1000000||!kinds.has(kind)||!ref||ref.length>240||Array.from(ref).some(ch=>ch.charCodeAt(0)<32||ch.charCodeAt(0)===127))throw Error("Invalid SKU, quantity, operation or reference.");
 if((kind==="receipt"&&change<1)||(kind==="damage"&&change> -1)||count+change<0||count+change>2147483647)throw Error("The stock change is inconsistent with its operation or would create an invalid balance.");
 return {sku,expected:count,delta:change,kind,reference:ref};
}
export function parseInventoryCsv(input:string):StockRow[]{
 if(input.length>20000)throw Error("CSV exceeds 20,000 characters.");
 const source=input.replace(/^\uFEFF/,""), lines:string[][]=[];let line:string[]=[],field="",quoted=false,closed=false;
 const pushField=()=>{line.push(field);field="";closed=false;};
 const pushLine=()=>{pushField();if(line.some(v=>v!==""))lines.push(line);line=[];};
 for(let i=0;i<source.length;i++){
  const ch=source[i];
  if(quoted){if(ch==='"'){if(source[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=ch;continue;}
  if(ch===","){pushField();continue;}
  if(ch==="\r"||ch==="\n"){if(ch==="\r"&&source[i+1]==="\n")i++;pushLine();continue;}
  if(closed)throw Error("Unexpected text after a quoted field.");
  if(ch==='"'){if(field)throw Error("Unexpected quote in CSV.");quoted=true;continue;}
  field+=ch;
 }
 if(quoted)throw Error("Unclosed quoted field.");if(field||line.length||closed)pushLine();
 const header=lines.shift();if(!header||header.length!==5||header.some((v,i)=>v!==inventoryCsvHeader[i]))throw Error("Use the exact CSV template header.");
 if(lines.length<1||lines.length>50)throw Error("Include 1–50 stock adjustment rows.");
 const seen=new Set<string>();
 return lines.map((row,i)=>{if(row.length!==5)throw Error("Row "+(i+2)+": expected five columns.");try{const item=parseStockRow(row[0],row[1],row[2],row[3],row[4]);if(seen.has(item.sku))throw Error("Duplicate SKU.");seen.add(item.sku);return item;}catch(e){throw Error("Row "+(i+2)+": "+(e instanceof Error?e.message:"Invalid fields."),{cause:e});}});
}
export function inventoryCsvCell(value:string|number){const s=String(value);return '"'+(/^[\s]*[=+@-]|^[\t\r\n]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';}
