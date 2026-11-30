"use client";

import { useEffect } from "react";

export function BrowseMotion() {
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: no-preference) and (pointer: fine)");
    let scroll: { destroy(): void } | undefined;
    let cancelled = false;

    async function updateScrolling() {
      if (!preference.matches) {
        scroll?.destroy();
        scroll = undefined;
        return;
      }

      const { default: Lenis } = await import("lenis");
      if (cancelled || scroll || !preference.matches) return;

      scroll = new Lenis({
        autoRaf: true,
        anchors: false,
        syncTouch: false,
        prevent: () => Boolean(document.querySelector("dialog[open]")),
      });
    }

    const sync = () => { void updateScrolling().catch(() => { /* Keep native scrolling. */ }); };
    preference.addEventListener("change", sync);
    sync();

    return () => {
      cancelled = true;
      preference.removeEventListener("change", sync);
      scroll?.destroy();
    };
  }, []);

  return null;
}
