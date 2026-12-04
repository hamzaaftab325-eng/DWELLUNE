"use client";

import { useEffect, type RefObject } from "react";

/** Animate only the visible workspace blocks. Never alter layout, data, or inline styles. */
export function useAdminMotion(content:RefObject<HTMLDivElement|null>,key:string|undefined){
 useEffect(()=>{
  const root=content.current;
  if(!root||key===undefined||typeof root.animate!=="function")return;
  const preference=window.matchMedia("(prefers-reduced-motion: reduce)");
  if(preference.matches)return;
  let stopped=false;
  let timeline:{kill():void}|undefined;
  const animations:Animation[]=[];
  function stop(){
   stopped=true;
   timeline?.kill();
   animations.forEach(animation=>animation.cancel());
   animations.length=0;
  }
  function onPreference(){if(preference.matches)stop();}
  // Never continue a decorative entrance while the owner starts interacting.
  root.addEventListener("pointerdown",stop,{once:true});
  root.addEventListener("keydown",stop,{once:true});
  preference.addEventListener("change",onPreference);
  const start=performance.now();
  void import("gsap").then(({gsap})=>{
   if(stopped||preference.matches||performance.now()-start>220||document.visibilityState!=="visible")return;
   const targets=Array.from(root.querySelectorAll<HTMLElement>(
    ":scope > .ow-heading, :scope > .ar-metrics, :scope > .an-kpis, :scope > .an-grid, :scope > .ar-register, :scope > .ps-list, :scope > .ps-studio, :scope > .ar-order-heading, :scope > .ow-panel"
   )).filter(element=>{
    const bounds=element.getBoundingClientRect();
    return bounds.height>0&&bounds.bottom>0&&bounds.top<window.innerHeight&&!element.contains(document.activeElement);
   }).slice(0,5);
   if(!targets.length)return;
   const sequence=gsap.timeline();
   timeline=sequence;
   targets.forEach((element,index)=>{
    sequence.call(()=>{
     if(stopped||preference.matches)return;
     const animation=element.animate([{transform:"translateY(7px)",opacity:.86},{transform:"none",opacity:1}],{duration:240,easing:"cubic-bezier(.2,.7,.2,1)"});
     animations.push(animation);
     animation.onfinish=()=>{const at=animations.indexOf(animation);if(at>=0)animations.splice(at,1);};
    },[],index*.045);
   });
  }).catch(()=>{/* Native UI remains available when the optional motion chunk fails. */});
  return()=>{
   stop();
   root.removeEventListener("pointerdown",stop);
   root.removeEventListener("keydown",stop);
   preference.removeEventListener("change",onPreference);
  };
 },[content,key]);
}
