import Image from "next/image";
import { getCloudinaryConfig, mediaUploadProvider, cloudinaryCloudName } from "@/lib/cloudinary-media";
import { formatPkr } from "@/lib/price";
import { asText as str, asNumber as num, rows, type Row, type Workspace } from "@/app/owner/workspace-contract";
import { Panel, Field, TextArea, Hidden, Form, Active, Status, Empty } from "./primitives";

function Category({categories,value=""}:{categories:Row[];value?:string}) {
  return <label className="ow-field"><span>Category</span><select name="category_id" required defaultValue={value}><option value="" disabled>Choose category</option>{categories.map(category=><option key={str(category.id)} value={str(category.id)}>{str(category.name)}{category.is_active===false?" (inactive)":""}</option>)}</select></label>;
}
function ProductFields({row={},categories}:{row?:Row;categories:Row[]}) {
  return <>
    <Category categories={categories} value={str(row.category_id)}/>
    <Field name="name" label="Product name" value={str(row.name)}/>
    <Field name="slug" label="URL slug" value={str(row.slug)} maxLength={100}/>
    <TextArea name="description" label="Product description" value={str(row.description)}/>
    <Field name="seo_title" label="SEO title" value={str(row.seo_title)} required={false} maxLength={120}/>
    <TextArea name="seo_description" label="SEO description" value={str(row.seo_description)} maxLength={320}/>
    <TextArea name="specifications" label="Specifications (JSON)" value={JSON.stringify(row.specifications??{},null,2)} maxLength={6000} description='Use string-valued fields, e.g. {"Finish":"Ivory"}. Do not enter unverified facts.'/>
  </>;
}
function MediaGallery({product}:{product:Row}) {
  const images=rows(product.media);
  const directUpload=mediaUploadProvider()==="supabase"||getCloudinaryConfig()!==null;
  return <div className="ow-subpanel"><h3>Product media</h3>
    {images.length? <div className="ow-media-grid">{images.map(media=><article className="ow-media-card" key={str(media.id)}>
      <Image src={"/owner/media/"+str(media.path)} alt={str(media.alt_text)} width={400} height={400} unoptimized className="ow-media-image"/>
      <p className="ow-record-meta">{media.provider==="cloudinary"?"Cloudinary":"Supabase Storage"}</p>
      <Form action="media_alt" section="products" submit="Save alt text" secondary><Hidden name="id" value={str(media.id)}/><Field name="alt_text" label="Alt text" value={str(media.alt_text)} maxLength={250}/></Form>
      {product.status!=="published" && <form method="post" action="/owner/media" encType="multipart/form-data"><Hidden name="action" value="remove"/><Hidden name="id" value={str(media.id)}/><button type="submit" className="ow-danger">Remove image</button></form>}
    </article>)}</div>:<Empty message="No product media yet. Upload verified imagery or clearly labeled concept images."/>}
    {product.status!=="published"&&directUpload&&<form method="post" action="/owner/media" encType="multipart/form-data" className="ow-form">
      <Hidden name="action" value="upload"/><Hidden name="product" value={str(product.id)}/>
      <label className="ow-field"><span>Image file</span><input type="file" name="file" accept="image/webp,image/png,image/jpeg" required/><small>WebP, PNG or JPEG. Maximum 3.5 MB. Cloudinary uploads are converted to WebP.</small></label>
      <Field name="alt" label="Image alt text" maxLength={250}/>
      <div className="ow-form-action"><button type="submit" className="ow-primary">Upload image</button></div>
    </form>}
    {product.status!=="published"&&cloudinaryCloudName()&&<details className="ow-record"><summary>Attach an AI-uploaded Cloudinary image</summary>
      <p>Use an authenticated WebP image in this product's Cloudinary folder. The server verifies the signed image before attachment.</p>
      <form method="post" action="/owner/media" encType="multipart/form-data" className="ow-form">
        <Hidden name="action" value="import"/><Hidden name="product" value={str(product.id)}/>
        <Field name="asset_id" label="Cloudinary asset ID" maxLength={32}/>
        <Field name="public_id" label="Cloudinary public ID" maxLength={200}/>
        <Field name="version" label="Version" type="number" min={1} step="1"/>
        <Field name="signed_url" label="Authenticated delivery URL" maxLength={600}/>
        <Field name="alt" label="Image alt text" maxLength={250}/>
        <div className="ow-form-action"><button type="submit" className="ow-primary">Verify and attach image</button></div>
      </form>
    </details>}
    {product.status!=="published"&&!directUpload&&<p>Images can be uploaded through the connected AI workflow and attached here. Direct file uploads require server-side Cloudinary API credentials.</p>}
    {product.status==="published"&&<p>Return the product to draft to upload or remove media.</p>}
  </div>;
}
export function Products({data}:{data:Workspace}) {
  const categories=data.categories??[];
  return <>
    <div className="ow-two"><Panel title="Create a category" description="Organize the catalog before adding products.">
      <Form action="category_create" section="products" submit="Create category"><Field name="name" label="Name"/><Field name="slug" label="URL slug" maxLength={100}/></Form>
    </Panel><Panel title="Manage categories">
      {categories.map(category=><details className="ow-record" key={str(category.id)}><summary>{str(category.name)}<Status value={category.is_active?"active":"inactive"}/></summary>
        <Form action="category_edit" section="products"><Hidden name="id" value={str(category.id)}/><Field name="name" label="Name" value={str(category.name)}/><Active value={category.is_active===true}/></Form>
      </details>)}{!categories.length&&<Empty message="Create your first category."/>}
    </Panel></div>
    <Panel title="Create product draft" description="Drafts remain private until the owner confirms the real product, price, media and availability.">
      <Form action="product_create" section="products" submit="Create draft"><ProductFields categories={categories}/></Form>
    </Panel>
    <Panel title="Import an AI-prepared draft" description="Paste a product manifest generated by your assistant. This never publishes a product or creates stock.">
      <Form action="product_import" section="products" submit="Import draft"><Category categories={categories}/><TextArea name="manifest" label="Product JSON" maxLength={12000} description="Required: name, slug. Optional: description, seo_title, seo_description, specifications (object of string values). Upload imagery after importing."/></Form>
    </Panel>
    <Panel title="Product catalog" description="Edit existing records, manage media and create variants.">
      {(data.rows??[]).map(product=><details className="ow-record" key={str(product.id)}>
        <summary>{str(product.name)} <Status value={str(product.status)}/></summary>
        <p className="ow-record-meta">/{str(product.slug)} · {rows(product.media).length} images</p>
        <Form action="product_edit" section="products"><Hidden name="id" value={str(product.id)}/><ProductFields row={product} categories={categories}/></Form>
        <MediaGallery product={product}/>
        <div className="ow-subpanel"><h3>New variant</h3><Form action="variant_create" section="products" submit="Add variant"><Hidden name="product_id" value={str(product.id)}/><Field name="name" label="Variant name"/><Field name="sku" label="Unique SKU" maxLength={64}/><Field name="price_pkr" label="Verified selling price (PKR)" type="number" min={0.01} step="0.01"/></Form></div>
        <div className="ow-subpanel"><h3>Publication</h3><Form action="product_status" section="products" submit="Update status" secondary><Hidden name="id" value={str(product.id)}/><label className="ow-field"><span>Product status</span><select name="status" defaultValue={str(product.status)}>{["draft","published","archived"].map(value=><option key={value}>{value}</option>)}</select></label><label className="ow-check"><input type="checkbox" name="verified" value="true"/>I have verified the actual product, materials, electrical details (if applicable), imagery, price and inventory.</label></Form></div>
      </details>)}
      {!data.rows?.length&&<Empty/>}
    </Panel>
  </>;
}
export function Inventory({data}:{data:Workspace}) {
  return <>
    <Panel title="Inventory and variants" description="Only enter confirmed physical stock. Each adjustment creates an auditable movement.">
      {(data.rows??[]).map(variant=><InventoryVariant key={str(variant.id)} variant={variant}/>)}
      {!data.rows?.length&&<Empty/>}
    </Panel>
    <Panel title="Recent stock movements"><div className="ow-table" tabIndex={0} role="region" aria-label="Inventory data table"><table><thead><tr><th scope="col">SKU</th><th scope="col">Change</th><th scope="col">Balance</th><th scope="col">Date</th></tr></thead><tbody>{(data.movements??[]).map(movement=><tr key={str(movement.id)}><td>{str(movement.sku)}</td><td>{num(movement.delta)>0?"+":""}{num(movement.delta)}</td><td>{num(movement.quantity_after)}</td><td>{str(movement.created_at).slice(0,10)}</td></tr>)}</tbody></table></div>{!data.movements?.length&&<Empty message="No stock movements."/>}</Panel>
  </>;
}
import { randomUUID } from "node:crypto";
function InventoryVariant({variant}:{variant:Row}) {
  return <details className="ow-record"><summary>{str(variant.product)} · {str(variant.sku)} <Status value={num(variant.quantity)+" in stock"}/></summary>
    <p>{formatPkr(num(variant.price_minor))}</p>
    <Form action="inventory_adjust" section="inventory" submit="Adjust stock"><Hidden name="id" value={str(variant.id)}/><Hidden name="movement_id" value={randomUUID()}/><Field name="delta" label="Quantity change (negative to remove)" type="number" step="1"/></Form>
    <Form action="variant_edit" section="inventory"><Hidden name="id" value={str(variant.id)}/><Field name="name" label="Variant name" value={str(variant.name)}/><Field name="price_pkr" label="Selling price (PKR)" type="number" value={num(variant.price_minor)/100} min={0.01} step="0.01"/><Active value={variant.is_active===true}/></Form>
  </details>;
}
