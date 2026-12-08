"use client";
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from "react";
import {ActionDialog} from "./action-dialog";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {formatPkr} from "@/lib/price";
import {asText as str,asNumber as num,rows,type Workspace,type WorkspaceQuery,type Row} from "@/app/owner/workspace-contract";
import {DashboardIcon} from "./icon";
import {Status} from "./primitives";

const catalogUrl="/owner?section=products";
const editorUrl=(id:string)=>catalogUrl+"&product="+encodeURIComponent(id);
type Reply={message:string;id?:string;issues?:string[];cleanupPending?:boolean;revision?:number};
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
 const [failedPath,setFailedPath]=useState("");
 const path=str(media?.path);
 const failed=Boolean(path)&&failedPath===path;
 // The owner media route serves validated, bounded image bytes; Next Image adds inline styles.
 // eslint-disable-next-line @next/next/no-img-element
 return path&&failedPath!==path?<img className={large?"ps-image ps-image-large":"ps-image"} src={"/owner/media/"+path} alt={str(media?.alt_text)} width={large?400:64} height={large?400:64} loading="lazy" decoding="async" ref={node=>{if(node?.complete&&node.naturalWidth===0)setFailedPath(path);}} onError={()=>setFailedPath(path)}/>:<div className={large?"ps-image ps-image-large ps-placeholder":"ps-image ps-placeholder"} role="img" aria-label={failed?"Image unavailable":"No image"}><DashboardIcon name="products"/>{large&&<small>{failed?"Image unavailable":"No image"}</small>}</div>;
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
 const cleanup=async()=>{setBusy(true);setNotice(null);try{const result=await mutate("cleanup_media",{});setNotice({message:result.message});}catch(e){setNotice(failure(e));}finally{setBusy(false);}};
 const checked=visible.length>0&&visible.every(id=>selected.includes(id));
 const selection=selected.filter(id=>visible.includes(id));
 const bulk=async()=>{
  if(!selection.length||!window.confirm("Archive the selected products? They will no longer appear in the storefront."))return;
  setBusy(true);setNotice(null);
  try{await mutate("bulk_archive",{ids:selection});setSelected([]);setNotice({message:"Selected products archived."});router.refresh();}catch(e){setNotice(failure(e));}finally{setBusy(false);}
 };
 return <>
  <header className="ow-heading ps-heading ar-heading"><div><h1>Products</h1><p>Manage your catalog and publication.</p></div><div className="ar-actions"><ActionDialog label="Categories" title="Manage categories" drawer><CategoryManager categories={data.categories??[]}/></ActionDialog><Link prefetch={false} className="ow-primary ps-action" href={editorUrl("new")}>+ Add product</Link></div></header>
  <NoticeBar notice={notice}/>
  <section className="ow-panel ps-list">
   <div className="ps-list-head"><div><h2>Product catalog</h2><p>{data.total??0} matching products</p></div><ActionDialog label="Storage maintenance" title="Storage maintenance" description="Retry pending cleanup after a product or image deletion."><button className="ow-secondary" type="button" disabled={busy} onClick={cleanup}>Retry pending image cleanup</button><NoticeBar notice={notice}/></ActionDialog></div>
   <nav className="ps-tabs" aria-label="Product status">{[["All","all"],["Published","published"],["Draft","draft"],["Archived","archived"]].map(([label,status])=><Link prefetch={false} href={listHref(params,status)} key={status} aria-current={params.filter===status?"page":undefined}>{label} <span className="ar-tab-count">{num(data.counts?.[status])}</span></Link>)}</nav>
   <form className="ps-filter" action="/owner" method="get"><input type="hidden" name="section" value="products"/><input type="hidden" name="filter" value={params.filter}/><label className="ow-field"><span>Search products</span><input type="search" name="q" defaultValue={params.query} maxLength={100} placeholder="Name, handle or category"/></label><label className="ow-field"><span>Sort by</span><select name="sort" defaultValue={params.sort}><option value="default">Name A–Z</option><option value="asc">Name ascending</option><option value="desc">Name descending</option></select></label><button className="ow-secondary" type="submit">Apply</button><Link className="ps-text-link" href={catalogUrl}>Reset</Link></form>
   {selection.length>0&&<div className="ps-selection"><strong>{selection.length} selected</strong><button type="button" className="ow-secondary" disabled={busy} onClick={bulk}>Archive selected</button><button type="button" className="ps-text-button" onClick={()=>setSelected([])}>Clear selection</button></div>}
   <label className="ar-mobile-select-all ow-check"><input type="checkbox" checked={checked} onChange={e=>setSelected(e.target.checked?visible:[])}/>Select all visible products</label><div className="ow-table ps-table ar-responsive ar-product-table" role="region" aria-label="Product catalog table" tabIndex={0}><table role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col"><input type="checkbox" aria-label="Select all visible products" checked={checked} onChange={e=>setSelected(e.target.checked?visible:[])}/></th><th role="columnheader" scope="col">Product</th><th role="columnheader" scope="col">Status</th><th role="columnheader" scope="col">Price</th><th role="columnheader" scope="col">Stock</th><th role="columnheader" scope="col">Category</th><th role="columnheader" scope="col">Action</th></tr></thead><tbody role="rowgroup">{products.map(product=>{const id=str(product.id),price=num(product.price_minor),max=num(product.max_price_minor);return <tr key={id} role="row"><td role="cell" className="ar-mobile-select"><input type="checkbox" aria-label={"Select "+str(product.name)} checked={selected.includes(id)} onChange={e=>setSelected(list=>e.target.checked?[...list,id]:list.filter(v=>v!==id))}/></td><td role="cell" className="ar-mobile-product"><Link prefetch={false} className="ps-product-link" href={editorUrl(id)}><Thumb key={str(product.thumbnail&&typeof product.thumbnail==="object"?(product.thumbnail as Row).path:"")} media={product.thumbnail as Row|undefined}/><span><strong>{str(product.name)}</strong><small>{str(product.slug)}</small></span></Link></td><td role="cell" data-label="Status"><Status value={str(product.status)}/></td><td role="cell" data-label="Price">{price&&max!==price?currency(price)+" – "+currency(max):currency(product.price_minor)}</td><td role="cell" data-label="Stock">{num(product.variant_count)&&num(product.configured_variant_count)===num(product.variant_count)?num(product.stock)+" units":"Not configured"}</td><td role="cell" data-label="Category">{str(product.category_name)}</td><td role="cell" className="ar-mobile-action"><Link prefetch={false} className="ps-text-link" href={editorUrl(id)}>Edit <DashboardIcon name="arrow"/></Link></td></tr>;})}</tbody></table></div>
   {!products.length&&<div className="ps-empty"><DashboardIcon name="products"/><h3>No matching products</h3><p>Create a draft or change your filters.</p><Link prefetch={false} className="ow-secondary ps-action" href={editorUrl("new")}>Add product</Link></div>}
   <footer className="ps-list-footer"><span>{data.total?params.offset+1:0}–{Math.min(params.offset+50,data.total??0)} of {data.total??0}</span><div>{params.offset>0&&<Link className="ow-secondary ps-action" href={listHref(params,params.filter,Math.max(0,params.offset-50))}>Previous</Link>}{params.offset+50<(data.total??0)&&<Link className="ow-secondary ps-action" href={listHref(params,params.filter,params.offset+50)}>Next</Link>}</div></footer>
  </section>

 </>;
}
function CategoryManager({categories}:{categories:Row[]}){
 return <div className="ar-categories"><form method="post" action="/owner/action" className="ow-form"><input type="hidden" name="action" value="category_create"/><input type="hidden" name="section" value="products"/><label className="ow-field"><span>Category name</span><input name="name" required maxLength={200}/></label><label className="ow-field"><span>URL handle</span><input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100}/></label><button className="ow-primary" type="submit">Create category</button></form>{categories.map(c=><details className="ow-record" key={str(c.id)}><summary>{str(c.name)}<Status value={c.is_active?"active":"inactive"}/></summary><form method="post" action="/owner/action" className="ow-form"><input type="hidden" name="action" value="category_edit"/><input type="hidden" name="section" value="products"/><input type="hidden" name="id" value={str(c.id)}/><label className="ow-field"><span>Category name</span><input name="name" required defaultValue={str(c.name)}/></label><label className="ow-field"><span>Availability</span><select name="is_active" defaultValue={String(c.is_active===true)}><option value="true">Active</option><option value="false">Inactive</option></select></label><button className="ow-secondary" type="submit">Save category</button></form></details>)}</div>;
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
type EditorSection="information"|"specifications"|"media"|"pricing"|"seo"|"publication";
const editorSections: {id:EditorSection;label:string;icon:string}[]=[
 {id:"information",label:"Details",icon:"products"},{id:"media",label:"Media",icon:"overview"},{id:"pricing",label:"Pricing & stock",icon:"money"},{id:"specifications",label:"Specifications",icon:"orders"},{id:"seo",label:"SEO",icon:"search"},{id:"publication",label:"Publication",icon:"check"}
];
function EditorPanel({id,active,children}:{id:EditorSection;active:EditorSection;children:ReactNode}){
 return <section role="tabpanel" id={"ps-panel-"+id} aria-labelledby={"ps-tab-"+id} hidden={active!==id} tabIndex={0}>{children}</section>;
}
type PendingPhoto={key:string;file:File;alt:string};
type PendingVariant={name:string;sku:string;price_pkr:string;compare_at_pkr:string;stock:string;verified:boolean;is_active:boolean};
function LocalPhoto({photo}:{photo:PendingPhoto}){
 const image=useRef<HTMLImageElement>(null);
 useEffect(()=>{const node=image.current;if(!node)return;const url=URL.createObjectURL(photo.file);node.src=url;return()=>{node.removeAttribute("src");URL.revokeObjectURL(url);};},[photo.file]);
 // eslint-disable-next-line @next/next/no-img-element
 return <img ref={image} className="ps-local-photo" alt={photo.alt||photo.file.name} width={320} height={240}/>;
}
function PendingMedia({photos,onChange,disabled}:{photos:PendingPhoto[];onChange:(photos:PendingPhoto[])=>void;disabled:boolean}){
 const input=useRef<HTMLInputElement>(null),[error,setError]=useState("");
 function add(files:File[]){
  const valid=files.filter(f=>["image/png","image/jpeg","image/webp"].includes(f.type)&&f.size>=16&&f.size<=3500000);
  const room=Math.max(0,20-photos.length);
  onChange([...photos,...valid.slice(0,room).map(file=>({key:crypto.randomUUID(),file,alt:""}))]);
  setError(valid.length!==files.length?"Some files were excluded. Choose PNG, JPEG or WebP up to 3.5 MB.":valid.length>room?"A maximum of 20 images may be queued at once.":"");
 }
 function move(i:number,delta:number){const next=[...photos];if(i+delta<0||i+delta>=next.length)return;[next[i],next[i+delta]]=[next[i+delta],next[i]];onChange(next);}
 return <Card title="Product media" description="Select images now. They are uploaded securely to Cloudinary when you save the draft.">
  <div className="ps-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!disabled)add(Array.from(e.dataTransfer.files));}}><DashboardIcon name="products"/><strong>Add product images</strong><small>PNG, JPEG or WebP · up to 3.5 MB each</small><button type="button" className="ow-primary" disabled={disabled||photos.length>=20} onClick={()=>input.current?.click()}>Choose images</button><input className="ps-file-input" type="file" multiple accept="image/png,image/jpeg,image/webp" ref={input} aria-label="Choose product images" disabled={disabled} onChange={e=>{add(Array.from(e.target.files??[]));e.target.value="";}}/></div>
  {error&&<NoticeBar notice={{message:error,error:true}}/>}
  {photos.length>0&&<div className="ps-pending-media">{photos.map((photo,i)=><article key={photo.key}><LocalPhoto photo={photo}/><strong>{i===0?"Featured image":"Image "+(i+1)}</strong><small>{photo.file.name}</small><label className="ow-field"><span>Alt text {i+1}</span><input maxLength={250} value={photo.alt} disabled={disabled} onChange={e=>onChange(photos.map(p=>p.key===photo.key?{...p,alt:e.target.value}:p))} placeholder="Describe the actual image"/></label><div className="ps-media-actions"><button className="ow-secondary" type="button" disabled={disabled||i===0} onClick={()=>move(i,-1)} aria-label={"Move image "+(i+1)+" earlier"}>↑</button><button className="ow-secondary" type="button" disabled={disabled||i===photos.length-1} onClick={()=>move(i,1)} aria-label={"Move image "+(i+1)+" later"}>↓</button><button className="ow-danger" type="button" disabled={disabled} onClick={()=>onChange(photos.filter(p=>p.key!==photo.key))}>Remove</button></div></article>)}</div>}
  <p className="ps-hint">Images remain local until saved. Supply accurate alt text for each image. The first image is the featured image.</p>
 </Card>;
}
function PendingPricing({items,onChange,disabled}:{items:PendingVariant[];onChange:(items:PendingVariant[])=>void;disabled:boolean}){
 const [multiple,setMultiple]=useState(false),[option,setOption]=useState("Color"),[values,setValues]=useState("");
 const blank=(name:string):PendingVariant=>({name,sku:"",price_pkr:"",compare_at_pkr:"",stock:"",verified:false,is_active:true});
 const set=(index:number,patch:Partial<PendingVariant>)=>onChange(items.map((v,i)=>i===index?{...v,...patch}:v));
 const combinations=Array.from(new Set(values.split(",").map(v=>v.trim()).filter(Boolean))).slice(0,20);
 return <Card title="Pricing & inventory" description="Prepare a simple product or multiple variants before the first save. Enter only confirmed prices and physical stock.">
  <label className="ow-check"><input type="checkbox" checked={multiple} disabled={disabled} onChange={e=>setMultiple(e.target.checked)}/> Product has multiple options</label>
  {multiple&&<div className="ps-option-builder"><label className="ow-field"><span>Option name</span><input value={option} maxLength={40} onChange={e=>setOption(e.target.value)} disabled={disabled}/></label><label className="ow-field"><span>Option values (comma separated)</span><input value={values} maxLength={400} placeholder="Ivory, Black, Beige" onChange={e=>setValues(e.target.value)} disabled={disabled}/></label><button type="button" className="ow-secondary" disabled={disabled||!option.trim()||!combinations.length||items.length+combinations.length>20} onClick={()=>onChange([...items,...combinations.map(v=>blank(option.trim()+": "+v))])}>Add option variants</button></div>}
  {!items.length&&<button type="button" className="ow-primary" disabled={disabled} onClick={()=>onChange([blank("Default")])}>Set product price & stock</button>}
  {items.map((v,i)=><div className="ps-pending-variant" key={i}><div className="ps-inspector-heading"><h3>{v.name||"Variant "+(i+1)}</h3><button type="button" className="ps-text-button" disabled={disabled} onClick={()=>onChange(items.filter((_,j)=>i!==j))}>Remove variant</button></div><div className="ps-field-grid"><label className="ow-field"><span>Variant name {i+1}</span><input value={v.name} onChange={e=>set(i,{name:e.target.value})} maxLength={200} disabled={disabled}/></label><label className="ow-field"><span>SKU {i+1}</span><input value={v.sku} onChange={e=>set(i,{sku:e.target.value.toUpperCase()})} maxLength={64} disabled={disabled}/></label><label className="ow-field"><span>Selling price (PKR) {i+1}</span><input type="number" min=".01" step=".01" value={v.price_pkr} onChange={e=>set(i,{price_pkr:e.target.value,verified:false})} disabled={disabled}/></label><label className="ow-field"><span>Compare-at price {i+1} (optional)</span><input type="number" min=".01" step=".01" value={v.compare_at_pkr} onChange={e=>set(i,{compare_at_pkr:e.target.value,verified:false})} disabled={disabled}/></label><label className="ow-field"><span>Initial stock {i+1}</span><input type="number" min="0" max="1000000" step="1" value={v.stock} onChange={e=>set(i,{stock:e.target.value,verified:false})} disabled={disabled}/></label></div><label className="ow-check"><input type="checkbox" checked={v.verified} onChange={e=>set(i,{verified:e.target.checked})} disabled={disabled}/> Confirm actual price and physical stock for this variant</label></div>)}
  {items.length>0&&items.length<20&&<button type="button" className="ow-secondary" disabled={disabled} onClick={()=>onChange([...items,blank("Variant "+(items.length+1))])}>+ Add variant</button>}
  <p className="ps-hint">You can leave pricing empty when saving a draft. A confirmed variant and stock are required before publishing.</p>
 </Card>;
}
function ProductPreview({draft,product,photos,variants,onClose}:{draft:Draft;product:Row;photos:PendingPhoto[];variants:PendingVariant[];onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const element=dialog.current;if(element&&!element.open)element.showModal();return()=>{if(element?.open)element.close();};},[]);
 return <dialog ref={dialog} className="ps-preview-dialog" onCancel={e=>{e.preventDefault();onClose();}} aria-labelledby="ps-preview-title"><div className="ps-preview-head"><div><p className="ow-eyebrow">Private preview · not a live listing</p><h2 id="ps-preview-title">Product preview</h2></div><button type="button" className="ow-secondary" onClick={onClose} autoFocus>Close preview</button></div><div className="ps-preview-body"><div>{photos[0]?<LocalPhoto photo={photos[0]}/>:<Thumb media={rows(product.media)[0]} large/>}</div><div><p className="ow-eyebrow">DWELLUNE</p><h3>{draft.name||"Untitled product"}</h3><strong className="ps-preview-price">{variants[0]?.price_pkr?"PKR "+variants[0].price_pkr:currency(product.price_minor)}</strong><p className="ps-description-text">{draft.description||"No description added."}</p>{draft.specs.length>0&&<dl className="ps-facts">{draft.specs.map((v,i)=><div key={i}><dt>{v.label}</dt><dd>{v.value}</dd></div>)}</dl>}<p className="ps-hint">Preview only. Checkout is disabled here.</p></div></div></dialog>;
}
function ProductEditor({product,categories}:{product:Row;categories:Row[]}){
 const id=str(product.id),existing=Boolean(id),status=str(product.status)||"draft",published=status==="published";
 const [editing,setEditing]=useState(false),[revision,setRevision]=useState(product.revision);
 const locked=published&&!editing;
 const router=useRouter(),[draft,setDraft]=useState(()=>draftFrom(product)),[baseline,setBaseline]=useState(()=>JSON.stringify(draftFrom(product))),[notice,setNotice]=useState<Notice|null>(null),[busy,setBusy]=useState(false),[verified,setVerified]=useState(false),[slugEdited,setSlugEdited]=useState(existing);
 const [section,setSection]=useState<EditorSection>("information");
 const [photos,setPhotos]=useState<PendingPhoto[]>([]),[pendingVariants,setPendingVariants]=useState<PendingVariant[]>([]),[preview,setPreview]=useState(false),[createdId,setCreatedId]=useState(""),[saveProgress,setSaveProgress]=useState("");
 const partial=Boolean(createdId)&&!existing;
 const savingId=useRef("");
 const submitLock=useRef(false);
 const tabs=useRef<HTMLDivElement>(null);
 const availableSections=editorSections;
 const dirty=JSON.stringify(draft)!==baseline||photos.length>0||pendingVariants.length>0;
 const selectSection=(next:EditorSection)=>{setSection(next);setNotice(null);};
 const navigateTab=(next:EditorSection)=>{selectSection(next);requestAnimationFrame(()=>tabs.current?.querySelector<HTMLElement>("#ps-tab-"+next)?.focus());};
 const media=rows(product.media),variants=rows(product.variants);
 const active=variants.filter(v=>v.is_active===true);
 const checks=[
  ["Product information",Boolean(draft.name.trim()&&draft.description.trim())],
  ["Active category",categories.some(c=>str(c.id)===draft.category_id&&c.is_active===true)],
  ["Product images",existing?media.length>0&&media.length<=100&&!media.some(m=>m.storage_exists===false):photos.length>0&&photos.every(p=>p.alt.trim())],
  ["Verified price and active variant",existing?active.length>0:pendingVariants.some(v=>v.verified&&Number(v.price_pkr)>0)],
  ["Confirmed inventory",existing?active.length>0&&active.every(v=>v.configured===true):pendingVariants.length>0&&pendingVariants.every(v=>v.verified&&/^\d+$/.test(v.stock))],
  ["SEO title and description",Boolean(draft.seo_title.trim()&&draft.seo_description.trim())],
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
  e.preventDefault();if(locked||busy||partial||submitLock.current)return;setNotice(null);
  if(!draft.name.trim()||!categories.some(c=>str(c.id)===draft.category_id&&c.is_active===true)){setSection("information");setNotice({message:"Enter a product title and choose an active category.",error:true});return;}
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug)){setSection("seo");setNotice({message:"Enter a valid URL handle using lowercase letters, numbers and hyphens.",error:true});return;}
  if(!existing&&photos.some(p=>!p.alt.trim())){setSection("media");setNotice({message:"Add alt text to every selected image before saving.",error:true});return;}
  if(!existing&&pendingVariants.some(v=>!v.name.trim()||!/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(v.sku)||!/^\d{1,8}(?:\.\d{1,2})?$/.test(v.price_pkr)||Number(v.price_pkr)<=0||Number(v.price_pkr)>21474836.47||v.compare_at_pkr!==""&&(!/^\d{1,8}(?:\.\d{1,2})?$/.test(v.compare_at_pkr)||Number(v.compare_at_pkr)<=Number(v.price_pkr)||Number(v.compare_at_pkr)>21474836.47)||!/^\d{1,7}$/.test(v.stock)||Number(v.stock)>1000000||!v.verified)||!existing&&new Set(pendingVariants.map(v=>v.sku)).size!==pendingVariants.length){setSection("pricing");setNotice({message:"Complete all queued variants with unique SKUs, valid prices and confirmed stock, or remove unfinished variants.",error:true});return;}
  submitLock.current=true;setBusy(true);setSaveProgress("Saving product information…");
  try{
   const specs=draft.specs.filter(v=>v.label.trim()||v.value.trim());
   if(specs.some(v=>!v.label.trim()||!v.value.trim())||new Set(specs.map(v=>v.label.trim())).size!==specs.length){setSection("specifications");throw {message:"Complete each specification and use unique labels."};}
   const {specs:unused,...fields}=draft;void unused;
   const r=await mutate("save",{...fields,id:id||savingId.current||null,revision:existing?revision:undefined,specifications:Object.fromEntries(specs.map(v=>[v.label.trim(),v.value.trim()]))});
   if(!existing){
    const target=r.id||savingId.current;if(!target)throw Error("Draft save could not be confirmed. Check the catalog before retrying.");
    savingId.current=target;setCreatedId(target);
    for(const [i,v] of pendingVariants.entries()){setSaveProgress("Saving variant "+(i+1)+" of "+pendingVariants.length+"…");await mutate("variant",{...v,product_id:target});setPendingVariants(list=>list.filter(item=>item!==v));}
    for(const [i,photo] of photos.entries()){setSaveProgress("Uploading image "+(i+1)+" of "+photos.length+"…");const f=new FormData();f.set("action","upload");f.set("product",target);f.set("alt",photo.alt.trim());f.set("file",photo.file);const result=await sendMedia(f,n=>setSaveProgress("Uploading image "+(i+1)+" of "+photos.length+" · "+n+"%"));if(result!=="saved")throw Error("Image attachment could not be confirmed ("+result+"). Open the saved draft and check its media before retrying.");setPhotos(list=>list.filter(p=>p.key!==photo.key));}
    setBaseline(JSON.stringify(draft));setNotice({message:"Product draft saved with its selected media and pricing."});router.replace(editorUrl(target));return;
   }
   setRevision(r.revision);setBaseline(JSON.stringify(draft));setNotice({message:published?"Live product updated.":"Product draft saved."});router.refresh();
  }catch(e){setNotice(failure(e));}finally{setBusy(false);setSaveProgress("");submitLock.current=false;}
 };
 async function action(kind:string,payload:object){
  if(dirty){setNotice({message:"Save or discard your unsaved product changes first.",error:true});return;}
  setBusy(true);setNotice(null);
  try{const result=await mutate(kind,payload);setNotice({message:kind==="status"?"Product status updated.":result.message});if(kind!=="validate")setVerified(false);if(kind==="status"){setEditing(false);setRevision(result.revision);}if(kind==="delete")router.replace(catalogUrl+"&result="+(result.cleanupPending?"deleted_pending":"deleted"));else if(kind==="duplicate"&&result.id)router.push(editorUrl(result.id));else if(kind!=="validate")router.refresh();}
  catch(e){setNotice(failure(e));}finally{setBusy(false);}
 }
 return <div className="ps-studio">
  <header className="ps-studio-header">
   <div className="ps-studio-identity"><Link prefetch={false} className="ps-back ps-back-icon" href={catalogUrl} aria-label="Back to products">←</Link><div><p className="ow-eyebrow">Product editor</p><h1>{existing?str(product.name):"Add product"}</h1><div className="ps-identity-meta"><Status value={status}/><span>{existing?str(product.slug):"New private draft"}</span></div></div></div>
   <div className="ps-header-actions"><button className="ow-secondary" type="button" disabled={busy} onClick={()=>setPreview(true)}>Preview product</button>{locked?<><Link className="ow-secondary ps-action" href={"/products/"+str(product.slug)} target="_blank" rel="noopener noreferrer">View store <DashboardIcon name="external"/></Link><button className="ow-primary" type="button" disabled={busy} onClick={()=>setEditing(true)}>Edit product</button></>:<button form="ps-product-form" className="ow-primary" type="submit" disabled={busy||partial||existing&&!dirty}>{busy?"Saving…":published?"Save live changes":existing?"Save changes":"Save draft"}</button>}</div>
  </header>
  {preview&&<ProductPreview draft={draft} product={product} photos={photos} variants={pendingVariants} onClose={()=>setPreview(false)}/>}
  {saveProgress&&<div className="ps-notice" role="status">{saveProgress}</div>}
  {partial&&!busy&&<div className="ps-notice" data-error="true" role="alert"><div><strong>The draft exists, but its full save was not confirmed.</strong><p>Open the saved draft to inspect attached images and variants before retrying. Unsent local files must be selected again if you leave.</p><Link className="ps-text-link" href={editorUrl(createdId)}>Open saved draft</Link></div></div>}
  {dirty&&<div className="ps-unsaved" role="status"><span><DashboardIcon name="clock"/> Unsaved changes</span><button className="ps-text-button" type="button" disabled={busy||partial} onClick={()=>{setDraft(JSON.parse(baseline) as Draft);setPhotos([]);setPendingVariants([]);if(published)setEditing(false);}}>Discard changes</button></div>}
  <NoticeBar notice={notice}/>
  <div className="ps-editor-tabs" role="tablist" aria-label="Product editor sections" ref={tabs} onKeyDown={event=>{const current=availableSections.findIndex(item=>item.id===section);const next=event.key==="ArrowRight"?(current+1)%availableSections.length:event.key==="ArrowLeft"?(current-1+availableSections.length)%availableSections.length:event.key==="Home"?0:event.key==="End"?availableSections.length-1:-1;if(next>=0){event.preventDefault();navigateTab(availableSections[next].id);}}}>
   {availableSections.map(item=><button type="button" role="tab" key={item.id} id={"ps-tab-"+item.id} aria-controls={"ps-panel-"+item.id} aria-selected={section===item.id} tabIndex={section===item.id?0:-1} onClick={()=>selectSection(item.id)}><DashboardIcon name={item.icon}/><span>{item.label}</span></button>)}
  </div>
  <div className="ps-studio-layout">
   <div className="ps-editor-main">
    <form id="ps-product-form" noValidate onSubmit={save}><fieldset disabled={busy||locked||partial}>
     <EditorPanel id="information" active={section}>{locked?<Card title="Product details" description="Currently visible in the storefront."><dl className="ps-facts"><div><dt>Product title</dt><dd>{str(product.name)}</dd></div><div><dt>Category</dt><dd>{str(product.category_name)||"Not set"}</dd></div><div><dt>Description</dt><dd className="ps-description-text">{str(product.description)||"No description"}</dd></div></dl></Card>:<Card id="ps-information" title="Product information" description="The customer-facing title, description and collection.">
    {textField("Product title","name",draft.name,value=>setDraft(d=>({...d,name:value,slug:slugEdited?d.slug:slugify(value)})),200,true)}
    <label className="ow-field"><span>Category</span><select name="category_id" aria-label="Category" value={draft.category_id} onChange={e=>update("category_id",e.target.value)} required><option value="">Choose category</option>{categories.map(c=><option key={str(c.id)} value={str(c.id)} disabled={c.is_active!==true}>{str(c.name)}{c.is_active===true?"":" (inactive)"}</option>)}</select></label><Description value={draft.description} onChange={v=>update("description",v)} disabled={busy||locked}/>
   </Card>}</EditorPanel>
     <EditorPanel id="specifications" active={section}>{locked?<Card title="Specifications"><dl className="ps-facts">{draft.specs.length?draft.specs.map((item,i)=><div key={i}><dt>{item.label}</dt><dd>{item.value}</dd></div>):<div><dt>Attributes</dt><dd>No specifications added.</dd></div>}</dl></Card>:<Card id="ps-specifications" title="Specifications" description="Add verified product attributes, such as dimensions or material.">
    {draft.specs.map((spec,i)=><div className="ps-spec-row" key={i}><label className="ow-field"><span>Attribute {i+1}</span><input value={spec.label} maxLength={100} onChange={e=>setDraft(d=>({...d,specs:d.specs.map((v,j)=>j===i?{...v,label:e.target.value}:v)}))}/></label><label className="ow-field"><span>Value {i+1}</span><input value={spec.value} maxLength={500} onChange={e=>setDraft(d=>({...d,specs:d.specs.map((v,j)=>j===i?{...v,value:e.target.value}:v)}))}/></label><button type="button" className="ow-secondary" aria-label={"Remove specification "+(i+1)} onClick={()=>setDraft(d=>({...d,specs:d.specs.filter((_,j)=>j!==i)}))}>Remove</button></div>)}
    <button className="ow-secondary" type="button" disabled={draft.specs.length>=40} onClick={()=>setDraft(d=>({...d,specs:[...d.specs,{label:"",value:""}]}))}>+ Add specification</button>
   </Card>}</EditorPanel>
     <EditorPanel id="seo" active={section}>{locked?<Card title="Search engine listing"><div className="ps-seo-preview"><small>Search preview</small><strong>{draft.seo_title}</strong><span>/products/{draft.slug}</span><p>{draft.seo_description}</p></div><dl className="ps-facts"><div><dt>SEO title</dt><dd>{draft.seo_title}</dd></div><div><dt>Meta description</dt><dd>{draft.seo_description}</dd></div><div><dt>URL handle</dt><dd>{draft.slug}</dd></div></dl></Card>:<Card id="ps-seo" title="Search engine listing" description="Review the title, meta description and product URL.">
    <div className="ps-seo-preview"><small>Product search preview</small><strong>{draft.seo_title||draft.name||"Product title"}</strong><span>/products/{draft.slug||"product-handle"}</span><p>{draft.seo_description||"Add a concise product summary for search engines."}</p></div>
    {textField("SEO title","seo_title",draft.seo_title,v=>update("seo_title",v),120)}<small>{draft.seo_title.length}/120 · Aim for about 50–60 characters.</small>
    <label className="ow-field"><span>Meta description</span><textarea rows={3} maxLength={320} value={draft.seo_description} onChange={e=>update("seo_description",e.target.value)}/><small>{draft.seo_description.length}/320 · Aim for about 150–160 characters.</small></label>
    {published?<label className="ow-field"><span>URL handle (published URL)</span><input value={draft.slug} readOnly/><small>Keep the published URL stable to preserve existing links.</small></label>:textField("URL handle","slug",draft.slug,v=>{setSlugEdited(true);update("slug",v);},100,true)}
    <button type="button" className="ow-secondary" onClick={()=>setDraft(d=>({...d,seo_title:d.seo_title||d.name.slice(0,120),seo_description:d.seo_description||d.description.trim().replace(/\s+/g," ").slice(0,160)}))}>Prepare SEO from product text</button>
   </Card>}</EditorPanel>
    </fieldset></form>
    <EditorPanel id="media" active={section}>{existing?<MediaPanel product={product} disabled={busy||dirty||locked} readOnly={locked} refresh={()=>router.refresh()}/>:<PendingMedia photos={photos} onChange={setPhotos} disabled={busy||partial}/>}</EditorPanel><EditorPanel id="pricing" active={section}>{existing?<VariantsPanel product={product} disabled={busy||dirty||locked} readOnly={locked} refresh={()=>router.refresh()}/>:<PendingPricing items={pendingVariants} onChange={setPendingVariants} disabled={busy||partial}/>}</EditorPanel>
    <EditorPanel id="publication" active={section}><Card title="Publication" className="ps-publication" description="Review the saved product, media, pricing and inventory before making it available.">
    <div className="ps-readiness"><strong>{checks.filter(([,ok])=>ok).length} of {checks.length} requirements</strong><progress aria-label="Saved product publication requirements" value={checks.filter(([,ok])=>ok).length} max={checks.length}/></div>
    <ul className="ps-checklist">{checks.map(([label,ok])=><li key={label} data-ready={ok}><DashboardIcon name={ok?"check":"alert"}/><button type="button" className="ps-check-link" onClick={()=>navigateTab(label==="Product images"?"media":label==="SEO title and description"?"seo":label.includes("variant")||label.includes("inventory")?"pricing":"information")}>{label}</button><small>{ok?"Ready":"Required"}</small></li>)}</ul>
    <p className="ps-hint">Attached images are checked for delivery at publication. Zero stock is allowed when confirmed.</p>{media.some(m=>m.storage_exists===false)&&<p className="ps-hint" role="alert">An attached image file is missing. Upload a replacement and remove the broken record.</p>}
    {!existing&&<><p className="ps-hint">Save the private draft first. The server will verify the stored data and image delivery before publication.</p><button form="ps-product-form" className="ow-primary ps-full" type="submit" disabled={busy||partial}>Save draft & review</button></>}
    {existing&&<button className="ow-secondary ps-full" type="button" disabled={busy||dirty} onClick={()=>action("validate",{id})}>Check publication readiness</button>}
    {existing&&status!=="published"&&<><label className="ow-check ps-verify"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> I verified actual product facts, images, price and stock.</label><button className="ow-primary ps-full" type="button" disabled={busy||dirty||!verified||checks.some(([,ok])=>!ok)} onClick={()=>action("status",{id,status:"published",verified:true})}>Publish product</button></>}
    {existing&&status==="published"&&<><Link className="ow-secondary ps-action ps-full" href={"/products/"+str(product.slug)} target="_blank" rel="noopener noreferrer">View storefront <DashboardIcon name="external"/></Link><button className="ow-secondary ps-full" type="button" disabled={busy} onClick={()=>action("status",{id,status:"draft"})}>Unpublish to draft</button></>}
    {existing&&status==="archived"&&<button type="button" className="ow-secondary ps-full" disabled={busy||dirty} onClick={()=>action("status",{id,status:"draft"})}>Restore draft</button>}
   </Card>{existing&&<Card title="Product actions"><button className="ow-secondary ps-full" type="button" disabled={busy||dirty} onClick={()=>action("duplicate",{id})}>Duplicate as draft</button><small>Copies product text only, not media, price or stock.</small>{status!=="archived"&&<button className="ow-danger ps-full" type="button" disabled={busy||dirty} onClick={()=>{if(window.confirm("Archive this product and remove it from the storefront?"))void action("status",{id,status:"archived"});}}>Archive product</button>}{status!=="published"&&<><button className="ow-danger ps-full" type="button" disabled={busy||dirty} onClick={()=>{if(window.confirm("Permanently delete this product and its images? Products with stock, order or inventory history cannot be deleted. This cannot be undone."))void action("delete",{id,confirmation:str(product.name)});}}>Delete product</button><small>Unused drafts and archived products can be deleted with their images and zero-stock variants. Products with sales, stock or inventory history must be archived.</small></>}</Card>}</EditorPanel>
   </div>
   <aside className="ps-studio-aside" aria-label="Product summary">
    <Card title="At a glance" className="ps-summary-card">
     <div className="ps-summary-product">{photos[0]?<LocalPhoto photo={photos[0]}/>:<Thumb key={str(media[0]?.path)} media={media[0]} large/>}<div><h3>{draft.name||"Untitled product"}</h3><strong>{pendingVariants[0]?.price_pkr?"PKR "+pendingVariants[0].price_pkr:currency(product.price_minor)}</strong><small>{str(product.category_name)||categories.find(c=>str(c.id)===draft.category_id)?.name as string||"No category"}</small></div></div>
     <div className="ps-summary-stats"><button type="button" onClick={()=>navigateTab("media")}><span>Images</span><strong>{media.length+photos.length}</strong></button><button type="button" onClick={()=>navigateTab("pricing")}><span>Variants</span><strong>{variants.length+pendingVariants.length}</strong></button></div>
     <div className="ps-summary-readiness"><div><strong>Publication readiness</strong><span>{checks.filter(([,ok])=>ok).length}/{checks.length}</span></div><progress aria-label="Publication requirements completed" value={checks.filter(([,ok])=>ok).length} max={checks.length}/><p>{locked?"Published to storefront":existing?"Review and save before publishing.":"Local preparation · not yet saved."}</p><button type="button" className="ow-secondary ps-full" onClick={()=>navigateTab("publication")}>Review publication <DashboardIcon name="arrow"/></button></div>
    </Card>
    {locked&&<div className="ps-readonly-note"><DashboardIcon name="check"/><div><strong>Live product</strong><p>Saved edits update the live listing.</p></div></div>}
    {published&&editing&&<div className="ps-readonly-note"><DashboardIcon name="check"/><div><strong>Editing live product</strong><p>Saved changes go live. The URL stays unchanged.</p></div></div>}
    {!existing&&<div className="ps-readonly-note"><DashboardIcon name="alert"/><div><strong>Start with the essentials</strong><p>Save a private draft before publishing.</p></div></div>}
   </aside>
  </div>
 </div>;
}

