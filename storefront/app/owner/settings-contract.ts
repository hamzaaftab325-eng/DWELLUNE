export const profileFields = [["business_name","Business name",120],["description","Description",1000],["support_email","Support email",254],["support_phone","Support phone (international format)",20],["whatsapp","WhatsApp (international format)",20],["business_address","Business address",500],["business_hours","Operating hours",250]] as const;
export const notificationEvents = ["placed","confirmed","shipped","delivered","cancelled"] as const;
export const policyFields = [["privacy","Privacy policy"],["terms","Terms of service"],["shipping","Shipping policy"],["returns","Returns and refunds"]] as const;
export function settingsPayload(form: URLSearchParams) {
  const group = form.get("group"), rawRevision = form.get("revision");
  if (!group || !rawRevision || !/^\d{1,10}$/.test(rawRevision)) return null;
  const revision = Number(rawRevision);
  if (!Number.isSafeInteger(revision) || revision > 2147483647) return null;
  const entries = [...form.keys()];
  if (new Set(entries).size !== entries.length) return null;
  const expected = group === "profile" ? profileFields.map(field => field[0]) :
    group === "preferences" ? ["threshold", "fulfillment_note"] :
    group === "test_email" ? ["event"] :
    group === "notifications" ? [...notificationEvents,"sender_name","sender_email","reply_to","email_footer"] :
    group === "order_rules" ? ["auto_confirm_orders","cancel_confirmed_orders","returns_allowed","return_window_days","inclusive_tax_bps"] :
    group === "commerce" ? ["checkout_allowed","cod_allowed","maintenance_mode","free_shipping_minor"] :
    group === "publish_profile" ? [] : group === "publish_policy" ? ["policy"] :
    policyFields.some(field => field[0] === group) ? ["body"] : null;
  if (!expected || entries.length !== expected.length + 2 || entries.some(key => !["group", "revision", ...expected].includes(key))) return null;
  const values: Record<string, string | number | boolean | null | Record<string,boolean>> = {};
  if (group === "profile") {
    for (const [key, , limit] of profileFields) {
      const value = form.get(key)?.trim();
      if (value === undefined || value.length > limit) return null;
      if (key === "support_email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return null;
      if ((key === "support_phone" || key === "whatsapp") && value && !/^\+[1-9]\d{7,14}$/.test(value)) return null;
      values[key] = value;
    }
  } else if (group === "commerce") {
    for(const key of ["checkout_allowed","cod_allowed","maintenance_mode"]) {
      const value=form.get(key); if(value!=="true"&&value!=="false")return null;
      values[key]=value==="true";
    }
    const value=form.get("free_shipping_minor");
    if(value===null||value!==""&&(!/^\d{1,8}$/.test(value)||Number(value)<1||Number(value)>10000000))return null;
    values.free_shipping_minor=value===""?null:Number(value)*100;
  } else if (group === "test_email") {
    const event=form.get("event");if(!notificationEvents.some(key=>key===event)||event===null)return null;
    values.event=event;
  } else if (group === "notifications") {
    const events:Record<string,boolean>={};
    for(const key of notificationEvents){const value=form.get(key);if(value!=="true"&&value!=="false")return null;events[key]=value==="true";}
    values.events=events;
    for(const [key,limit] of [["sender_name",100],["sender_email",254],["reply_to",254],["email_footer",500]] as const){
      const value=form.get(key)?.trim();
      if(value===undefined||value.length>limit)return null;
      if(key==="sender_name"&&(!value||([...value].some(char=>char.charCodeAt(0)<32||char.charCodeAt(0)===127)||/[<>]/.test(value))))return null;
      if((key==="sender_email"||key==="reply_to")&&value&&!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value))return null;
      values[key]=value;
    }
  } else if (group === "order_rules") {
    for(const key of ["auto_confirm_orders","cancel_confirmed_orders","returns_allowed"]) {
      const value=form.get(key);if(value!=="true"&&value!=="false")return null;
      values[key]=value==="true";
    }
    const days=form.get("return_window_days"),tax=form.get("inclusive_tax_bps");
    if(days===null||tax===null||days!==""&&(!/^\d{1,3}$/.test(days)||Number(days)<1||Number(days)>365)
      ||tax!==""&&(!/^\d{1,3}(?:\.\d{1,2})?$/.test(tax)||Number(tax)>100))return null;
    values.return_window_days=days===""?null:Number(days);
    values.inclusive_tax_bps=tax===""?null:Math.round(Number(tax)*100);
  } else if (group === "publish_profile") {
    // An explicit publish action copies the already-saved draft.
  } else if (group === "publish_policy") {
    const key=form.get("policy"); if(!policyFields.some(field=>field[0]===key)||key===null)return null;
    values.policy=key;
  } else if (group === "preferences") {
    const threshold = form.get("threshold"), note = form.get("fulfillment_note");
    if (threshold === null || !/^\d{1,5}$/.test(threshold) || Number(threshold)>10000 || note===null || note.length>2000) return null;
    values.threshold = Number(threshold); values.fulfillment_note = note;
  } else {
    const body=form.get("body");
    if(body===null || body.length>8000)return null;
    values.body=body;
  }
  return { p_revision:revision,p_group:group,p_values:values };
}
