"use client";

import { cloneElement, useId, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { Button } from "./ui";
import "./interaction.css";

export function IconButton({ label, children, ...props }: Omit<ComponentProps<typeof Button>, "aria-label"> & { label: string }) {
  return <Button {...props} className={["dw-icon-button", props.className].filter(Boolean).join(" ")} aria-label={label}>{children}</Button>;
}

/** Supplemental guidance only; the control keeps its own accessible name. */
export function Tooltip({ text, children }: { text: string; children: ReactElement<{"aria-describedby"?: string}> }) {
  const id = useId();
  const [dismissed, setDismissed] = useState(false);
  return <span className="dw-tooltip-anchor" data-dismissed={dismissed || undefined}
    onPointerEnter={() => setDismissed(false)}
    onFocus={() => setDismissed(false)}
    onKeyDown={event => { if (event.key === "Escape") { setDismissed(true); event.stopPropagation(); } }}>
    {cloneElement(children, {"aria-describedby": [children.props["aria-describedby"], id].filter(Boolean).join(" ")})}<span className="dw-tooltip" id={id} role="tooltip">{text}</span>
  </span>;
}

export function Popover({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return <div className="dw-popover-anchor">
    <Button variant="secondary" popoverTarget={id}>{label}</Button>
    <div id={id} popover="auto" className="dw-popover" role="group" aria-label={label}>
      {children}<Button variant="quiet" popoverTarget={id} popoverTargetAction="hide">Close</Button>
    </div>
  </div>;
}

export function Disclosure({ title, children, name }: { title: string; children: ReactNode; name?: string }) {
  return <details className="dw-disclosure" name={name}><summary>{title}</summary><div>{children}</div></details>;
}

export function Accordion({ items, label, multiple = false }: { items: readonly {id: string; title: string; content: ReactNode}[]; label: string; multiple?: boolean }) {
  const name = useId();
  return <div className="dw-accordion" role="group" aria-label={label}>
    {items.map(item => <Disclosure key={item.id} name={multiple ? undefined : name} title={item.title}>{item.content}</Disclosure>)}
  </div>;
}

type Tab = { id: string; label: string; content: ReactNode };

export function Tabs({ label, tabs }: { label: string; tabs: readonly Tab[] }) {
  const prefix = useId();
  const [selected, setSelected] = useState(tabs[0]?.id);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
      event.key === "ArrowRight" ? (index + 1) % tabs.length :
      event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : -1;
    if (next < 0) return;
    event.preventDefault();
    setSelected(tabs[next].id);
    buttons.current[next]?.focus();
  }

  return <div className="dw-tabs">
    <div role="tablist" aria-label={label} className="dw-tab-list">
      {tabs.map((tab, i) => <Button key={tab.id} ref={el => { buttons.current[i] = el; }} role="tab"
        variant="secondary" id={prefix + "-" + tab.id} aria-controls={prefix + "-panel-" + tab.id}
        aria-selected={selected === tab.id} tabIndex={selected === tab.id ? 0 : -1}
        onKeyDown={e => move(e, i)} onClick={() => setSelected(tab.id)}>{tab.label}</Button>)}
    </div>
    {tabs.map(tab => <div key={tab.id} role="tabpanel" tabIndex={0} id={prefix + "-panel-" + tab.id}
      aria-labelledby={prefix + "-" + tab.id} hidden={selected !== tab.id}>{tab.content}</div>)}
  </div>;
}
