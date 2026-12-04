import {NextRequest,NextResponse} from "next/server";
import {isSameOriginPost} from "@/lib/request-origin";
import {sessionCookie} from "../owner-session";
import {checkOwner,ownerRpc,ownerPrivateHeaders as headers,uuidPattern} from "../workspace-server";
import {cleanProductMedia} from "../product-cleanup";
import {getProductStudio,verifyPublication} from "../product-studio-server";

const actions=new Set(["save","cleanup_media","delete","duplicate","status","bulk_archive","validate","variant","media_alt","reorder"]);
const response=(body:object,status=200)=>NextResponse.json(body,{status,headers});
function record(value:unknown):Record<string,unknown>|null{return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;}
function text(value:unknown){return typeof value==="string"?value.trim():"";}
function minor(value:unknown,optional=false){
 if(optional&&(value===null||value===undefined||value===""))return null;
 if(typeof value!=="string"||!/^\d{1,8}(?:\.\d{1,2})?$/.test(value))throw Error("Enter a valid PKR amount.");
 const [whole,fraction=""]=value.split(".");
 const amount=Number(whole)*100+Number(fraction.padEnd(2,"0"));
 if(!Number.isSafeInteger(amount)||amount<=0||amount>2147483647)throw Error("Enter a positive price within the supported range.");
 return amount;
}
async function read(request:Request){
 if(!request.body||request.headers.get("content-type")?.split(";")[0]!=="application/json")return null;
 const reader=request.body.getReader();let size=0,body="";const decoder=new TextDecoder("utf-8",{fatal:true});
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32000){await reader.cancel();return null;}body+=decoder.decode(value,{stream:true});}return record(JSON.parse(body+decoder.decode()));}catch{return null;}finally{reader.releaseLock();}
}
export async function POST(request:NextRequest){
 if(!isSameOriginPost(request))return response({message:"Request origin rejected."},403);
 const token=request.cookies.get(sessionCookie)?.value;
 const access=await checkOwner(token);
 if(access.kind!=="loaded")return response({message:"Sign in again to continue."},access.kind==="denied"?403:503);
 const body=await read(request),action=text(body?.action),data=record(body?.data);
 if(!body||!actions.has(action)||!data)return response({message:"Invalid product request."},400);
 try{
  if(action==="cleanup_media"){
   const pending=await cleanProductMedia(token);
   return response({message:pending===null?"Storage cleanup could not be confirmed. Retry later.":pending===0?"No pending image cleanup.":pending+" images still pending. Retry cleanup."});
  }
  if(action==="delete"){
   if(!uuidPattern.test(text(data.id))||!text(data.confirmation))throw Error("Confirm the product to delete.");
   const deletion=await ownerRpc(token,"owner_delete_product",{p_id:text(data.id),p_confirmation:text(data.confirmation)});
   if(deletion.kind!=="loaded")return response({message:"Deletion rejected. Unpublish first; archive products with stock, sales or inventory history."},deletion.kind==="denied"?403:deletion.kind==="unavailable"?503:422);
   const pending=await cleanProductMedia(token);
   return response({cleanupPending:pending!==0,message:pending===0?"Product and associated images deleted.":pending===null?"Product deleted. Storage cleanup could not be confirmed; retry from the catalog.":"Product deleted. "+pending+" images remain in the cleanup queue; retry from the catalog."});
  }
  if(action==="save"){
   const name=text(data.name),slug=text(data.slug),category=text(data.category_id),specs=record(data.specifications);
   if(!name||name.length>200||!slug||slug.length>100||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(slug)||!uuidPattern.test(category)||!specs||Object.entries(specs).length>40||Object.entries(specs).some(([key,value])=>!key.trim()||key.length>100||typeof value!=="string"||!value.trim()||value.length>500))throw Error("Check title, category, URL handle and specifications.");
   if(text(data.description).length>5000||text(data.seo_title).length>120||text(data.seo_description).length>320)throw Error("Product text exceeds the supported length.");
  }
  if(action==="save"&&text(data.id)){
   const id=text(data.id);
   if(!uuidPattern.test(id))throw Error("Product not found.");
   const result=await getProductStudio(token,{section:"products",days:30,offset:0,query:"",filter:"all",sort:"default"},id);
   if(result.kind!=="loaded"||!result.data.rows?.[0])throw Error("Product could not be loaded.");
   const current=result.data.rows[0];
   if(current.status==="published"){
    if(data.revision!==current.revision)return response({message:"This product changed in another session. Reload before saving."},409);
    if(data.slug!==current.slug)throw Error("Keep the published URL handle unchanged.");
    const issues=await verifyPublication(token,{...current,name:data.name,description:data.description,seo_title:data.seo_title,seo_description:data.seo_description,category_active:(result.data.categories??[]).some(c=>c.id===data.category_id&&c.is_active===true)});
    if(issues.length)return response({message:"Live changes could not be applied.",issues},422);
   }
  }
  if(action==="variant"){
   data.price_minor=minor(data.price_pkr);
   data.compare_at_minor=minor(data.compare_at_pkr,true);
   if(typeof data.compare_at_minor==="number"&&typeof data.price_minor==="number"&&data.compare_at_minor<=data.price_minor)throw Error("Compare-at price must exceed selling price.");
   if(!text(data.name)||!(/^[A-Z0-9][A-Z0-9_-]{0,63}$/).test(text(data.sku)))throw Error("Enter a variant name and a unique uppercase SKU.");
   if((!data.id||data.stock!==null&&data.stock!==undefined)&&(!/^\d{1,7}$/.test(text(data.stock))||Number(data.stock)>1000000||data.verified!==true))throw Error("Confirm the actual initial quantity, including zero if out of stock.");
  }
  if(action==="validate"||action==="status"&&data.status==="published"){
   if(action!=="validate"&&data.verified!==true)throw Error("Confirm product facts, imagery, price and stock before publishing.");
   const id=text(data.id);
   if(!uuidPattern.test(id))throw Error("Product not found.");
   const product=await getProductStudio(token,{section:"products",days:30,offset:0,query:"",filter:"all",sort:"default"},id);
   if(product.kind!=="loaded"||!product.data.rows?.[0])throw Error("Product could not be loaded.");
   const issues=await verifyPublication(token,product.data.rows[0]);
   if(issues.length)return response({message:"Publication requirements are incomplete.",issues},422);
   if(action==="validate")return response({message:"Saved product fields and image delivery passed. Confirm the actual product facts before publishing."});
  }
  const result=await ownerRpc(token,"owner_product_mutation",{p_action:action,p_data:data});
  if(result.kind!=="loaded"){
   const message=result.kind==="denied"?"Your owner session expired. Sign in again.":result.kind==="unavailable"?"The update could not be confirmed. Refresh before retrying.":action==="save"?"Save rejected. Check the required fields and category, or reload if another edit changed this product.":action==="variant"?"Variant rejected. Check SKU uniqueness, prices and revision, and keep an active configured variant on published products.":action==="status"?"Publication rejected. Review the saved product and its requirements.":"The change was rejected. Refresh and check the record.";
   return response({message},result.kind==="denied"?403:result.kind==="unavailable"?503:422);
  }
  return response({message:"Changes saved.",...record(result.data)});
 }catch(error){return response({message:error instanceof Error?error.message:"Invalid product fields."},422);}
}
