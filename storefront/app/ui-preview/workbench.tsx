"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Dialog, Drawer } from "@/components/ui/overlay";
import { Accordion, IconButton, Popover, Tabs, Tooltip } from "@/components/ui/interaction";
import { ActionLink, Alert, Badge, Button, EmptyState, Input, Select, Skeleton, Stack } from "@/components/ui/ui";
import { Action, Choice, Grid, Layout, OrderSummary, Pagination, Price, ProductGallery, ProductTile, Progress, Quantity, SearchField, Stock, Surface, Switch, TextArea, type GalleryMedia } from "@/components/ui/foundation";
import { Logo } from "@/components/ui/logo";
import { Cluster, Eyebrow, GridItem, Heading, Section as LayoutSection, SectionHeader, Text } from "@/components/ui/layout";
import "./workbench.css";

const sections = [
  ["identity", "Brand & tokens"], ["type", "Typography"], ["layout", "Layout & spacing"],
  ["actions", "Actions"], ["fields", "Forms"], ["feedback", "Feedback"],
  ["overlays", "Navigation & overlays"], ["commerce", "Commerce"], ["gallery", "Gallery"],
  ["motion", "Motion & access"],
] as const;

const colors = [
  ["Antique gold", "gold", "#8F6D31"], ["Dark gold", "gold-hover", "#755622"],
  ["Cream", "cream", "#FAF7EF"], ["Soft white", "white", "#FFFEFB"],
  ["Ink", "ink", "#171717"], ["Muted", "muted", "#5D574C"],
  ["Highlight", "yellow", "#FFD60A"], ["Border", "line", "#E3D9C8"],
] as const;

const media: readonly GalleryMedia[] = [
  {src:"/editorial/lighting.webp",alt:"Warm lighting editorial sample",width:640,height:640},
  {src:"/editorial/dwellune-living-room.webp",alt:"Living room editorial sample",width:1440,height:810},
  {src:"/editorial/decor.webp",alt:"Decor editorial sample",width:640,height:640},
];

function Section({ id, number, title, intro, children }: {id:string;number:string;title:string;intro:string;children:ReactNode}) {
  return <LayoutSection id={id} spacing="standard" className="studio-section" aria-labelledby={id+"-title"}>
    <div className="studio-section-heading"><span className="studio-eyebrow">{number} / FOUNDATION</span><h2 id={id+"-title"}>{title}</h2><p>{intro}</p></div>
    {children}
  </LayoutSection>;
}

