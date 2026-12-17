"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ActionLink, Button } from "./ui";
import "./feedback.css";

type Notice = { message: string; tone: "success" | "error"; action?: { href: string; label: string } };
const FeedbackContext = createContext<((notice: Notice, trigger?: HTMLElement) => void) | null>(null);

export function useFeedback() {
  const notify = useContext(FeedbackContext);
  if (!notify) throw new Error("Feedback requires FeedbackProvider");
  return notify;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice>();
  const source = useRef<HTMLElement | null>(null);
  const [placement, setPlacement] = useState<"top" | "bottom">("bottom");
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!notice) return;
    let frame = 0;
    function keepFocusVisible() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const focused = document.activeElement;
        const box = panel.current;
        if (!(focused instanceof HTMLElement) || !box || box.contains(focused)) return;
        const a = focused.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        const overlaps = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        if (overlaps) setPlacement(a.top + a.height / 2 > window.innerHeight / 2 ? "top" : "bottom");
      });
    }
    document.addEventListener("focusin", keepFocusVisible);
    window.addEventListener("resize", keepFocusVisible);
    keepFocusVisible();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", keepFocusVisible);
      window.removeEventListener("resize", keepFocusVisible);
    };
  }, [notice]);

  function notify(next: Notice, trigger?: HTMLElement) {
    source.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const rect = source.current?.getBoundingClientRect();
    setPlacement(rect && rect.bottom > window.innerHeight / 2 ? "top" : "bottom");
    setNotice(next);
  }

  function dismiss() {
    setNotice(undefined);
    if (source.current?.isConnected) source.current.focus({ preventScroll: true });
  }

  return <FeedbackContext.Provider value={notify}>
    {children}
    <div ref={panel} className="dw-feedback" data-visible={Boolean(notice)} data-tone={notice?.tone} data-placement={placement}>
      <p role="status" aria-live="polite" aria-atomic="true">{notice?.message ?? ""}</p>
      {notice && <div className="dw-feedback-actions">
        {notice.action && <ActionLink href={notice.action.href} variant="quiet" onClick={() => setNotice(undefined)}>{notice.action.label}</ActionLink>}
        <Button variant="quiet" onClick={dismiss} aria-label="Dismiss notification">Dismiss</Button>
      </div>}
    </div>
  </FeedbackContext.Provider>;
}
