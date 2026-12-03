"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { gsap } from "gsap";
export function WorkspaceMotion({children,view}:{children:ReactNode;view:string}) {
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!root.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const context=gsap.context(()=>{
      gsap.fromTo("[data-ow-enter]",{opacity:0,y:10},{opacity:1,y:0,duration:.38,stagger:.045,ease:"power2.out",clearProps:"opacity,transform"});
    },root);
    return ()=>context.revert();
  },[view]);
  return <div className="ow-content" ref={root}>{children}</div>;
}
