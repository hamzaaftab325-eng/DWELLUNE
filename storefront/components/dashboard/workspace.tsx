import Link from "next/link";
import { type Workspace, type WorkspaceQuery, type Section } from "@/app/owner/workspace-contract";
import { Inventory } from "./catalog-panels";
import { ProductStudio } from "./product-studio";
import { Delivery, Settings } from "./operations-panels";
import { Customers } from "./customers";
import { Discounts } from "./discounts";
import { Orders, OrderDetail } from "./orders";
import { DashboardShell } from "./shell";
import { Overview } from "./overview";
import { Analytics } from "./analytics";
import { SearchControls, workspaceHref } from "./register-controls";

const labels:Record<Section,string>={overview:"Overview",analytics:"Analytics",products:"Products",inventory:"Inventory",orders:"Orders",customers:"Customers",discounts:"Discounts",delivery:"Delivery",settings:"Settings"};
const descriptions:Record<Section,string>={overview:"Your sales, catalog and daily store operations.",analytics:"Sales, stock and cash performance.",products:"Curate and manage the product collection.",inventory:"Stock, adjustments and availability.",orders:"Manage orders and fulfillment.",customers:"Contacts and order history.",discounts:"Create and manage store offers.",delivery:"Manage service areas and delivery fees.",settings:"Control your private operational preferences."};

const messages:Record<string,string>={email_test_already:"This test has already been reserved for today. Verify the designated inbox; uncertain delivery is not resent.",email_test_config:"Test delivery is not configured. A verified sender and designated test inbox are required.",email_test_accepted:"The email provider accepted the test message. Check the designated inbox to confirm delivery.",email_test_failed:"The provider did not confirm acceptance of the test message.",settings_conflict:"Settings changed in another session. Review the latest values before saving again.",promotion_invalid:"Promotion could not be saved. Check the fields, unique code, dates and eligibility; refresh before retrying.",contact_conflict:"Contact changed or details are invalid. Refresh and review before saving again.",deleted:"Product and associated images deleted.",deleted_pending:"Product deleted. Storage cleanup remains pending. Open Storage maintenance to retry.",saved:"Changes saved.",invalid:"Update rejected. Check the fields and publication requirements.",denied:"Your owner session expired or access was denied. Sign in again.",unavailable:"The update could not be confirmed. Refresh the workspace before retrying.",upload_failed:"Image upload failed. Check the file and retry.",media_config:"Cloudinary is not configured on this deployment. Ask the owner to configure its server credentials.",media_pending:"The image upload may have succeeded, but attachment could not be confirmed. Check the gallery before retrying.",media_unlinked:"The image was unlinked, but storage cleanup could not be confirmed."};
export function OwnerWorkspace({data,params,result,productView,orderView,documentMode}:{data:Workspace;params:WorkspaceQuery;result?:string;productView?:string;orderView?:string;documentMode?:"invoice"|"packing"}) {
  const {section,offset}=params;
  const motionKey=section==="products"||section==="orders"||section==="inventory"||section==="customers"||section==="discounts"||section==="analytics"?JSON.stringify([section,params.tab,productView,orderView,params.query,params.filter,params.sort,params.offset,params.days,params.report,result]):undefined;
  if(section==="products")return <DashboardShell section={section} motionKey={documentMode?undefined:motionKey}>{result&&Object.hasOwn(messages,result)&&<p role="status" className="ow-notice" data-success={result==="saved"||result==="deleted"}>{messages[result]}</p>}<ProductStudio data={data} params={params} view={productView}/></DashboardShell>;
  return <DashboardShell section={section} motionKey={documentMode?undefined:motionKey}>{orderView===undefined&&section!=="analytics"&&<header className="ow-heading ar-heading"><div><p className="ow-eyebrow">{section==="overview"?"Commerce / Analytics":"Commerce workspace"}</p><h1>{labels[section]}</h1><p>{descriptions[section]}</p></div></header>}
      {result&&Object.hasOwn(messages,result)&&<p role="status" className="ow-notice" data-success={result==="saved"||result==="deleted"}>{messages[result]}</p>}
      {orderView===undefined&&section!=="orders"&&section!=="inventory"&&section!=="customers"&&section!=="discounts"&&section!=="analytics"&&<SearchControls params={params}/>}
      {section==="overview"?<Overview data={data} params={params}/>:section==="analytics"?<Analytics data={data} params={params}/>:section==="inventory"?<Inventory data={data} params={params}/>:section==="orders"?(orderView===undefined?<Orders data={data} params={params}/>:<OrderDetail data={data} documentMode={documentMode}/>):section==="customers"?<Customers data={data} params={params}/>:section==="discounts"?<Discounts data={data} params={params}/>:section==="delivery"?<Delivery data={data}/>:<Settings data={data}/>}
      {typeof data.total==="number"&&!params.tab&&<nav className="ow-pagination" aria-label="Pagination"><span>{data.total} records{data.total>0?` · ${offset+1}–${Math.min(offset+50,data.total)}`:""}</span>{offset>0&&<Link href={workspaceHref(params,{offset:Math.max(0,offset-50)})}>Previous</Link>}{offset+50<data.total&&<Link href={workspaceHref(params,{offset:offset+50})}>Next</Link>}</nav>}
    </DashboardShell>;
}
