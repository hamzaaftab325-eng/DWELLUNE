"use client";

import {useEffect,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import type {Section} from "@/app/owner/workspace-contract";
import {navigation,navigationItems,sectionHref} from "./navigation";
import {DashboardIcon} from "./icon";
import { Logo } from "@/components/ui/logo";
import {useAdminMotion} from "./admin-motion";

export function DashboardShell({section,children,motionKey}:{section:Section;children:ReactNode;motionKey?:string}) {
 const content=useRef<HTMLDivElement>(null);
 useAdminMotion(content,section==="analytics"?undefined:motionKey);
 const search=useRef<HTMLDialogElement>(null);
 const menu=useRef<HTMLDialogElement>(null);
 const searchInput=useRef<HTMLInputElement>(null);
 const [query,setQuery]=useState("");
 const results=navigationItems.filter(item=>(item.label+" "+item.description).toLowerCase().includes(query.trim().toLowerCase()));
 const openSearch=()=>{setQuery("");search.current?.showModal();searchInput.current?.focus();};
 useEffect(()=>{
   function key(event:KeyboardEvent){
     if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"){event.preventDefault();setQuery("");if(!search.current?.open&&!menu.current?.open){search.current?.showModal();searchInput.current?.focus();}}
   }
   window.addEventListener("keydown",key);
   return()=>window.removeEventListener("keydown",key);
 },[]);
 const current=navigationItems.find(item=>item.section===section);
 return <div className="dw-admin ow-shell" data-workspace={section}>
   <aside className="dw-sidebar" aria-label="Workspace navigation">
     <Link prefetch={section==="analytics"?false:undefined} href="/owner" className="dw-brand" aria-label="Dwellune owner workspace"><Logo size="header" decorative/><span><small>Commerce studio</small></span></Link>
     <div className="dw-store"><span className="dw-store-mark"><DashboardIcon name="products"/></span><div><strong>Pakistan store</strong><small>PKR · Owner workspace</small></div></div>
     <nav aria-label="Owner workspace">{navigation.map(group=><div className="dw-nav-group" key={group.label}><p>{group.label}</p>{group.items.map(item=><Link prefetch={false} href={sectionHref(item.section)} key={item.section} aria-current={section===item.section?"page":undefined}><DashboardIcon name={item.section}/><span>{item.label}</span>{section===item.section&&<span className="dw-nav-dot" aria-hidden="true"/>}</Link>)}</div>)}</nav>
     <div className="dw-sidebar-bottom"><Link prefetch={section==="analytics"?false:undefined} href="/"><DashboardIcon name="external"/> View storefront</Link><Link prefetch={false} className="dw-owner-profile" href="/owner?section=settings"><span className="dw-owner-avatar"><DashboardIcon name="settings"/></span><span><strong>Owner settings</strong><small>Store administration</small></span><DashboardIcon name="arrow"/></Link></div>
   </aside>
   <div className="dw-stage">
     <header className="dw-topbar">
       <div className="dw-top-left"><button className="dw-icon-button dw-menu-button" type="button" aria-label="Open workspace navigation" onClick={()=>menu.current?.showModal()}><DashboardIcon name="menu"/></button><Link prefetch={false} className="dw-mobile-brand" href="/owner">Dwellune</Link><span className="dw-breadcrumb"><span className="dw-breadcrumb-icon"><DashboardIcon name={section}/></span> Workspace <span aria-hidden="true">/</span> <strong>{current?.label}</strong></span></div>
       <div className="dw-top-actions"><button className="dw-command" type="button" onClick={openSearch} aria-keyshortcuts="Control+k Meta+k"><DashboardIcon name="search"/><span>Search workspace</span></button><form action="/owner/session" method="post"><input type="hidden" name="action" value="sign-out"/><button className="dw-icon-button dw-signout" type="submit" aria-label="Sign out"><DashboardIcon name="logout"/><span>Sign out</span></button></form></div>
     </header>
     <div ref={content} className="ow-content" data-admin-motion={motionKey!==undefined?"true":undefined}>{children}</div>
     <footer className="dw-footer"><span>Dwellune commerce studio</span><span>Reporting time · Asia/Karachi</span></footer>
   </div>
   <dialog ref={search} className="dw-dialog" aria-labelledby="dw-search-title" onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();search.current?.close();}}} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
     <div className="dw-dialog-body"><div className="dw-dialog-head"><h2 id="dw-search-title">Go to workspace</h2><button className="dw-icon-button" type="button" aria-label="Close search" onClick={()=>search.current?.close()}><DashboardIcon name="close"/></button></div>
       <label className="dw-search-field"><DashboardIcon name="search"/><input ref={searchInput} aria-label="Find a section" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Products, orders, settings..."/></label><p className="dw-search-help">Keyboard shortcut: Ctrl or Command + K</p>
       <nav className="dw-dialog-links" aria-label="Search results">{results.map(item=><Link prefetch={false} href={sectionHref(item.section)} key={item.section} onClick={()=>search.current?.close()}><DashboardIcon name={item.section}/><span><strong>{item.label}</strong><small>{item.description}</small></span><DashboardIcon name="arrow"/></Link>)}</nav>
       {!results.length&&<p className="ow-empty" role="status">No matching sections.</p>}
     </div>
   </dialog>
   <dialog ref={menu} className="dw-dialog" aria-labelledby="dw-menu-title" onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();menu.current?.close();}}}><div className="dw-dialog-body"><div className="dw-dialog-head"><h2 id="dw-menu-title">Workspace</h2><button className="dw-icon-button" type="button" aria-label="Close navigation" onClick={()=>menu.current?.close()}><DashboardIcon name="close"/></button></div><nav className="dw-dialog-links" aria-label="Mobile workspace navigation">{navigationItems.map(item=><Link key={item.section} href={sectionHref(item.section)} aria-current={item.section===section?"page":undefined} onClick={()=>menu.current?.close()}><DashboardIcon name={item.section}/><span>{item.label}</span><DashboardIcon name="arrow"/></Link>)}<Link href="/">View storefront<DashboardIcon name="external"/></Link></nav></div></dialog>
 </div>;
}
