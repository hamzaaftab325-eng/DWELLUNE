"use client";
import {useState} from "react";
import {parseInventoryCsv,type StockRow} from "@/lib/inventory-csv";
export function BulkStock({requestId,template}:{requestId:string;template:string}){
 const [csv,setCsv]=useState(""),[preview,setPreview]=useState<StockRow[]|null>(null),[error,setError]=useState(""),[verified,setVerified]=useState(false);
 const change=(value:string)=>{setCsv(value);setPreview(null);setVerified(false);setError("");};
 return <form method="post" action="/owner/inventory-action" className="ow-form inv-bulk">
  <input type="hidden" name="action" value="bulk"/><input type="hidden" name="request_id" value={requestId}/>
  <div className="ow-wide inv-toolbar"><a className="ow-secondary" href={template}>Download adjustment template</a><p className="ow-help">Maximum 50 unique SKUs per batch. Use the current available quantity from the template. Enter positive receipts, negative damage or a signed count correction.</p></div>
  <label className="ow-field ow-wide"><span>Upload CSV file</span><input type="file" accept=".csv,text/csv" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>60000){setError("Choose a smaller CSV file.");return;}try{const value=await f.text();if(value.length>20000)throw Error("CSV exceeds 20,000 characters.");change(value);}catch(e){setError(e instanceof Error?e.message:"Unable to read the file.");}}}/></label>
  <label className="ow-field ow-wide"><span>CSV contents</span><textarea name="csv" value={csv} maxLength={20000} rows={6} onChange={e=>change(e.target.value)} required spellCheck={false}/></label>
  <div className="ow-wide"><button type="button" className="ow-secondary" onClick={()=>{try{setPreview(parseInventoryCsv(csv));setVerified(false);setError("");}catch(e){setPreview(null);setVerified(false);setError(e instanceof Error?e.message:"Invalid CSV.");}}}>Preview adjustments</button></div>
  {error&&<p className="ow-wide" role="alert">{error}</p>}
  {preview&&<div className="ow-wide"><p role="status">{preview.length} adjustments validated locally. The server will recheck all balances atomically.</p><div className="ow-table" role="region" aria-label="Stock adjustment preview" tabIndex={0}><table><thead><tr><th scope="col">SKU</th><th scope="col">Expected</th><th scope="col">Change</th><th scope="col">Result</th><th scope="col">Operation</th><th scope="col">Reference</th></tr></thead><tbody>{preview.map(r=><tr key={r.sku}><th scope="row">{r.sku}</th><td>{r.expected}</td><td>{r.delta>0?"+":""}{r.delta}</td><td>{r.expected+r.delta}</td><td>{r.kind.replaceAll("_"," ")}</td><td>{r.reference}</td></tr>)}</tbody></table></div>
   <label className="inv-confirm"><input type="checkbox" name="verified" value="true" checked={verified} onChange={e=>setVerified(e.target.checked)} required/>I verified all physical quantities and references.</label></div>}
  <div className="ow-form-action"><button className="ow-primary" type="submit" disabled={!preview||!verified}>Apply verified batch</button></div>
 </form>;
}
