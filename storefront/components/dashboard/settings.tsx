import Link from "next/link";
import { asText, type Workspace } from "@/app/owner/workspace-contract";
import { Panel, TextArea, Field, Hidden } from "./primitives";
import { eventLabels,notificationTemplate,sampleNotificationSummary } from "@/lib/notification-template";
import { profileFields, policyFields, notificationEvents } from "@/app/owner/settings-contract";
import type { ReactNode } from "react";

const groups = [
  { id: "store", label: "Store & region" },
  { id: "profile", label: "Business profile" },
  { id: "commerce", label: "Commerce" },
  { id: "order-rules", label: "Orders, tax & returns" },
  { id: "preferences", label: "Owner preferences" },
  { id: "policies", label: "Policy drafts" },
  { id: "notifications", label: "Notifications & email" },
  { id: "audit", label: "Change history" },
  { id: "security", label: "Account & security" },
  { id: "integrations", label: "Integrations & recovery" },
] as const;

function Fact({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function SettingsForm({group,revision,submit,children}:{group:string;revision:number;submit:string;children:ReactNode}) {
  return <form action="/owner/settings-action" method="post" className="ow-form">
    <Hidden name="group" value={group}/><Hidden name="revision" value={String(revision)}/>
    {children}<div className="ow-form-action"><button type="submit" className="ow-primary">{submit}</button></div>
  </form>;
}

export function Settings({ data }: { data: Workspace }) {
  const revision=typeof data.revision==="number"&&Number.isSafeInteger(data.revision)&&data.revision>=0 ? data.revision : null;
  const validThreshold = typeof data.threshold === "number" && Number.isInteger(data.threshold) && data.threshold >= 0 && data.threshold <= 10000;
  const preferencesLoaded = revision!==null && validThreshold && typeof data.fulfillment_note === "string";
  const coverage = typeof data.delivery_cities === "number" && Number.isSafeInteger(data.delivery_cities) && data.delivery_cities >= 0 ? String(data.delivery_cities) : "Unavailable";
  const checkout = data.checkout_enabled === true ? "Enabled by deployment" : data.checkout_enabled === false ? "Disabled by deployment" : "Unavailable";

  return <div className="st-workspace">
    <nav className="st-index" aria-label="Settings sections">
      <p className="ow-eyebrow">Configuration</p>
      {groups.map(group => <a key={group.id} href={`#settings-${group.id}`}>{group.label}<span aria-hidden="true">›</span></a>)}
    </nav>
    <div className="st-panels">
      <div id="settings-store" className="st-anchor">
        <Panel title="Store & region" description="The current market and reporting conventions for Dwellune.">
          <dl className="st-facts">
            <Fact label="Store" value="Dwellune" />
            <Fact label="Market" value="Pakistan" />
            <Fact label="Currency" value="PKR — Pakistani rupee" />
            <Fact label="Reporting timezone" value="Asia/Karachi" />
          </dl>
          <p className="st-note">These are existing storefront conventions, not editable currency or market settings.</p>
        </Panel>
      </div>
      <div id="settings-profile" className="st-anchor">
        <Panel title="Business profile" description="Private business information drafts. Saving does not change the public storefront.">
          {revision!==null&&data.profile ? <SettingsForm group="profile" revision={revision} submit="Save profile draft">
            {profileFields.map(([key,label,limit])=>key==="description"||key==="business_address"?
              <TextArea key={key} name={key} label={label} value={asText(data.profile?.[key])} maxLength={limit}/>:
              <Field key={key} name={key} label={label} value={asText(data.profile?.[key])} required={false} maxLength={limit}/>)}
          </SettingsForm>:<p role="status">Profile unavailable. Refresh before editing.</p>}
          {revision!==null&&data.profile&&<><p className="st-note">Publish the saved customer-facing details to the storefront. Business address remains private.</p><SettingsForm group="publish_profile" revision={revision} submit="Publish saved profile"><p>Published name: {asText(data.published_profile?.business_name)||"Dwellune"}</p></SettingsForm></>}
        </Panel>
      </div>
      <div id="settings-commerce" className="st-anchor">
        <Panel title="Commerce" description="Review operational controls and open the existing management workspaces.">
          <dl className="st-facts">
            <Fact label="Payment method" value="Cash on delivery" />
            <Fact label="Active delivery cities" value={coverage} />
            <Fact label="Checkout deployment gate" value={checkout} />
          </dl>
          <p className="st-note">An enabled deployment gate alone does not establish delivery coverage, stock availability or launch readiness.</p>
          {revision!==null&&data.commerce_settings&&<SettingsForm group="commerce" revision={revision} submit="Save commerce controls">
            {([["checkout_allowed","Allow checkout"],["cod_allowed","Cash on delivery available"],["maintenance_mode","Suspend new checkout"]] as const).map(([key,label])=><label key={key} className="ow-field"><span>{label}</span><select name={key} defaultValue={String(data.commerce_settings?.[key]===true)}><option value="true">Yes</option><option value="false">No</option></select></label>)}
            <label className="ow-field"><span>Free-shipping threshold (PKR)</span><input name="free_shipping_minor" type="number" min={1} max={10000000} step={1} defaultValue={typeof data.commerce_settings.free_shipping_minor==="number"?data.commerce_settings.free_shipping_minor/100:""}/><small>Leave blank to disable. Applies after merchandise discounts; does not open the deployment gate.</small></label>
          </SettingsForm>}
          <div className="st-links">
            <Link prefetch={false} href="/owner?section=delivery"><strong>Delivery</strong><small>Service areas and fees</small><span aria-hidden="true">›</span></Link>
            <Link prefetch={false} href="/owner?section=inventory"><strong>Inventory</strong><small>Stock and availability</small><span aria-hidden="true">›</span></Link>
            <Link prefetch={false} href="/owner?section=discounts"><strong>Discounts</strong><small>Offers and schedules</small><span aria-hidden="true">›</span></Link>
            <Link prefetch={false} href="/owner?section=orders"><strong>Orders</strong><small>Fulfillment and COD</small><span aria-hidden="true">›</span></Link>
          </div>
        </Panel>
      </div>
      <div id="settings-order-rules" className="st-anchor">
        <Panel title="Orders, tax & returns" description="New orders only. Existing orders retain their original amounts and saved rules. No refunds are issued automatically.">
          {revision!==null&&data.order_settings?<SettingsForm group="order_rules" revision={revision} submit="Save future order rules">
            {([["auto_confirm_orders","Automatically confirm new COD orders"],["cancel_confirmed_orders","Allow cancelling confirmed orders"],["returns_allowed","Allow verified returns"]] as const).map(([key,label])=><label key={key} className="ow-field"><span>{label}</span><select name={key} defaultValue={String(data.order_settings?.[key]===true)}><option value="true">Yes</option><option value="false">No</option></select></label>)}
            <label className="ow-field"><span>Return window (days from recorded delivery)</span><input name="return_window_days" type="number" min={1} max={365} defaultValue={typeof data.order_settings.return_window_days==="number"?data.order_settings.return_window_days:""}/><small>Blank retains manual eligibility review without an automatic deadline.</small></label>
            <label className="ow-field"><span>Approved tax already included in merchandise prices (%)</span><input name="inclusive_tax_bps" type="number" min={0} max={100} step="0.01" defaultValue={typeof data.order_settings.inclusive_tax_bps==="number"?data.order_settings.inclusive_tax_bps/100:""}/><small>Leave blank until approved. Tax is included in net merchandise prices; delivery is excluded. This does not increase the total or certify a tax invoice.</small></label>
          </SettingsForm>:<p role="status">Order rules unavailable.</p>}
        </Panel>
      </div>
      <div id="settings-preferences" className="st-anchor">
        <Panel title="Owner preferences" description="Private settings for the existing owner workspace.">
          {preferencesLoaded && revision!==null ? <SettingsForm group="preferences" revision={revision} submit="Save preferences">
            <label className="ow-field"><span>Low-stock threshold (units)</span><input name="threshold" type="number" min={0} max={10000} step={1} defaultValue={data.threshold} required/><small>Whole units, from 0 to 10,000.</small></label>
            <TextArea name="fulfillment_note" label="Internal fulfillment instructions" value={asText(data.fulfillment_note)} maxLength={2000} description="Private owner instructions; not a public shipping promise." />
          </SettingsForm> : <p role="status" className="ow-empty">Preferences could not be loaded. Refresh before making changes.</p>}
        </Panel>
      </div>
      <div id="settings-policies" className="st-anchor">
        <Panel title="Policy drafts" description="Prepare each policy separately. No draft is published automatically.">
          {revision!==null&&data.policies ? policyFields.map(([key,label])=><details key={key} className="ow-record">
            <summary>{label}</summary><SettingsForm group={key} revision={revision} submit="Save draft">
              <TextArea name="body" label={label} value={asText(data.policies?.[key])} maxLength={8000}/>
            </SettingsForm><details><summary>Preview saved draft</summary><p className="st-policy-copy">{asText(data.policies?.[key])||"No draft saved."}</p></details>
            <p className="st-note">{asText(data.published_policies?.[key])?"Published version available. Editing does not replace it.":"Not published."}</p>
            {asText(data.policies?.[key]).trim()&&<SettingsForm group="publish_policy" revision={revision} submit="Publish saved policy"><Hidden name="policy" value={key}/></SettingsForm>}
            </details>):<p role="status">Policy drafts unavailable.</p>}
        </Panel>
      </div>
      <div id="settings-notifications" className="st-anchor">
        <Panel title="Notifications & email" description="Event-based order updates. Sending requires separate deployment activation and a verified sender.">
          {revision!==null&&data.notification_settings?<><SettingsForm group="notifications" revision={revision} submit="Save notification preferences">
            {notificationEvents.map(key=><label key={key} className="ow-field"><span>{eventLabels[key]}</span><select name={key} defaultValue={String((data.notification_settings?.events as Record<string,unknown>|undefined)?.[key]===true)}><option value="true">Enabled</option><option value="false">Disabled</option></select></label>)}
            <Field name="sender_name" label="Sender display name" value={asText(data.notification_settings.sender_name)} maxLength={100}/>
            <Field name="sender_email" label="Verified sender email" value={asText(data.notification_settings.sender_email)} maxLength={254} required={false}/>
            <Field name="reply_to" label="Reply-to email" value={asText(data.notification_settings.reply_to)} maxLength={254} required={false}/>
            <TextArea name="email_footer" label="Transactional email footer" value={asText(data.notification_settings.email_footer)} maxLength={500}/>
          </SettingsForm>
          <dl className="st-facts"><Fact label="Pending / sending" value={String(data.notification_summary?.pending??"Unavailable")}/><Fact label="Provider accepted" value={String(data.notification_summary?.accepted??"Unavailable")}/><Fact label="Failed" value={String(data.notification_summary?.failed??"Unavailable")}/></dl>
          {notificationEvents.map(event=>{const preview=notificationTemplate(event,"TEST-ONLY",125000,asText(data.notification_settings?.email_footer),asText(data.notification_settings?.sender_name)||"Dwellune",sampleNotificationSummary);return <details key={event} className="ow-record"><summary>{eventLabels[event]} template</summary><p><strong>{preview.subject}</strong></p><p className="st-policy-copy">{preview.text}</p><SettingsForm group="test_email" revision={revision} submit="Send to designated test inbox"><Hidden name="event" value={event}/></SettingsForm></details>})}</>:<p role="status">Notification settings unavailable.</p>}
        </Panel>
      </div>
      <div id="settings-audit" className="st-anchor">
        <Panel title="Change history" description="Latest 20 settings revisions; private to the owner.">
          {data.settings_events?.length ? <ul className="ow-list st-history">{data.settings_events.map(event=><li key={asText(String(event.revision))}>
            <div><strong>Revision {String(event.revision)}</strong><small>{Array.isArray(event.changed_fields)?event.changed_fields.filter(field=>typeof field==="string").map(field=>field.replaceAll("_"," ")).join(", "):"Settings changed"}</small></div>
            <time dateTime={asText(event.changed_at)}>{new Date(asText(event.changed_at)).toLocaleString("en-PK",{timeZone:"Asia/Karachi"})}</time>
          </li>)}</ul>:<p role="status">{Array.isArray(data.settings_events)?"No recorded changes.":"History unavailable."}</p>}
        </Panel>
      </div>
      <div id="settings-integrations" className="st-anchor"><Panel title="Integrations & recovery" description="Run read-only, timestamped service checks."><Link className="ow-secondary" href="/owner/integrations" prefetch={false}>Check provider health</Link></Panel></div>
      <div id="settings-security" className="st-anchor">
        <Panel title="Account & security" description="Review the existing owner session controls.">
          <dl className="st-facts"><Fact label="Access" value="Owner workspace"/><Fact label="Session" value="Automatic renewal supported"/></dl>
          <p className="st-note">Sign out when you finish using a shared device. Manage your owner credentials and verified authenticators on the account security page.</p>
          <Link href="/owner/account" className="ow-secondary" prefetch={false}>Manage owner account and security</Link>
          <form action="/owner/session" method="post" className="st-signout"><input type="hidden" name="action" value="sign-out"/><button className="ow-secondary" type="submit">Sign out</button></form>
        </Panel>
      </div>
    </div>
  </div>;
}
