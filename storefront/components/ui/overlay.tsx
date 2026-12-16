"use client";

import { gsap } from "gsap/gsap-core";
import { useEffect, useId, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Button } from "./ui";
import "./overlay.css";

interface OverlayProps {
  title: string;
  description?: string;
  triggerLabel: string;
  triggerAriaLabel?: string;
  onOpenChange?: (open: boolean) => void;
  triggerClassName?: string;
  triggerVariant?: "primary" | "secondary" | "quiet";
  closeOnLink?: boolean;
  children: ReactNode;
}

interface DrawerProps extends OverlayProps {
  side?: "start" | "end";
}

interface OverlayMotion {
  animation: Animation;
  tween: ReturnType<typeof gsap.to>;
  closing: boolean;
}

const fallbackMotionDuration = 280;

function stopMotion(motion: OverlayMotion | null) {
  motion?.tween.kill();
  motion?.animation.cancel();
}

function getKeyframes(dialog: HTMLDialogElement, side?: DrawerProps["side"]): Keyframe[] {
  if (!side) {
    return [
      { opacity: 0, transform: "translateY(var(--space-3))" },
      { opacity: 1, transform: "translateY(0)" },
    ];
  }

  const inlineDirection = getComputedStyle(dialog).direction === "rtl" ? -1 : 1;
  const distance = side === "end" ? inlineDirection * 100 : inlineDirection * -100;
  return [{ transform: `translateX(${distance}%)` }, { transform: "translateX(0)" }];
}

function createOverlayMotion(
  dialog: HTMLDialogElement,
  side: DrawerProps["side"],
  opening: boolean,
  previous: OverlayMotion | null,
  onComplete: () => void,
): OverlayMotion {
  previous?.tween.kill();
  const token = getComputedStyle(dialog).getPropertyValue("--motion-overlay").trim();
  const parsed = token.endsWith("ms") ? Number.parseFloat(token) : token.endsWith("s") ? Number.parseFloat(token) * 1000 : NaN;
  const motionDuration = Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackMotionDuration;
  // WAAPI holds the visual frames while GSAP drives progress without inline styles.
  const animation = previous?.animation ?? dialog.animate(getKeyframes(dialog, side), {
    duration: motionDuration,
    fill: "both",
  });
  animation.pause();

  const progress = {
    time: previous ? Number(animation.currentTime) : opening ? 0 : motionDuration,
  };
  animation.currentTime = progress.time;

  const tween = gsap.to(progress, {
    time: opening ? motionDuration : 0,
    duration: opening ? motionDuration / 1000 : 0.18,
    ease: opening ? "power3.out" : "power2.in",
    onUpdate: () => {
      animation.currentTime = progress.time;
    },
    onComplete: () => {
      if (!opening) dialog.close();
      animation.cancel();
      onComplete();
    },
  });

  return { animation, tween, closing: !opening };
}

function Overlay({
  title,
  description,
  triggerLabel,
  triggerAriaLabel,
  onOpenChange,
  triggerClassName,
  triggerVariant = "secondary",
  closeOnLink = false,
  side,
  children,
}: DrawerProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const pointerOnBackdrop = useRef(false);
  const motion = useRef<OverlayMotion | null>(null);

  useEffect(() => () => stopMotion(motion.current), []);

  function animate(dialog: HTMLDialogElement, opening: boolean) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !dialog.animate) {
      stopMotion(motion.current);
      motion.current = null;
      if (!opening) dialog.close();
      return;
    }

    if (!opening && motion.current?.closing) return;
    motion.current = createOverlayMotion(dialog, side, opening, motion.current, () => {
      motion.current = null;
    });
  }

  function openOverlay(event: MouseEvent<HTMLButtonElement>) {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;

    opener.current = event.currentTarget;
    dialog.showModal();
    onOpenChange?.(true);
    animate(dialog, true);
  }

  function closeOverlay() {
    const dialog = dialogRef.current;
    if (dialog?.open) animate(dialog, false);
  }

  function handleClose() {
    if (dialogRef.current?.open) return;
    stopMotion(motion.current);
    motion.current = null;
    onOpenChange?.(false);
    opener.current?.focus({ preventScroll: true });
  }

  function handleDialogKey(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const dialog = event.currentTarget;
    const items = Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href],button,input,select,textarea,[tabindex],[contenteditable="true"]',
    )).filter(element => element.tabIndex >= 0 && !element.matches(":disabled") &&
      !element.closest("[hidden],[inert]") && element.getClientRects().length > 0);
    const first = items[0], last = items[items.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (!dialog.contains(active) || (event.shiftKey ? active === first : active === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  function handleDialogClick(event: MouseEvent<HTMLDialogElement>) {
    const isBackdropClick = event.target === event.currentTarget && pointerOnBackdrop.current;
    pointerOnBackdrop.current = false;
    if (isBackdropClick) {
      closeOverlay();
      return;
    }

    if (
      closeOnLink &&
      event.button === 0 &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      event.target instanceof Element &&
      event.target.closest("a[href]")
    ) {
      event.currentTarget.close();
    }
  }

  return (
    <>
      <Button
        type="button"
        variant={triggerVariant}
        className={triggerClassName}
        onClick={openOverlay}
        aria-label={triggerAriaLabel}
        aria-haspopup="dialog"
        aria-controls={id}
      >
        {triggerLabel}
      </Button>
      <dialog
        id={id}
        ref={dialogRef}
        className="dwl-overlay"
        data-side={side}
        data-lenis-prevent
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-description` : undefined}
        onCancel={(event) => {
          event.preventDefault();
          closeOverlay();
        }}
        onClose={handleClose}
        onPointerDown={(event) => {
          pointerOnBackdrop.current = event.target === event.currentTarget;
        }}
        onKeyDown={handleDialogKey}
        onClick={handleDialogClick}
      >
        <div className="dwl-overlay__panel">
          <header className="dwl-overlay__header">
            <h2 className="dwl-overlay__title" id={`${id}-title`}>{title}</h2>
            <Button type="button" variant="quiet" onClick={closeOverlay}>
              Close
            </Button>
          </header>
          {description && (
            <p className="dwl-overlay__description" id={`${id}-description`}>{description}</p>
          )}
          {children}
        </div>
      </dialog>
    </>
  );
}

export function Dialog(props: OverlayProps) {
  return <Overlay {...props} />;
}

export function Drawer({ side = "end", ...props }: DrawerProps) {
  return <Overlay {...props} side={side} />;
}