function sendMedia(form:FormData,onProgress:(n:number)=>void):Promise<string>{
 return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open("POST","/owner/media");xhr.setRequestHeader("Accept","application/json");xhr.timeout=60000;xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.round(e.loaded/e.total*100));};xhr.onload=()=>{try{const value=JSON.parse(xhr.responseText) as {result?:string};if(value.result)resolve(value.result);else reject(Error());}catch{reject(Error());}};xhr.onerror=()=>reject(Error());xhr.ontimeout=()=>reject(Error());xhr.send(form);});
}
function MediaPanel({product,disabled,readOnly,refresh}:{product:Row;disabled:boolean;readOnly:boolean;refresh:()=>void}){
 const media=rows(product.media),id=str(product.id);
 const [files,setFiles]=useState<File[]>([]),[alt,setAlt]=useState(""),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[notice,setNotice]=useState<Notice|null>(null);
 const input=useRef<HTMLInputElement>(null);
 const [selectedImage,setSelectedImage]=useState<string|null>(null);
 const [replacement,setReplacement]=useState<File|null>(null),[replacementAlt,setReplacementAlt]=useState("");
 const inspected=media.find(m=>str(m.id)===selectedImage);
 const inspectedIndex=media.findIndex(m=>str(m.id)===selectedImage);
 function choose(items:File[]){const valid=items.filter(f=>["image/png","image/jpeg","image/webp"].includes(f.type)&&f.size>=16&&f.size<=3500000);setFiles(valid.slice(0,Math.max(0,100-media.length)));setNotice(valid.length!==items.length?{message:"Unsupported or oversized files were excluded. Use PNG, JPEG or WebP under 3.5 MB.",error:true}:null);}
 async function upload(){
  if(!files.length||!alt.trim())return;setBusy(true);setNotice(null);setProgress(0);let completed=0;
  try{for(let i=0;i<files.length;i++){const form=new FormData();form.set("action","upload");form.set("product",id);form.set("alt",files.length===1?alt.trim():alt.trim().slice(0,232)+" — image "+(i+1));form.set("file",files[i]);const r=await sendMedia(form,n=>setProgress(Math.floor((i+n/100)/files.length*100)));if(r!=="saved")throw Error(r==="media_pending"?"Upload may be complete; check the gallery before retrying.":"Image upload failed. Check the file or connection.");completed++;}setFiles([]);setAlt("");if(input.current)input.current.value="";setNotice({message:"Images uploaded and attached."});}
  catch(e){setFiles(list=>list.slice(completed));setNotice(failure(e));}finally{setBusy(false);refresh();}
 }
 async function change(action:string,data:object){setBusy(true);setNotice(null);try{await mutate(action,data);setNotice({message:"Gallery updated."});refresh();}catch(e){setNotice(failure(e));}finally{setBusy(false);}}
 async function replaceImage(image:Row){
  if(!replacement||!replacementAlt.trim())return;setBusy(true);setNotice(null);setProgress(0);
  try{const f=new FormData();f.set("action","replace");f.set("product",id);f.set("replace_id",str(image.id));f.set("alt",replacementAlt.trim());f.set("file",replacement);const result=await sendMedia(f,setProgress);if(result==="saved"||result==="media_unlinked"){setReplacement(null);setSelectedImage(null);setNotice({message:result==="saved"?"Image replaced.":"Image replaced; previous file cleanup is pending in Storage maintenance."});}else if(result==="replacement_pending"){setReplacement(null);setNotice({message:"The new image may be attached. Inspect the gallery before retrying replacement.",error:true});}else throw Error("Image replacement failed. The original was not intentionally removed.");}catch(e){setNotice(failure(e));}finally{setBusy(false);refresh();}
 }
 async function remove(image:Row){if(!window.confirm("Remove this image from the product and storage?"))return;setBusy(true);try{const form=new FormData();form.set("action","remove");form.set("id",str(image.id));const r=await sendMedia(form,()=>{});setNotice(r==="saved"?{message:"Image removed."}:{message:r==="media_unlinked"?"Image unlinked; storage cleanup could not be confirmed.":"Image removal rejected.",error:true});refresh();}catch(e){setNotice(failure(e));}finally{setBusy(false);}}
 function reorder(index:number,delta:number){const ids=media.map(m=>str(m.id));const next=index+delta;if(next<0||next>=ids.length)return;[ids[index],ids[next]]=[ids[next],ids[index]];void change("reorder",{product_id:id,ids,expected_ids:media.map(m=>str(m.id))});}
 return <Card id="ps-media" title="Media gallery" description={readOnly?"Select an image to inspect its alt text.":"Select an image to edit alt text, reorder or remove. Replace an image without losing its position in the gallery."}><NoticeBar notice={notice}/>
 {media.length?<div className="ps-gallery-grid">{media.map((image,index)=><button type="button" className="ps-gallery-tile" key={str(image.id)} aria-pressed={selectedImage===str(image.id)} onClick={()=>{setSelectedImage(str(image.id));setReplacement(null);setReplacementAlt(str(image.alt_text));}}><Thumb key={str(image.path)} media={image} large/><span><strong>{index===0?"Featured":"Image "+(index+1)}</strong><small>{image.storage_exists===false?"File missing":str(image.provider)}</small></span></button>)}</div>:<p className="ps-hint">No images attached yet.</p>}
 {inspected&&<div className="ps-image-inspector"><div className="ps-inspector-heading"><h3>{inspectedIndex===0?"Featured image":"Image "+(inspectedIndex+1)}</h3><button type="button" className="ps-text-button" onClick={()=>{setSelectedImage(null);setReplacement(null);}}>Close</button></div>{readOnly?<p>{str(inspected.alt_text)}</p>:<><form key={str(inspected.id)} onSubmit={e=>{e.preventDefault();void change("media_alt",{product_id:id,id:str(inspected.id),alt_text:new FormData(e.currentTarget).get("alt")});}}><label className="ow-field"><span>Alt text</span><input name="alt" defaultValue={str(inspected.alt_text)} required maxLength={250} disabled={disabled||busy}/></label><button className="ow-secondary" disabled={disabled||busy} type="submit">Save alt text</button></form><div className="ps-media-actions"><button type="button" className="ow-secondary" disabled={disabled||busy||inspectedIndex===0} onClick={()=>reorder(inspectedIndex,-1)}>Move earlier</button><button type="button" className="ow-secondary" disabled={disabled||busy||inspectedIndex===media.length-1} onClick={()=>reorder(inspectedIndex,1)}>Move later</button><button className="ow-danger" type="button" disabled={disabled||busy||str(product.status)==="published"&&media.length===1} onClick={()=>remove(inspected)}>Remove image</button></div><details className="ps-details"><summary>Replace image</summary><label className="ow-field"><span>Replacement file</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled||busy} onChange={e=>{const f=e.target.files?.[0];if(f&&["image/png","image/jpeg","image/webp"].includes(f.type)&&f.size>=16&&f.size<=3500000)setReplacement(f);else{setReplacement(null);setNotice({message:"Choose PNG, JPEG or WebP up to 3.5 MB.",error:true});}}}/></label><label className="ow-field"><span>Replacement alt text</span><input value={replacementAlt} onChange={e=>setReplacementAlt(e.target.value)} maxLength={250} disabled={disabled||busy}/></label>{replacement&&<LocalPhoto photo={{key:"replacement",file:replacement,alt:replacementAlt}}/>}{busy&&replacement&&<progress value={progress} max={100} aria-label="Replacement upload progress"/>}<button type="button" className="ow-secondary" disabled={disabled||busy||!replacement||!replacementAlt.trim()} onClick={()=>replaceImage(inspected)}>Upload replacement</button><small>The original image remains until the replacement is attached successfully.</small></details>{str(product.status)==="published"&&media.length===1&&<small>Keep at least one published image. Replace it instead of removing it.</small>}</>}</div>}
 {!readOnly&&<>
 <div className="ps-drop" onDragOver={e=>{e.preventDefault();}} onDrop={e=>{e.preventDefault();if(!disabled&&!busy)choose(Array.from(e.dataTransfer.files));}}><DashboardIcon name="products"/><strong>Drop product images here</strong><small>PNG, JPEG or WebP · max 3.5 MB per image</small><button type="button" className="ow-secondary" disabled={disabled||busy||media.length>=100} onClick={()=>input.current?.click()}>Choose images</button><input className="ps-file-input" ref={input} type="file" multiple accept="image/png,image/jpeg,image/webp" aria-label="Choose product images" disabled={disabled||busy} onChange={e=>choose(Array.from(e.target.files??[]))}/></div>
 {files.length>0&&<div className="ps-upload-queue"><p>{files.length} selected: {files.map(f=>f.name).join(", ")}</p><label className="ow-field"><span>Image description (alt text)</span><input value={alt} onChange={e=>setAlt(e.target.value)} maxLength={250} disabled={busy||disabled}/></label>{busy&&<progress value={progress} max={100} aria-label="Upload progress"/>}<button type="button" className="ow-primary" onClick={upload} disabled={busy||disabled||!alt.trim()}>{busy?"Uploading… "+progress+"%":"Upload images"}</button></div>}
 {disabled&&<p className="ps-hint">Save product details before editing media.</p>}
 <details className="ps-details"><summary>Attach existing Cloudinary image</summary><form className="ow-form" onSubmit={async e=>{e.preventDefault();setBusy(true);try{const form=new FormData(e.currentTarget);form.set("action","import");form.set("product",id);const r=await sendMedia(form,()=>{});setNotice(r==="saved"?{message:"Image attached."}:{message:"Attachment rejected. Check the signed image reference.",error:true});refresh();}catch(err){setNotice(failure(err));}finally{setBusy(false);}}}>{[["asset_id","Asset ID"],["public_id","Public ID"],["version","Version"],["signed_url","Authenticated image URL"],["alt","Alt text"]].map(([name,label])=><label className="ow-field" key={name}><span>{label}</span><input name={name} required maxLength={name==="alt"?250:600} disabled={busy||disabled}/></label>)}<button type="submit" className="ow-secondary" disabled={busy||disabled}>Verify and attach</button></form></details></>}
 </Card>;
}
function VariantForm({variant={},productId,disabled,onSave}:{variant?:Row;productId:string;disabled:boolean;onSave:(data:object)=>void}){
 const existing=Boolean(variant.id),needsStock=!existing||variant.configured!==true;
 return <form className="ps-variant-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);onSave({id:str(variant.id)||null,revision:variant.revision,product_id:productId,name:f.get("name"),sku:String(f.get("sku")).toUpperCase(),price_pkr:f.get("price"),compare_at_pkr:f.get("compare"),stock:f.get("stock"),verified:f.get("verified")==="yes",is_active:f.get("active")==="true"});}}>
 <div className="ps-field-grid"><label className="ow-field"><span>Variant name</span><input name="name" required maxLength={200} defaultValue={str(variant.name)} disabled={disabled}/></label><label className="ow-field"><span>SKU</span><input name="sku" required maxLength={64} defaultValue={str(variant.sku)} disabled={disabled}/></label><label className="ow-field"><span>Selling price (PKR)</span><input name="price" type="number" required min="0.01" step="0.01" defaultValue={pkrInput(variant.price_minor)} disabled={disabled}/></label><label className="ow-field"><span>Compare-at price (PKR, optional)</span><input name="compare" type="number" min="0.01" step="0.01" defaultValue={pkrInput(variant.compare_at_minor)} disabled={disabled}/></label><label className="ow-field"><span>Availability</span><select name="active" defaultValue={String(variant.is_active!==false)} disabled={disabled}><option value="true">Active</option><option value="false">Inactive</option></select></label>{needsStock&&<label className="ow-field"><span>Confirmed initial stock</span><input name="stock" type="number" min="0" max="1000000" step="1" required disabled={disabled}/></label>}</div>
 {needsStock&&<label className="ow-check"><input name="verified" type="checkbox" value="yes" required disabled={disabled}/> I confirm the actual price and initial physical stock.</label>}
 {existing&&<p className="ps-hint">Stock: {variant.configured===true?num(variant.quantity):"Not configured"}. <Link href="/owner?section=inventory">Manage inventory</Link></p>}
 <button className="ow-secondary" type="submit" disabled={disabled}>{existing?"Save variant":"Add variant"}</button>
 </form>;
}
function VariantsPanel({product,disabled,readOnly,refresh}:{product:Row;disabled:boolean;readOnly:boolean;refresh:()=>void}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice|null>(null),[formKey,setFormKey]=useState(0);
 async function save(data:object){setBusy(true);setNotice(null);try{await mutate("variant",data);setNotice({message:"Variant saved."});setFormKey(v=>v+1);refresh();}catch(e){setNotice(failure(e));}finally{setBusy(false);}}
 if(readOnly)return <Card title="Pricing and stock" description="Saved variants and current inventory."><div className="ow-table ps-variant-table" tabIndex={0} role="region" aria-label="Product variants"><table><thead><tr><th>Variant / SKU</th><th>Price</th><th>Stock</th><th>Status</th></tr></thead><tbody>{rows(product.variants).map(v=><tr key={str(v.id)}><td><strong>{str(v.name)}</strong><small>{str(v.sku)}</small></td><td>{currency(v.price_minor)}</td><td>{v.configured===true?num(v.quantity):"Not configured"}</td><td><Status value={v.is_active?"active":"inactive"}/></td></tr>)}</tbody></table></div></Card>;
 return <Card id="ps-pricing" title="Pricing and variants" description="Set verified selling prices, SKUs and initial stock."><NoticeBar notice={notice}/>{rows(product.variants).map(v=><details className="ow-record ps-variant-record" key={str(v.id)}><summary><span><strong>{str(v.name)}</strong><small>{str(v.sku)} · {currency(v.price_minor)} · {v.configured===true?num(v.quantity)+" units":"Stock not set"}</small></span><Status value={v.is_active?"active":"inactive"}/></summary><VariantForm key={str(v.id)+"-"+String(v.revision)} variant={v} productId={str(product.id)} disabled={disabled||busy} onSave={save}/></details>)}<details className="ps-details" open={!rows(product.variants).length}><summary>+ Add variant</summary><VariantForm key={formKey} productId={str(product.id)} disabled={disabled||busy} onSave={save}/></details></Card>;
}
export function ProductStudio({data,params,view}:{data:Workspace;params:WorkspaceQuery;view?:string}){
 if(view==="new")return <ProductEditor key="new" product={{}} categories={data.categories??[]}/>;
 if(view){const product=data.rows?.[0];return product?<ProductEditor key={str(product.id)} product={product} categories={data.categories??[]}/>:<><h1>Product not found</h1><Link href={catalogUrl}>Back to products</Link></>;}
 return <ProductList key={params.filter+"-"+params.offset+"-"+params.query+"-"+params.sort} data={data} params={params}/>;
}
