"use client";
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {formatPkr} from "@/lib/price";
import {asText as str,asNumber as num,rows,type Workspace,type WorkspaceQuery,type Row} from "@/app/owner/workspace-contract";
import {DashboardIcon} from "./icon";
import {Status} from "./primitives";

const catalogUrl="/owner?section=products";
const editorUrl=(id:string)=>catalogUrl+"&product="+encodeURIComponent(id);
type Reply={message:string;id?:string;issues?:string[]};
type Notice={message:string;error?:boolean;issues?:string[]};
const slugify=(name:string)=>name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,100).replace(/-$/,"");
const currency=(value:unknown)=>typeof value==="number"?formatPkr(value):"Not set";
const pkrInput=(value:unknown)=>typeof value==="number"?(value/100).toFixed(2):"";
async function mutate(action:string,data:object):Promise<Reply>{
 const r=await fetch("/owner/product-studio",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,data})});
 const reply=await r.json().catch(()=>({message:"The request could not be completed. Sign in again or retry."})) as Reply;
 if(!r.ok)throw reply;
 return reply;
}
function failure(error:unknown):Notice{
 if(error&&typeof error==="object"&&"message" in error)return {message:String(error.message),error:true,issues:"issues" in error&&Array.isArray(error.issues)?error.issues.map(String):undefined};
 return {message:"The operation could not be confirmed. Refresh before retrying.",error:true};
}
function NoticeBar({notice}:{notice:Notice|null}){
 return notice?<div className="ps-notice" data-error={Boolean(notice.error)} role={notice.error?"alert":"status"}><DashboardIcon name={notice.error?"alert":"check"}/><div><strong>{notice.message}</strong>{notice.issues?.length?<ul>{notice.issues.map(issue=><li key={issue}>{issue}</li>)}</ul>:null}</div></div>:null;
}
function Card({title,description,children,className="",id}:{title:string;description?:string;children?:ReactNode;className?:string;id?:string}){
 return <section id={id} className={"ow-panel ps-card "+className}><header className="ps-card-heading"><h2>{title}</h2>{description&&<p>{description}</p>}</header>{children}</section>;
}
function Thumb({media,large=false}:{media?:Row;large?:boolean}){
 const [failed,setFailed]=useState(false);
 const path=str(media?.path);
 // The owner media route serves validated, bounded image bytes; Next Image adds inline styles.
 // eslint-disable-next-line @next/next/no-img-element
 return path&&!failed?<img className={large?"ps-image ps-image-large":"ps-image"} src={"/owner/media/"+path} alt={str(media?.alt_text)} width={large?400:64} height={large?400:64} loading="lazy" decoding="async" onError={()=>setFailed(true)}/>:<div className={large?"ps-image ps-image-large ps-placeholder":"ps-image ps-placeholder"} role="img" aria-label={failed?"Image unavailable":"No image"}><DashboardIcon name="products"/>{large&&<small>{failed?"Image unavailable":"No image"}</small>}</div>;
}
function listHref(params:WorkspaceQuery,filter=params.filter,offset=0){
 const q=new URLSearchParams({section:"products"});
 if(filter!=="all")q.set("filter",filter);
 if(params.query)q.set("q",params.query);
 if(params.sort!=="default")q.set("sort",params.sort);
 if(offset)q.set("offset",String(offset));
 return "/owner?"+q;
}
function ProductList({data,params}:{data:Workspace;params:WorkspaceQuery}){
 const router=useRouter(),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice|null>(null);
 const products=data.rows??[],visible=products.map(p=>str(p.id));
 const checked=visible.length>0&&visible.every(id=>selected.includes(id));
 const selection=selected.filter(id=>visible.includes(id));
 const bulk=async()=>{
  if(!selection.length||!window.confirm("Archive the selected products? They will no longer appear in the storefront."))return;
  setBusy(true);setNotice(null);
  try{await mutate("bulk_archive",{ids:selection});setSelected([]);setNotice({message:"Selected products archived."});router.refresh();}catch(e){setNotice(failure(e));}finally{setBusy(false);}
 };
 return <>
  <header className="ow-heading ps-heading"><div><p className="ow-eyebrow">Commerce / Catalog</p><h1>Products</h1><p>Manage your catalog, pricing and publication.</p></div><Link className="ow-primary ps-action" href={editorUrl("new")}>+ Add product</Link></header>
  <div className="ps-summary">{[["All products","all"],["Published","published"],["Drafts","draft"],["Archived","archived"]].map(([label,status])=><Link key={status} href={listHref(params,status)} className="ow-panel ps-stat" aria-current={params.filter===status?"page":undefined}><span>{label}</span><strong>{num(data.counts?.[status])}</strong></Link>)}</div>
  <NoticeBar notice={notice}/>
  <section className="ow-panel ps-list">
   <div className="ps-list-head"><h2>Product catalog</h2><span>{data.total??0} matching products</span></div>
   <nav className="ps-tabs" aria-label="Product status">{[["All","all"],["Published","published"],["Draft","draft"],["Archived","archived"]].map(([label,status])=><Link href={listHref(params,status)} key={status} aria-current={params.filter===status?"page":undefined}>{label}</Link>)}</nav>
   <form className="ps-filter" action="/owner" method="get"><input type="hidden" name="section" value="products"/><input type="hidden" name="filter" value={params.filter}/><label className="ow-field"><span>Search products</span><input type="search" name="q" defaultValue={params.query} maxLength={100} placeholder="Name, handle or category"/></label><label className="ow-field"><span>Sort by</span><select name="sort" defaultValue={params.sort}><option value="default">Name A–Z</option><option value="asc">Name ascending</option><option value="desc">Name descending</option></select></label><button className="ow-secondary" type="submit">Apply</button><Link className="ps-text-link" href={catalogUrl}>Reset</Link></form>
   {selection.length>0&&<div className="ps-selection"><strong>{selection.length} selected</strong><button type="button" className="ow-secondary" disabled={busy} onClick={bulk}>Archive selected</button><button type="button" className="ps-text-button" onClick={()=>setSelected([])}>Clear selection</button></div>}
   <div className="ow-table ps-table" role="region" aria-label="Product catalog table" tabIndex={0}><table><thead><tr><th scope="col"><input type="checkbox" aria-label="Select all visible products" checked={checked} onChange={e=>setSelected(e.target.checked?visible:[])}/></th><th scope="col">Product</th><th scope="col">Status</th><th scope="col">Price</th><th scope="col">Stock</th><th scope="col">Category</th><th scope="col">Action</th></tr></thead><tbody>{products.map(product=>{const id=str(product.id),price=num(product.price_minor),max=num(product.max_price_minor);return <tr key={id}><td><input type="checkbox" aria-label={"Select "+str(product.name)} checked={selected.includes(id)} onChange={e=>setSelected(list=>e.target.checked?[...list,id]:list.filter(v=>v!==id))}/></td><td><Link className="ps-product-link" href={editorUrl(id)}><Thumb key={str(product.thumbnail&&typeof product.thumbnail==="object"?(product.thumbnail as Row).path:"")} media={product.thumbnail as Row|undefined}/><span><strong>{str(product.name)}</strong><small>{str(product.slug)}</small></span></Link></td><td><Status value={str(product.status)}/></td><td>{price&&max!==price?currency(price)+" – "+currency(max):currency(product.price_minor)}</td><td>{num(product.variant_count)&&num(product.configured_variant_count)===num(product.variant_count)?num(product.stock)+" units":"Not configured"}</td><td>{str(product.category_name)}</td><td><Link className="ps-text-link" href={editorUrl(id)}>Edit <DashboardIcon name="arrow"/></Link></td></tr>;})}</tbody></table></div>
   {!products.length&&<div className="ps-empty"><DashboardIcon name="products"/><h3>No matching products</h3><p>Create a draft or change your filters.</p><Link className="ow-secondary ps-action" href={editorUrl("new")}>Add product</Link></div>}
   <footer className="ps-list-footer"><span>{data.total?params.offset+1:0}–{Math.min(params.offset+50,data.total??0)} of {data.total??0}</span><div>{params.offset>0&&<Link className="ow-secondary ps-action" href={listHref(params,params.filter,Math.max(0,params.offset-50))}>Previous</Link>}{params.offset+50<(data.total??0)&&<Link className="ow-secondary ps-action" href={listHref(params,params.filter,params.offset+50)}>Next</Link>}</div></footer>
  </section>
  <Card title="Catalog organization" description="Category creation and editing remain part of the catalog workflow."><CategoryManager categories={data.categories??[]}/></Card>
 </>;
}
function CategoryManager({categories}:{categories:Row[]}){
 return <details className="ps-details"><summary>Manage categories</summary><form method="post" action="/owner/action" className="ow-form"><input type="hidden" name="action" value="category_create"/><input type="hidden" name="section" value="products"/><label className="ow-field"><span>Category name</span><input name="name" required maxLength={200}/></label><label className="ow-field"><span>URL handle</span><input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100}/></label><button className="ow-primary" type="submit">Create category</button></form>{categories.map(c=><details className="ow-record" key={str(c.id)}><summary>{str(c.name)}<Status value={c.is_active?"active":"inactive"}/></summary><form method="post" action="/owner/action" className="ow-form"><input type="hidden" name="action" value="category_edit"/><input type="hidden" name="section" value="products"/><input type="hidden" name="id" value={str(c.id)}/><label className="ow-field"><span>Category name</span><input name="name" required defaultValue={str(c.name)}/></label><label className="ow-field"><span>Availability</span><select name="is_active" defaultValue={String(c.is_active===true)}><option value="true">Active</option><option value="false">Inactive</option></select></label><button className="ow-secondary" type="submit">Save category</button></form></details>)}</details>;
}
type Spec={label:string;value:string};
type Draft={name:string;slug:string;category_id:string;description:string;seo_title:string;seo_description:string;specs:Spec[]};
function draftFrom(p:Row):Draft{
 const specs=p.specifications&&typeof p.specifications==="object"&&!Array.isArray(p.specifications)?Object.entries(p.specifications).filter(([,v])=>typeof v==="string").map(([label,value])=>({label,value:String(value)})):[];
 return {name:str(p.name),slug:str(p.slug),category_id:str(p.category_id),description:str(p.description),seo_title:str(p.seo_title),seo_description:str(p.seo_description),specs};
}
function textField(label:string,name:string,value:string,onChange:(value:string)=>void,limit:number,required=false){
 return <label className="ow-field"><span>{label}</span><input name={name} value={value} onChange={e=>onChange(e.target.value)} maxLength={limit} required={required}/></label>;
}
function Description({value,onChange,disabled}:{value:string;onChange:(v:string)=>void;disabled:boolean}){
 const area=useRef<HTMLTextAreaElement>(null);
 function insert(prefix:string){
  const node=area.current;if(!node)return;
  const start=node.selectionStart,end=node.selectionEnd;
  const next=value.slice(0,start)+prefix+value.slice(start,end)+value.slice(end);
  if(next.length>5000)return;
  onChange(next);requestAnimationFrame(()=>{node.focus();node.setSelectionRange(start+prefix.length,end+prefix.length);});
 }
 return <div className="ps-description"><label htmlFor="product-description">Description</label><div className="ps-format-tools" aria-label="Description structure"><button type="button" disabled={disabled} onClick={()=>insert("\n\n")}>Paragraph</button><button type="button" disabled={disabled} onClick={()=>insert("\n• ")}>Bullet</button></div><textarea id="product-description" ref={area} name="description" value={value} disabled={disabled} onChange={e=>onChange(e.target.value)} maxLength={5000} rows={7} placeholder="Describe the real product, its materials and intended use."/><small>Plain-text paragraphs and bullets. {value.length}/5000</small></div>;
}
function AIAssist({draft,onApply,disabled}:{draft:Draft;onApply:(d:Draft)=>void;disabled:boolean}){
 const [manifest,setManifest]=useState(""),[message,setMessage]=useState("");
 const prompt="Prepare a DWELLUNE product draft from verified product facts only. Do not invent dimensions, materials, price, stock or supplier claims. Return JSON only with name, slug, description, seo_title, seo_description, specifications (string values). Current title: "+draft.name;
 function apply(){
  try{
   const obj=JSON.parse(manifest) as Record<string,unknown>;
   if(!obj||typeof obj!=="object"||Array.isArray(obj)||Object.keys(obj).some(k=>!["name","slug","description","seo_title","seo_description","specifications"].includes(k)))throw Error();
   const keys=["name","slug","description","seo_title","seo_description"] as const;
   const limits={name:200,slug:100,description:5000,seo_title:120,seo_description:320};
   const next={...draft};
   for(const k of keys){if(obj[k]!==undefined){if(typeof obj[k]!=="string"||String(obj[k]).length>limits[k])throw Error();next[k]=String(obj[k]);}}
   if(!next.name.trim()||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(next.slug))throw Error();
   if(obj.specifications!==undefined){if(!obj.specifications||typeof obj.specifications!=="object"||Array.isArray(obj.specifications)||Object.entries(obj.specifications).length>40||Object.entries(obj.specifications).some(([k,v])=>!k.trim()||k.length>100||typeof v!=="string"||!v.trim()||v.length>500))throw Error();next.specs=Object.entries(obj.specifications).map(([label,value])=>({label,value:String(value)}));}
   onApply(next);setMessage("Draft imported into the editor. Review every fact, then save.");
  }catch{setMessage("Invalid draft. Use only the supported JSON fields and a valid title and handle.");}
 }
 return <details className="ps-details"><summary>AI-assisted draft import</summary><p>Use your connected AI assistant to generate content and images from verified source facts. This editor imports the resulting draft for review; it does not call a paid AI API.</p><label className="ow-field"><span>Assistant prompt</span><textarea value={prompt} readOnly rows={3}/></label><button type="button" className="ow-secondary" onClick={async()=>{try{await navigator.clipboard.writeText(prompt);setMessage("Prompt copied.");}catch{setMessage("Select and copy the prompt above.");}}}>Copy prompt</button><label className="ow-field"><span>AI draft JSON</span><textarea value={manifest} disabled={disabled} onChange={e=>setManifest(e.target.value)} rows={5} maxLength={12000} placeholder='{"name":"…","slug":"…","description":"…","seo_title":"…","seo_description":"…","specifications":{}}'/></label><button type="button" className="ow-secondary" onClick={apply} disabled={disabled||!manifest.trim()}>Import into editor</button>{message&&<p role="status">{message}</p>}</details>;
}
function ProductEditor({product,categories}:{product:Row;categories:Row[]}){
 const id=str(product.id),existing=Boolean(id),status=str(product.status)||"draft",locked=status==="published";
 const router=useRouter(),[draft,setDraft]=useState(()=>draftFrom(product)),[baseline,setBaseline]=useState(()=>JSON.stringify(draftFrom(product))),[notice,setNotice]=useState<Notice|null>(null),[busy,setBusy]=useState(false),[verified,setVerified]=useState(false),[slugEdited,setSlugEdited]=useState(existing);
 const dirty=JSON.stringify(draft)!==baseline;
 const media=rows(product.media),variants=rows(product.variants);
 const active=variants.filter(v=>v.is_active===true);
 const checks=[
  ["Product information",Boolean(str(product.name).trim()&&str(product.description).trim())],
  ["Active category",product.category_active===true],
  ["Product images",media.length>0&&media.length<=100&&!media.some(m=>m.storage_exists===false)],
  ["Verified price and active variant",active.length>0],
  ["Confirmed inventory",active.length>0&&active.every(v=>v.configured===true)],
  ["SEO title and description",Boolean(str(product.seo_title).trim()&&str(product.seo_description).trim())],
 ] as const;
 useEffect(()=>{
  if(!dirty)return;
  const guard=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
  const nav=(event:MouseEvent)=>{
   const anchor=event.target instanceof Element?event.target.closest("a[href]"):null;
   if(!anchor||anchor.getAttribute("href")?.startsWith("#")||anchor.getAttribute("target")==="_blank"||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button!==0)return;
   if(!window.confirm("Discard unsaved product changes?")){event.preventDefault();event.stopPropagation();}
  };
  window.addEventListener("beforeunload",guard);document.addEventListener("click",nav,true);
  return()=>{window.removeEventListener("beforeunload",guard);document.removeEventListener("click",nav,true);};
 },[dirty]);
 const update=(key:Exclude<keyof Draft,"specs">,value:string)=>setDraft(d=>({...d,[key]:value}));
 const save=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();setBusy(true);setNotice(null);
  try{
   const specs=draft.specs.filter(v=>v.label.trim()||v.value.trim());
   if(specs.some(v=>!v.label.trim()||!v.value.trim())||new Set(specs.map(v=>v.label.trim())).size!==specs.length)throw {message:"Complete each specification and use unique labels."};
   const {specs:unused,...fields}=draft;void unused;
   const r=await mutate("save",{...fields,id:id||null,specifications:Object.fromEntries(specs.map(v=>[v.label.trim(),v.value.trim()]))});
   setBaseline(JSON.stringify(draft));setNotice({message:"Product draft saved."});
   if(!existing&&r.id)router.replace(editorUrl(r.id));else router.refresh();
  }catch(e){setNotice(failure(e));}finally{setBusy(false);}
 };
 async function action(kind:string,payload:object){
  if(dirty){setNotice({message:"Save or discard your unsaved product changes first.",error:true});return;}
  setBusy(true);setNotice(null);
  try{const result=await mutate(kind,payload);setNotice({message:kind==="status"?"Product status updated.":result.message});if(kind!=="validate")setVerified(false);if(kind==="duplicate"&&result.id)router.push(editorUrl(result.id));else if(kind!=="validate")router.refresh();}
  catch(e){setNotice(failure(e));}finally{setBusy(false);}
 }
 return <>
  <header className="ow-heading ps-heading"><div><Link className="ps-back" href={catalogUrl}>← Products</Link><p className="ow-eyebrow">Commerce / Product editor</p><h1>{existing?str(product.name):"Add product"}</h1><p>{existing?"Manage the saved product and publication requirements.":"Create a private draft before adding media and variants."}</p></div><div className="ps-header-actions"><Status value={status}/><button form="ps-product-form" className="ow-primary" type="submit" disabled={busy||locked}>{busy?"Saving…":existing?"Save changes":"Create draft"}</button></div></header>
  {locked&&<div className="ps-notice" role="status"><DashboardIcon name="alert"/><span>Published product. Unpublish before changing product facts, pricing or media.</span></div>}
  {dirty&&<div className="ps-unsaved" role="status">Unsaved changes <button className="ps-text-button" type="button" onClick={()=>setDraft(JSON.parse(baseline) as Draft)}>Discard</button></div>}
  <NoticeBar notice={notice}/>
  <nav className="ps-editor-nav ow-panel" aria-label="Product editor sections"><a href="#ps-information">Information</a><a href="#ps-specifications">Specifications</a><a href="#ps-seo">SEO</a>{existing&&<><a href="#ps-media">Media</a><a href="#ps-pricing">Pricing</a></>}</nav>
  <div className="ps-editor-grid"><div className="ps-editor-main">
  <form id="ps-product-form" onSubmit={save}><fieldset disabled={busy||locked}>
   <Card id="ps-information" title="Product information" description="Enter factual product details.">
    {textField("Product title","name",draft.name,value=>setDraft(d=>({...d,name:value,slug:slugEdited?d.slug:slugify(value)})),200,true)}
    <label className="ow-field"><span>Category</span><select name="category_id" aria-label="Category" value={draft.category_id} onChange={e=>update("category_id",e.target.value)} required><option value="">Choose category</option>{categories.map(c=><option key={str(c.id)} value={str(c.id)} disabled={c.is_active!==true}>{str(c.name)}{c.is_active===true?"":" (inactive)"}</option>)}</select></label><Description value={draft.description} onChange={v=>update("description",v)} disabled={busy||locked}/>
   </Card>
   <Card id="ps-specifications" title="Specifications" description="Add verified product attributes, such as dimensions or material.">
    {draft.specs.map((spec,i)=><div className="ps-spec-row" key={i}><label className="ow-field"><span>Attribute {i+1}</span><input value={spec.label} maxLength={100} onChange={e=>setDraft(d=>({...d,specs:d.specs.map((v,j)=>j===i?{...v,label:e.target.value}:v)}))}/></label><label className="ow-field"><span>Value {i+1}</span><input value={spec.value} maxLength={500} onChange={e=>setDraft(d=>({...d,specs:d.specs.map((v,j)=>j===i?{...v,value:e.target.value}:v)}))}/></label><button type="button" className="ow-secondary" aria-label={"Remove specification "+(i+1)} onClick={()=>setDraft(d=>({...d,specs:d.specs.filter((_,j)=>j!==i)}))}>Remove</button></div>)}
    <button className="ow-secondary" type="button" disabled={draft.specs.length>=40} onClick={()=>setDraft(d=>({...d,specs:[...d.specs,{label:"",value:""}]}))}>+ Add specification</button>
   </Card>
   <Card id="ps-seo" title="Search engine listing" description="Review the title, meta description and product URL.">
    <div className="ps-seo-preview"><small>Product search preview</small><strong>{draft.seo_title||draft.name||"Product title"}</strong><span>/products/{draft.slug||"product-handle"}</span><p>{draft.seo_description||"Add a concise product summary for search engines."}</p></div>
    {textField("SEO title","seo_title",draft.seo_title,v=>update("seo_title",v),120)}<small>{draft.seo_title.length}/120 · Aim for about 50–60 characters.</small>
    <label className="ow-field"><span>Meta description</span><textarea rows={3} maxLength={320} value={draft.seo_description} onChange={e=>update("seo_description",e.target.value)}/><small>{draft.seo_description.length}/320 · Aim for about 150–160 characters.</small></label>
    {textField("URL handle","slug",draft.slug,v=>{setSlugEdited(true);update("slug",v);},100,true)}
    <button type="button" className="ow-secondary" onClick={()=>setDraft(d=>({...d,seo_title:d.seo_title||d.name.slice(0,120),seo_description:d.seo_description||d.description.trim().replace(/\s+/g," ").slice(0,160)}))}>Prepare SEO from product text</button>
   </Card>

  </fieldset></form>
  {existing?<><MediaPanel product={product} disabled={busy||dirty||locked} refresh={()=>router.refresh()}/><VariantsPanel product={product} disabled={busy||dirty||locked} refresh={()=>router.refresh()}/></>:<Card title="Media, pricing and inventory" description="Save the first draft to unlock image uploads and variant configuration."/>}
  </div><aside className="ps-editor-aside">
   <Card title="Publication" className="ps-publication" description="Review saved data before publishing.">
    <div className="ps-readiness"><strong>{checks.filter(([,ok])=>ok).length} of {checks.length} requirements</strong><progress value={checks.filter(([,ok])=>ok).length} max={checks.length}/></div>
    <ul className="ps-checklist">{checks.map(([label,ok])=><li key={label} data-ready={ok}><DashboardIcon name={ok?"check":"alert"}/><span>{label}</span><small>{ok?"Ready":"Required"}</small></li>)}</ul>
    <p className="ps-hint">Attached images are checked for delivery at publication. Zero stock is allowed when confirmed.</p>{media.some(m=>m.storage_exists===false)&&<p className="ps-hint" role="alert">An attached image file is missing. Upload a replacement and remove the broken record.</p>}
    {existing&&<button className="ow-secondary ps-full" type="button" disabled={busy||dirty} onClick={()=>action("validate",{id})}>Check publication readiness</button>}
    {existing&&status!=="published"&&<><label className="ow-check ps-verify"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> I verified actual product facts, images, price and stock.</label><button className="ow-primary ps-full" type="button" disabled={busy||dirty||!verified||checks.some(([,ok])=>!ok)} onClick={()=>action("status",{id,status:"published",verified:true})}>Publish product</button></>}
    {existing&&status==="published"&&<><Link className="ow-secondary ps-action ps-full" href={"/products/"+str(product.slug)} target="_blank">View storefront <DashboardIcon name="external"/></Link><button className="ow-secondary ps-full" type="button" disabled={busy} onClick={()=>action("status",{id,status:"draft"})}>Unpublish to draft</button></>}
    {existing&&status==="archived"&&<button type="button" className="ow-secondary ps-full" disabled={busy||dirty} onClick={()=>action("status",{id,status:"draft"})}>Restore draft</button>}
   </Card>
   <Card title="Product preview" className="ps-preview-card"><Thumb key={str(media[0]?.path)} media={media[0]} large/><h3>{draft.name||"Untitled product"}</h3><p>{currency(product.price_minor)}</p><small>Private editor preview · not a live listing</small></Card>
   <Card title="AI assistance"><AIAssist draft={draft} onApply={d=>{setDraft(d);setSlugEdited(true);}} disabled={busy||locked}/></Card>
   {existing&&<Card title="Product actions"><button className="ow-secondary ps-full" type="button" disabled={busy||dirty} onClick={()=>action("duplicate",{id})}>Duplicate as draft</button><small>Copies product text only, not media, price or stock.</small>{status!=="archived"&&<button className="ow-danger ps-full" type="button" disabled={busy||dirty} onClick={()=>{if(window.confirm("Archive this product and remove it from the storefront?"))void action("status",{id,status:"archived"});}}>Archive product</button>}</Card>}
  </aside></div>
 </>;
}
function sendMedia(form:FormData,onProgress:(n:number)=>void):Promise<string>{
 return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open("POST","/owner/media");xhr.setRequestHeader("Accept","application/json");xhr.timeout=60000;xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.round(e.loaded/e.total*100));};xhr.onload=()=>{try{const value=JSON.parse(xhr.responseText) as {result?:string};if(value.result)resolve(value.result);else reject(Error());}catch{reject(Error());}};xhr.onerror=()=>reject(Error());xhr.ontimeout=()=>reject(Error());xhr.send(form);});
}
function MediaPanel({product,disabled,refresh}:{product:Row;disabled:boolean;refresh:()=>void}){
 const media=rows(product.media),id=str(product.id);
 const [files,setFiles]=useState<File[]>([]),[alt,setAlt]=useState(""),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[notice,setNotice]=useState<Notice|null>(null);
 const input=useRef<HTMLInputElement>(null);
 function choose(items:File[]){const valid=items.filter(f=>["image/png","image/jpeg","image/webp"].includes(f.type)&&f.size>=16&&f.size<=3500000);setFiles(valid.slice(0,Math.max(0,100-media.length)));setNotice(valid.length!==items.length?{message:"Unsupported or oversized files were excluded. Use PNG, JPEG or WebP under 3.5 MB.",error:true}:null);}
 async function upload(){
  if(!files.length||!alt.trim())return;setBusy(true);setNotice(null);setProgress(0);let completed=0;
  try{for(let i=0;i<files.length;i++){const form=new FormData();form.set("action","upload");form.set("product",id);form.set("alt",files.length===1?alt.trim():alt.trim().slice(0,232)+" — image "+(i+1));form.set("file",files[i]);const r=await sendMedia(form,n=>setProgress(Math.floor((i+n/100)/files.length*100)));if(r!=="saved")throw Error(r==="media_pending"?"Upload may be complete; check the gallery before retrying.":"Image upload failed. Check the file or connection.");completed++;}setFiles([]);setAlt("");if(input.current)input.current.value="";setNotice({message:"Images uploaded and attached."});}
  catch(e){setFiles(list=>list.slice(completed));setNotice(failure(e));}finally{setBusy(false);refresh();}
 }
 async function change(action:string,data:object){setBusy(true);setNotice(null);try{await mutate(action,data);setNotice({message:"Gallery updated."});refresh();}catch(e){setNotice(failure(e));}finally{setBusy(false);}}
 async function remove(image:Row){if(!window.confirm("Remove this image from the product and storage?"))return;setBusy(true);try{const form=new FormData();form.set("action","remove");form.set("id",str(image.id));const r=await sendMedia(form,()=>{});setNotice(r==="saved"?{message:"Image removed."}:{message:r==="media_unlinked"?"Image unlinked; storage cleanup could not be confirmed.":"Image removal rejected.",error:true});refresh();}catch(e){setNotice(failure(e));}finally{setBusy(false);}}
 function reorder(index:number,delta:number){const ids=media.map(m=>str(m.id));const next=index+delta;if(next<0||next>=ids.length)return;[ids[index],ids[next]]=[ids[next],ids[index]];void change("reorder",{product_id:id,ids});}
 return <Card id="ps-media" title="Media gallery" description="Secure owner previews · Cloudinary delivery in production. To replace a photo, upload the replacement, reorder, then remove the old image."><NoticeBar notice={notice}/>
 {media.length?<div className="ps-media-grid">{media.map((image,index)=><article className="ps-media-card" key={str(image.id)}><Thumb key={str(image.path)} media={image} large/><div className="ps-media-caption"><strong>{index===0?"Featured image":"Image "+(index+1)}</strong><small>{image.storage_exists===false?"File missing":str(image.provider)}</small></div><form onSubmit={e=>{e.preventDefault();void change("media_alt",{product_id:id,id:str(image.id),alt_text:new FormData(e.currentTarget).get("alt")});}}><label className="ow-field"><span>Alt text</span><input name="alt" defaultValue={str(image.alt_text)} required maxLength={250} disabled={disabled||busy}/></label><button className="ow-secondary" disabled={disabled||busy} type="submit">Save alt text</button></form><div className="ps-media-actions"><button type="button" className="ow-secondary" disabled={disabled||busy||index===0} aria-label={"Move image "+(index+1)+" earlier"} onClick={()=>reorder(index,-1)}>↑</button><button type="button" className="ow-secondary" disabled={disabled||busy||index===media.length-1} aria-label={"Move image "+(index+1)+" later"} onClick={()=>reorder(index,1)}>↓</button><button className="ow-danger" type="button" disabled={disabled||busy} onClick={()=>remove(image)}>Remove</button></div></article>)}</div>:<p className="ps-hint">No images attached yet.</p>}
 <div className="ps-drop" onDragOver={e=>{e.preventDefault();}} onDrop={e=>{e.preventDefault();if(!disabled&&!busy)choose(Array.from(e.dataTransfer.files));}}><DashboardIcon name="products"/><strong>Drop product images here</strong><small>PNG, JPEG or WebP · max 3.5 MB per image</small><button type="button" className="ow-secondary" disabled={disabled||busy||media.length>=100} onClick={()=>input.current?.click()}>Choose images</button><input className="ps-file-input" ref={input} type="file" multiple accept="image/png,image/jpeg,image/webp" aria-label="Choose product images" disabled={disabled||busy} onChange={e=>choose(Array.from(e.target.files??[]))}/></div>
 {files.length>0&&<div className="ps-upload-queue"><p>{files.length} selected: {files.map(f=>f.name).join(", ")}</p><label className="ow-field"><span>Image description (alt text)</span><input value={alt} onChange={e=>setAlt(e.target.value)} maxLength={250} disabled={busy||disabled}/></label>{busy&&<progress value={progress} max={100} aria-label="Upload progress"/>}<button type="button" className="ow-primary" onClick={upload} disabled={busy||disabled||!alt.trim()}>{busy?"Uploading… "+progress+"%":"Upload images"}</button></div>}
 {disabled&&<p className="ps-hint">Save changes or unpublish before editing media.</p>}
 <details className="ps-details"><summary>Attach AI-uploaded Cloudinary image</summary><form className="ow-form" onSubmit={async e=>{e.preventDefault();setBusy(true);try{const form=new FormData(e.currentTarget);form.set("action","import");form.set("product",id);const r=await sendMedia(form,()=>{});setNotice(r==="saved"?{message:"Image attached."}:{message:"Attachment rejected. Check the signed image reference.",error:true});refresh();}catch(err){setNotice(failure(err));}finally{setBusy(false);}}}>{[["asset_id","Asset ID"],["public_id","Public ID"],["version","Version"],["signed_url","Authenticated image URL"],["alt","Alt text"]].map(([name,label])=><label className="ow-field" key={name}><span>{label}</span><input name={name} required maxLength={name==="alt"?250:600} disabled={busy||disabled}/></label>)}<button type="submit" className="ow-secondary" disabled={busy||disabled}>Verify and attach</button></form></details>
 </Card>;
}
function VariantForm({variant={},productId,disabled,onSave}:{variant?:Row;productId:string;disabled:boolean;onSave:(data:object)=>void}){
 const existing=Boolean(variant.id),needsStock=!existing||variant.configured!==true;
 return <form className="ps-variant-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);onSave({id:str(variant.id)||null,product_id:productId,name:f.get("name"),sku:String(f.get("sku")).toUpperCase(),price_pkr:f.get("price"),compare_at_pkr:f.get("compare"),stock:f.get("stock"),verified:f.get("verified")==="yes",is_active:f.get("active")==="true"});}}>
 <div className="ps-field-grid"><label className="ow-field"><span>Variant name</span><input name="name" required maxLength={200} defaultValue={str(variant.name)} disabled={disabled}/></label><label className="ow-field"><span>SKU</span><input name="sku" required maxLength={64} defaultValue={str(variant.sku)} disabled={disabled}/></label><label className="ow-field"><span>Selling price (PKR)</span><input name="price" type="number" required min="0.01" step="0.01" defaultValue={pkrInput(variant.price_minor)} disabled={disabled}/></label><label className="ow-field"><span>Compare-at price (PKR, optional)</span><input name="compare" type="number" min="0.01" step="0.01" defaultValue={pkrInput(variant.compare_at_minor)} disabled={disabled}/></label><label className="ow-field"><span>Availability</span><select name="active" defaultValue={String(variant.is_active!==false)} disabled={disabled}><option value="true">Active</option><option value="false">Inactive</option></select></label>{needsStock&&<label className="ow-field"><span>Confirmed initial stock</span><input name="stock" type="number" min="0" max="1000000" step="1" required disabled={disabled}/></label>}</div>
 {needsStock&&<label className="ow-check"><input name="verified" type="checkbox" value="yes" required disabled={disabled}/> I confirm the actual price and initial physical stock.</label>}
 {existing&&<p className="ps-hint">Stock: {variant.configured===true?num(variant.quantity):"Not configured"}. <Link href="/owner?section=inventory">Manage inventory</Link></p>}
 <button className="ow-secondary" type="submit" disabled={disabled}>{existing?"Save variant":"Add variant"}</button>
 </form>;
}
function VariantsPanel({product,disabled,refresh}:{product:Row;disabled:boolean;refresh:()=>void}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice|null>(null),[formKey,setFormKey]=useState(0);
 async function save(data:object){setBusy(true);setNotice(null);try{await mutate("variant",data);setNotice({message:"Variant saved."});setFormKey(v=>v+1);refresh();}catch(e){setNotice(failure(e));}finally{setBusy(false);}}
 return <Card id="ps-pricing" title="Pricing and variants" description="Set verified selling prices, SKUs and initial stock."><NoticeBar notice={notice}/>{rows(product.variants).map(v=><details className="ow-record" key={str(v.id)}><summary>{str(v.name)} · {str(v.sku)} <Status value={v.is_active?"active":"inactive"}/></summary><VariantForm variant={v} productId={str(product.id)} disabled={disabled||busy} onSave={save}/></details>)}<details className="ps-details" open={!rows(product.variants).length}><summary>+ Add variant</summary><VariantForm key={formKey} productId={str(product.id)} disabled={disabled||busy} onSave={save}/></details></Card>;
}
export function ProductStudio({data,params,view}:{data:Workspace;params:WorkspaceQuery;view?:string}){
 if(view==="new")return <ProductEditor key="new" product={{}} categories={data.categories??[]}/>;
 if(view){const product=data.rows?.[0];return product?<ProductEditor key={str(product.id)} product={product} categories={data.categories??[]}/>:<><h1>Product not found</h1><Link href={catalogUrl}>Back to products</Link></>;}
 return <ProductList key={params.filter+"-"+params.offset+"-"+params.query+"-"+params.sort} data={data} params={params}/>;
}
