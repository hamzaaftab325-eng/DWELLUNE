import "server-only";
import { isCheckoutEnabled } from "@/lib/checkout-config";
import { getSupabaseOrigin } from "@/lib/supabase-origin";
import type { Workspace, WorkspaceQuery } from "./workspace-contract";

const jwtShape = /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/;
type RpcName = "owner_email_test_reserve" | "owner_notification_summary" | "owner_settings_read" | "owner_settings_write" | "owner_analytics_report" | "owner_analytics_export" | "owner_promotion_directory" | "owner_promotion_save" | "owner_customer_directory" | "owner_customer_contact_save" | "owner_inventory_read" | "owner_inventory_apply" | "owner_inventory_configure" | "owner_order_export" | "owner_order_reconciliation" | "owner_order_ops_read" | "owner_order_ops_mutate" | "owner_order_bulk_confirm" | "owner_remove_or_replace_media" | "owner_delete_product" | "owner_product_cleanup" | "owner_product_studio" | "owner_product_mutation" | "owner_workspace" | "owner_catalog_action" | "owner_order_transition" | "owner_media_attach" | "owner_media_detach" | "owner_cloudinary_attach" | "get_catalog_media_delivery";
type Failure = "denied" | "invalid" | "unavailable";

export function ownerConnection(token: string | undefined) {
  if (!token || token.length > 3500 || !jwtShape.test(token)) return null;
  const origin = getSupabaseOrigin();
  const apiKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!origin || !apiKey || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(apiKey)) return null;
  return { origin, headers: { apikey: apiKey, Authorization: `Bearer ${token}` } };
}

export async function ownerRpc(token: string | undefined, rpc: RpcName, payload: object): Promise<{kind:"loaded";data:unknown}|{kind:Failure}> {
  if (!token || !jwtShape.test(token)) return { kind: "denied" };
  const connection = ownerConnection(token);
  if (!connection) return { kind: "unavailable" };
  try {
    const response = await fetch(new URL("/rest/v1/rpc/" + rpc, connection.origin), {
      method: "POST",
      headers: { ...connection.headers, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload), cache: "no-store", redirect: "manual",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { kind: response.status === 401 || response.status === 403 ? "denied" : response.status === 400 || response.status === 409 ? "invalid" : "unavailable" };
    }
    const body = await response.text();
    return { kind: "loaded", data: body ? JSON.parse(body) : null };
  } catch {
    return { kind: "unavailable" };
  }
}
export async function getWorkspace(token: string | undefined, params: WorkspaceQuery) {
  if(params.section==="analytics"&&params.report){const r=await ownerRpc(token,"owner_analytics_report",{p_start:params.report.start,p_end:params.report.end,p_grain:params.report.grain});if(r.kind!=="loaded")return r;if(!r.data||typeof r.data!=="object"||Array.isArray(r.data))return {kind:"unavailable"} as const;return {kind:"loaded",data:{analytics:r.data as Record<string,unknown>}} as const;}
  const primary = params.section==="settings" ? ownerRpc(token,"owner_settings_read",{}) : params.section==="discounts" ? ownerRpc(token,"owner_promotion_directory",{p_query:params.query,p_filter:params.filter,p_sort:params.sort,p_offset:params.offset}) : params.section==="customers" ? ownerRpc(token,"owner_customer_directory",{p_query:params.query,p_filter:params.filter,p_sort:params.sort,p_offset:params.offset}) : params.section==="inventory" ? ownerRpc(token,"owner_inventory_read",{p_query:params.query,p_filter:params.filter,p_sort:params.sort,p_offset:params.offset}) : ownerRpc(token, "owner_workspace", {
    p_section: params.section, p_days: params.days, p_offset: params.offset,
    p_query: params.query, p_filter: params.filter, p_sort: params.sort,
  });
  // These independent, owner-authorized summaries need not wait for the main
  // register response. Reconciliation is only requested on its own tab.
  const supplement=params.section==="settings"?ownerRpc(token,"owner_notification_summary",{}):
    params.section==="overview"&&params.report?ownerRpc(token,"owner_analytics_report",{p_start:params.report.start,p_end:params.report.end,p_grain:"day"}):
    params.section==="orders"&&params.tab==="reconciliation"?ownerRpc(token,"owner_order_reconciliation",{p_days:params.days}):Promise.resolve(null);
  const [result,extra]=await Promise.all([primary,supplement]);
  if (result.kind !== "loaded") return result;
  if (!result.data || typeof result.data !== "object" || Array.isArray(result.data)) return {kind:"unavailable"} as const;
  const data=result.data as Workspace;
  if(params.section==="settings"){
    data.checkout_enabled=isCheckoutEnabled();
    if(extra?.kind==="loaded"&&extra.data&&typeof extra.data==="object"&&!Array.isArray(extra.data))data.notification_summary=extra.data as Record<string,unknown>;
  }
  if(params.section==="discounts"){data.promotion_products=Array.isArray(data.products)?data.products:[];delete data.products;}
  if(params.section==="overview"&&extra?.kind==="loaded"&&extra.data&&typeof extra.data==="object"&&!Array.isArray(extra.data))data.analytics=extra.data as Record<string,unknown>;
  if(params.section==="orders"&&params.tab==="reconciliation"&&extra?.kind==="loaded"&&extra.data&&typeof extra.data==="object"&&!Array.isArray(extra.data))data.reconciliation=extra.data as Record<string,unknown>;
  return {kind:"loaded",data} as const;
}
export async function checkOwner(token: string | undefined) {
  return ownerRpc(token, "owner_workspace", { p_section: "settings" });
}
export const ownerPrivateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
export const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const mediaPathPattern = /^[a-z0-9][a-z0-9_-]{0,79}\/[a-z0-9][a-z0-9_-]{0,119}\.(webp|png|jpe?g)$/;
