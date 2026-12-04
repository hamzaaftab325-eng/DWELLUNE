import type { Section } from "@/app/owner/workspace-contract";

export const navigation: { label: string; items: { section: Section; label: string; description: string }[] }[] = [
  {label:"Workspace",items:[{section:"overview",label:"Overview",description:"Store performance and priorities"},{section:"analytics",label:"Analytics",description:"Sales, products, customers and finance"}]},
  {label:"Commerce",items:[
    {section:"products",label:"Products",description:"Catalog, categories and product media"},
    {section:"inventory",label:"Inventory",description:"Variants, prices and physical stock"},
    {section:"orders",label:"Orders",description:"Fulfillment and COD payments"},
    {section:"customers",label:"Customers",description:"Customer history and private notes"},
    {section:"discounts",label:"Discounts",description:"Coupons, automatic offers and schedules"},
    {section:"delivery",label:"Delivery",description:"Delivery cities and shipping fees"},
  ]},
  {label:"Administration",items:[{section:"settings",label:"Settings",description:"Store preferences and operational settings"}]},
];
export const navigationItems = navigation.flatMap(group=>group.items);
export function sectionHref(section:Section) { return "/owner?section="+section; }
