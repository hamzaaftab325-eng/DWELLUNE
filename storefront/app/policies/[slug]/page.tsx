import { notFound } from "next/navigation";
import { StorefrontShell } from "@/components/storefront/storefront-shell-server";
import { Container } from "@/components/ui/ui";
import { publicSettings } from "@/lib/public-settings";
import "./policy.css";
export const dynamic="force-dynamic";
const titles:Record<string,string>={privacy:"Privacy policy",terms:"Terms of service",shipping:"Shipping policy",returns:"Returns and refunds"};
export default async function PolicyPage({params}:{params:Promise<{slug:string}>}){
  const {slug}=await params,settings=await publicSettings();
  if(!Object.hasOwn(titles,slug)||!settings?.policies[slug])notFound();
  return <StorefrontShell><main id="main" className="public-policy"><Container><h1>{titles[slug]}</h1><p>{settings.policies[slug]}</p></Container></main></StorefrontShell>;
}
