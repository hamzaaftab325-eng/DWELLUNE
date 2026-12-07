import "server-only";
import { getSupabaseOrigin } from "./supabase-origin";
import { cache } from "react";
type PublicSettings={profile:Record<string,string>;policies:Record<string,string>;ordering_allowed:boolean};
function textRecord(value:unknown):Record<string,string>{
  if(!value||typeof value!=="object"||Array.isArray(value))return {};
  return Object.fromEntries(Object.entries(value).filter((entry):entry is [string,string]=>typeof entry[1]==="string"));
}
export const publicSettings=cache(async ():Promise<PublicSettings|null>=>{
  const origin=getSupabaseOrigin(),key=process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if(!origin||!key||!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key))return null;
  try{
    const r=await fetch(new URL("/rest/v1/store_public_settings?select=profile,policies,ordering_allowed&singleton=eq.true",origin),{headers:{apikey:key,Accept:"application/json"},cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(5000)});
    if(!r.ok)return null;
    const rows:unknown=await r.json();
    if(!Array.isArray(rows)||rows.length!==1||typeof rows[0]?.ordering_allowed!=="boolean")return null;
    return {profile:textRecord(rows[0].profile),policies:textRecord(rows[0].policies),ordering_allowed:rows[0].ordering_allowed};
  }catch{return null;}
});