export function Workbench() {
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [query,setQuery]=useState("");
  const [emailError,setEmailError]=useState("");
  const [delivery,setDelivery]=useState("standard");
  const [updates,setUpdates]=useState(false);
  const [quantity,setQuantity]=useState(1);
  const [variant,setVariant]=useState("Cream");
  const [cart,setCart]=useState(0);
  const [promo,setPromo]=useState("");
  const [discount,setDiscount]=useState(0);
  const [promoStatus,setPromoStatus]=useState("");
  const [address,setAddress]=useState("");
  const [galleryMode,setGalleryMode]=useState("normal");
  const [reveal,setReveal]=useState(false);
  const [samplePage,setSamplePage]=useState(1);
  const [selectedProduct,setSelectedProduct]=useState("");

  function submitForm(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const email=String(data.get("email")??"").trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){setEmailError("Enter a valid email address.");document.getElementById("sample-email")?.focus();return;}
    setEmailError("");setNotice("Sample form saved locally. Nothing was sent.");
  }

  return <main id="main" tabIndex={-1} className="studio">
    <Layout width="wide">
      <header className="studio-header">
        <div className="studio-brand">
          <Logo size="header" />
          <span className="studio-eyebrow">Design system / 16.01</span>
        </div>
        <ActionLink href="/ui-preview/owner" variant="secondary">Owner preview</ActionLink>
      </header>
      <div className="studio-intro">
        <div><span className="studio-eyebrow">Internal component studio</span><h1>Made for<br/>considered living.</h1><p>One design language for Dwellune. Foundations, accessible controls and realistic shopping patterns.</p></div>
        <aside><Badge tone="highlight">Isolated preview</Badge><p>All products, prices, stock and interactions below are illustrative. No orders, emails or live records are created.</p></aside>
      </div>
      <div className="studio-shell">
        <nav className="studio-nav" aria-label="Design system sections"><p className="studio-eyebrow">Contents</p>{sections.map(([id,label],i)=><a key={id} href={"#"+id}><span>{String(i+1).padStart(2,"0")}</span>{label}</a>)}</nav>
        <div className="studio-content">
          <Section id="identity" number="01" title="Identity & color" intro="Approved palette, with semantic roles for surfaces, actions, text and status.">
            <div className="studio-logo-specimen"><Logo size="display" clearSpace/><div><Eyebrow>Master artwork</Eyebrow><Heading level={3} size="h3">One mark. Every context.</Heading><Text tone="muted">The original 941 × 400 SVG, with its proportions and colors intact. Use only on a light, quiet surface.</Text></div></div>
            <div className="studio-logo-sizes"><div><Logo size="compact"/><Text size="caption" tone="muted">Compact · 96px</Text></div><div><Logo size="header"/><Text size="caption" tone="muted">Header · responsive</Text></div><div><Logo size="standard"/><Text size="caption" tone="muted">Standard · 160px</Text></div></div>
            <div className="studio-swatches">{colors.map(([name,token,hex])=><div key={token}><div className="studio-swatch" data-color={token}/><strong>{name}</strong><code>{hex}</code></div>)}</div>
            <Grid><Surface><h3>Primary action</h3><p>Antique gold with soft-white text.</p><Button onClick={()=>setNotice("Primary color sample selected")}>Example action</Button></Surface><Surface><h3>Semantic feedback</h3><Stack gap="small"><Alert tone="success">Success · saved</Alert><Alert tone="error">Error · check details</Alert><Alert tone="highlight">Notice · delivery threshold</Alert></Stack></Surface></Grid>
          </Section>
          <Section id="type" number="02" title="Typography" intro="Newsreader for editorial hierarchy. Instrument Sans for functional information.">
            <Surface className="studio-type">
              <p className="studio-display">The details that make a home.</p>
              <p className="studio-h1">Page heading</p><p className="studio-h2">Collection heading</p><p className="studio-h3">Product heading</p><p className="studio-h4">Section heading</p><p className="studio-lead">Considered pieces for everyday spaces.</p><p>Body copy uses clear measure and comfortable line spacing.</p><p className="studio-small">Supporting text · delivery and product information</p><p className="ds-caption">Caption · image details</p><Price minor={500000} previous={600000}/>
            </Surface>
          </Section>
          <Section id="layout" number="03" title="Layout & spacing" intro="4, 8 and 12-column responsive grids. Consistent gutters, containers and elevation.">
            <div className="studio-layout-specimen"><SectionHeader id="layout-specimen-heading" eyebrow="Responsive composition" title="A shared rhythm for every page" description="Explicit grid spans preserve source order and adapt across four, eight and twelve columns." level={3}/><Grid gap="small" aria-labelledby="layout-specimen-heading"><GridItem mobile={4} tablet={5} desktop={8} className="studio-layout-main"><Eyebrow>Editorial content</Eyebrow><Heading level={4}>Room to breathe.</Heading><Text tone="muted">A wider lead area without arbitrary offsets.</Text></GridItem><GridItem mobile={4} tablet={3} desktop={4} className="studio-layout-aside"><Eyebrow>Supporting content</Eyebrow><Text>Stable reading order at every width.</Text></GridItem><GridItem mobile={4} tablet={8} desktop={12} className="studio-layout-full"><Cluster justify="between"><Text size="small">Full-span section</Text><Text tone="muted" size="caption">4 / 8 / 12</Text></Cluster></GridItem></Grid><div className="studio-container-specimen"><Layout width="narrow" gutter="none"><Text size="small">Narrow · reading measure (672px maximum)</Text></Layout><Layout width="standard" gutter="none"><Text size="small">Standard · commerce (1152px maximum)</Text></Layout><Layout width="wide" gutter="none"><Text size="small">Wide · editorial (1440px maximum)</Text></Layout><Layout width="bleed"><Text size="small">Bleed · no internal gutter</Text></Layout></div></div>
            <div className="studio-grid-demo" aria-label="Responsive column grid">{Array.from({length:12},(_,i)=><span key={i}>{i+1}</span>)}</div>
            <Grid><Surface><h3>Standard surface</h3><p>Subtle border, consistent padding.</p><div className="studio-spacing"><span>12</span><span>16</span><span>24</span><span>32</span><span>64</span></div></Surface><Surface className="studio-raised"><h3>Raised surface</h3><p>Elevation reserved for meaningful layering.</p><div className="studio-icons" aria-label="Icon and control sizing"><Button variant="secondary" aria-label="Add item" onClick={()=>setNotice("Example icon activated")}><span aria-hidden="true">＋</span></Button><Button variant="quiet" aria-label="Remove item" onClick={()=>setNotice("Example icon activated")}><span aria-hidden="true">−</span></Button></div></Surface></Grid>
          </Section>
          <Section id="actions" number="04" title="Actions" intro="One primary action, clear secondary actions and visible keyboard focus.">
            <Surface><div className="studio-actions"><Button onClick={()=>setNotice("Primary action selected")}>Primary action</Button><Button variant="secondary" onClick={()=>setNotice("Secondary action selected")}>Secondary</Button><Button variant="quiet" onClick={()=>setNotice("Quiet action selected")}>Quiet action</Button><Action size="compact" variant="secondary" onClick={()=>setNotice("Compact action selected")}>Compact</Action><Action size="large" onClick={()=>setNotice("Large action selected")}>Large action</Action><Action destructive onClick={()=>setNotice("Sample removal selected. Nothing deleted.")}>Remove sample</Action><Button disabled>Unavailable</Button><Button loading={busy} onClick={()=>{setBusy(true);setNotice("Loading state enabled")}}>Start loading</Button>{busy&&<Button variant="secondary" onClick={()=>setBusy(false)}>Finish loading</Button>}</div><p role="status" className="ds-caption">{notice||"Activate an action to preview feedback."}</p></Surface>
          </Section>
          <Section id="fields" number="05" title="Forms & validation" intro="Persistent labels, explicit errors, accessible choices and readable placeholders.">
            <Grid><Surface><form noValidate onSubmit={submitForm} className="studio-form"><Input id="sample-email" name="email" label="Email address" type="email" autoComplete="email" placeholder="name@example.com" error={emailError} required/><SearchField id="sample-search" label="Search sample catalog" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search lighting and décor"/><p role="status" className="ds-caption">{query?"Sample search: "+query:"Enter a sample query."}</p><Select id="sample-city" label="Delivery city" defaultValue="Islamabad"><option>Islamabad</option><option>Lahore</option></Select><TextArea id="sample-address" label="Delivery notes" value={address} onChange={e=>setAddress(e.target.value)} hint="Optional; sample details only."/><Button type="submit">Validate sample form</Button></form></Surface><Surface><Stack><fieldset className="studio-fieldset"><legend>Delivery option</legend><Choice type="radio" name="delivery" checked={delivery==="standard"} onChange={()=>setDelivery("standard")}>Standard delivery</Choice><Choice type="radio" name="delivery" checked={delivery==="pickup"} onChange={()=>setDelivery("pickup")}>Pickup example</Choice></fieldset><Choice type="checkbox">Save sample delivery details</Choice><Switch label="Sample order updates" checked={updates} onChange={setUpdates}/><Input id="sample-disabled" label="Unavailable field" value="Read only example" disabled/><Input id="sample-error" label="Error example" error="This sample field is invalid." defaultValue="Invalid"/></Stack></Surface></Grid>
          </Section>
          <Section id="feedback" number="06" title="Feedback & empty states" intro="Meaningful status text, loading and recovery without relying on color alone.">
            <Grid><Surface><Stack><Alert heading="Saved" tone="success">Sample preference updated.</Alert><Alert heading="Unable to load" tone="error">Try again when ready.</Alert><Alert heading="Delivery notice" tone="highlight">Sample threshold: PKR 5,000.</Alert><div role="status" aria-label="Loading sample content"><Skeleton shape="block"/><Skeleton/></div><Progress label="Sample setup progress" value={2} max={3}/></Stack></Surface><Surface><EmptyState title="No matching products" description="Try a broader search." action={<Button variant="secondary" onClick={()=>{setQuery("");setNotice("Sample filters cleared")}}>Clear sample filters</Button>}/><p className="ds-caption">Empty, error and loading patterns are intentionally separate.</p></Surface></Grid>
          </Section>
          <Section id="overlays" number="07" title="Navigation & overlays" intro="Shared native dialogs, drawers, breadcrumbs and disclosure patterns.">
            <Surface><Stack><nav aria-label="Sample breadcrumb"><ol className="studio-breadcrumb"><li><a href="#identity">Studio</a></li><li><a href="#commerce">Commerce</a></li><li aria-current="page">Sample product</li></ol></nav><div className="studio-actions"><Dialog title="Sample confirmation" description="This action is a local demonstration." triggerLabel="Open dialog"><p>Press Escape or close to restore focus.</p></Dialog><Drawer title="Sample navigation" triggerLabel="Open drawer" triggerVariant="secondary" closeOnLink><nav aria-label="Sample drawer navigation"><a href="#commerce">Commerce examples</a></nav></Drawer></div><Tabs label="Product information view" tabs={[{id:"details",label:"Details",content:<p>Sample material information.</p>},{id:"delivery",label:"Delivery",content:<p>Sample delivery information.</p>}]}/><div className="studio-actions"><Popover label="More actions"><Button variant="quiet" onClick={()=>setNotice("Sample action selected")}>Sample action</Button></Popover><Tooltip text="Refresh sample"><IconButton label="Refresh sample" variant="secondary" onClick={()=>setNotice("Sample refreshed")}><span aria-hidden="true">↻</span></IconButton></Tooltip></div><Pagination page={samplePage} count={3} onChange={setSamplePage}/><Accordion label="Sample product help" items={[{id:"care",title:"Care information example",content:<p>Only verified product-specific care instructions belong here.</p>},{id:"delivery",title:"Delivery information example",content:<p>Delivery availability is checked during checkout.</p>}]}/></Stack></Surface>
          </Section>
          <Section id="commerce" number="08" title="Commerce patterns" intro="PKR pricing and clear stock states. Local-only sample cart, variants and order summary.">
            <Grid><ProductTile media={media[0]} title="Table lighting" minor={500000} previous={600000} available label="Sample product" onSelect={()=>setSelectedProduct("Table lighting")}/><ProductTile media={{src:"/editorial/indoor-plants.webp",alt:"Editorial greenery sample",width:640,height:640}} title="Indoor greenery" minor={300000} available={false} label="Sample product" onSelect={()=>setSelectedProduct("Indoor greenery")}/></Grid><p role="status">{selectedProduct ? selectedProduct+" selected · sample only" : "Select a sample product to preview its state."}</p>
            <Grid><Surface><Stack><h3>Purchase controls</h3><Price minor={500000} previous={600000}/><Stock available/><fieldset className="studio-fieldset"><legend>Sample finish</legend><div className="studio-actions">{["Cream","Gold"].map(v=><Button key={v} variant={variant===v?"primary":"secondary"} aria-pressed={variant===v} onClick={()=>setVariant(v)}>{v}</Button>)}</div></fieldset><Quantity value={quantity} max={3} onChange={setQuantity}/><Button disabled={cart+quantity>3} onClick={()=>setCart(c=>c+quantity)}>Add to sample cart</Button><p role="status">{cart} sample items in cart · {variant}</p><Button variant="quiet" onClick={()=>{setCart(0);setDiscount(0);setPromoStatus("")}}>Clear sample cart</Button></Stack></Surface><Surface><Stack><h3>Order summary</h3><OrderSummary subtotal={cart*500000} delivery={cart?25000:0} discount={cart?Math.min(discount,cart*500000):0}/><form className="studio-form" onSubmit={e=>{e.preventDefault();const valid=promo.trim().toUpperCase()==="SAMPLE"&&cart>0;setDiscount(valid?10000:0);setPromoStatus(valid?"Sample discount applied.":"Use SAMPLE with at least one item.");}}><Input id="sample-promo" label="Sample discount code" value={promo} onChange={e=>setPromo(e.target.value)} placeholder="SAMPLE"/><Button type="submit" variant="secondary">Apply sample code</Button></form><p role="status">{promoStatus}</p><Alert tone="neutral">Cash on delivery · illustrative only</Alert></Stack></Surface></Grid>
          </Section>
          <Section id="gallery" number="09" title="Product media" intro="Reusable gallery with stable frame sizing, accessible selection and fallback states. This is not a live product-page rollout.">
            <Surface><Stack><Select id="gallery-mode" label="Gallery example" value={galleryMode} onChange={e=>setGalleryMode(e.target.value)}><option value="normal">Multiple images</option><option value="single">Single image</option><option value="empty">No images</option></Select><Grid className="studio-gallery-grid"><ProductGallery key={galleryMode} images={galleryMode==="empty"?[]:galleryMode==="single"?media.slice(0,1):media}/><div className="studio-gallery-info"><Badge>Sample product</Badge><h3>Editorial lighting</h3><Price minor={500000}/><p>Media must stay within its column before and after intrinsic image dimensions load. The adjacent information must never overlap.</p><Stock available/></div></Grid></Stack></Surface>
          </Section>
          <Section id="motion" number="10" title="Motion & accessibility" intro="Tokenized interaction timing. Existing GSAP overlays and Lenis browsing remain the only JavaScript motion stack.">
            <Grid><Surface><Stack><h3>Interaction sample</h3><Button variant="secondary" onClick={()=>setReveal(v=>!v)} aria-expanded={reveal} aria-controls="motion-sample">{reveal?"Hide":"Show"} sample panel</Button><div id="motion-sample" className="studio-motion-sample" data-visible={reveal} hidden={!reveal}>Content is immediate under reduced motion.</div><p className="ds-caption">Feedback 140ms · standard 220ms · overlay 280ms · media 360ms</p></Stack></Surface><Surface><Stack><h3>Accessibility checklist</h3><p>Visible focus, native keyboard controls, labeled forms, explicit validation and reduced-motion support.</p><p>Actual screen-reader acceptance is a separate required test.</p></Stack></Surface></Grid>
          </Section>
          <footer className="studio-footer">Dwellune / Component studio · local fixtures only</footer>
        </div>
      </div>
    </Layout>
  </main>;
}
