import "server-only";
import type {ComponentProps} from "react";
import {publicSettings} from "@/lib/public-settings";
import {StorefrontShell as Shell} from "./storefront-shell";
export async function StorefrontShell(props:Omit<ComponentProps<typeof Shell>,"settings">){
  return <Shell {...props} settings={await publicSettings()}/>;
}
