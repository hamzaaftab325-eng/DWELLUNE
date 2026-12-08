export const sections = ["overview", "analytics", "products", "inventory", "orders", "customers", "discounts", "delivery", "settings"] as const;
export type Section = typeof sections[number];
export type Row = Record<string, unknown>;
export type Workspace = {
  analytics?: Row;
  rows?: Row[];
  reconciliation?: Row;
  summary?: Row;
  counts?: Record<string,number>;
  total?: number;
  categories?: Row[];
  promotion_products?: Row[];
  start_default?:string;
  movements?: Row[];
  daily?: { day: string; orders: number; paid: number }[];
  orders?: number;
  paid?: number;
  products?: number;
  low_stock?: number;
  pending?: number;
  customers?: number;
  delivery_cities?: number;
  checkout_enabled?: boolean;
  revision?: number;
  profile?: Row;
  published_profile?: Row;
  published_policies?: Row;
  commerce_settings?: Row;
  order_settings?: Row;
  notification_settings?: Row;
  notification_summary?: Row;
  policies?: Row;
  settings_events?: Row[];
  registered_total?: number;
  threshold?: number;
  fulfillment_note?: string;
};
export const filters: Record<Section, readonly string[]> = {
  overview: ["all"],
  analytics: ["all"],
  products: ["all", "draft", "published", "archived"],
  inventory: ["all", "low", "out", "reserved", "inactive", "unconfigured", "missing_cost"],
  orders: ["all", "placed", "confirmed", "shipped", "delivered", "cancelled", "returned", "paid", "unpaid"],
  customers: ["all", "open", "completed"],
  discounts: ["all", "active", "scheduled", "expired", "disabled", "exhausted"],
  delivery: ["all", "active", "inactive"],
  settings: ["all"],
};
export function getSection(value: unknown): Section {
  return sections.find(section => section === value) ?? "overview";
}
export function asText(value: unknown) {
  return typeof value === "string" ? value : "";
}
export function asNumber(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : 0;
}
export function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter((item): item is Row => item !== null && typeof item === "object" && !Array.isArray(item)) : [];
}
export function filterFor(section: Section, value: unknown) {
  return filters[section].find(filter => filter === value) ?? "all";
}
export function sortFor(value: unknown) {
  return value === "asc" || value === "desc" ? value : "default";
}
export type WorkspaceQuery = {
  tab?: "movements" | "reconciliation";
  section: Section;
  report?: {start:string;end:string;grain:"day"|"week"|"month";view:"overview"|"sales"|"products"|"customers"|"finance";preset:string;invalidRange?:boolean};
  days: number;
  offset: number;
  query: string;
  filter: string;
  sort: string;
};

// Registers share the database's fixed 50-record page size.
export const workspacePageSize = 50;
export function canonicalWorkspaceOffset(offset:number,total?:number){
  const requested=Number.isSafeInteger(offset)&&offset>=0&&offset<=1000000?Math.floor(offset/workspacePageSize)*workspacePageSize:0;
  return typeof total==="number"&&Number.isSafeInteger(total)&&total>=0?Math.min(requested,Math.floor(Math.max(0,total-1)/workspacePageSize)*workspacePageSize):requested;
}
