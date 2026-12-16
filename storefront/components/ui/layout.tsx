import type { ComponentProps, ReactNode } from "react";
import "./layout.css";

type DivProps = ComponentProps<"div">;
type Gutter = "auto" | "legacy" | "none";
type LayoutWidth = "narrow" | "standard" | "wide" | "bleed";
type Space = "small" | "medium" | "large";

export function Layout({ width = "standard", gutter = "auto", className = "", ...props }: DivProps & { width?: LayoutWidth; gutter?: Gutter }) {
  return <div {...props} className={`ds-layout ${className}`} data-width={width} data-gutter={gutter} />;
}

export function Grid({ gap = "medium", className = "", ...props }: DivProps & { gap?: Space }) {
  return <div {...props} className={`ds-grid ${className}`} data-gap={gap} />;
}

type MobileSpan = 1 | 2 | 3 | 4;
type TabletSpan = MobileSpan | 5 | 6 | 7 | 8;
type DesktopSpan = TabletSpan | 9 | 10 | 11 | 12;

/** Span defaults preserve the existing stacked/half-width grid behavior. */
export function GridItem({ mobile = 4, tablet = 4, desktop = 6, className = "", ...props }: DivProps & { mobile?: MobileSpan; tablet?: TabletSpan; desktop?: DesktopSpan }) {
  return <div {...props} className={`ds-grid-item ${className}`} data-mobile={mobile} data-tablet={tablet} data-desktop={desktop} />;
}

export function Surface({ className = "", ...props }: DivProps) {
  return <div {...props} className={`ds-surface ${className}`} />;
}

export function Cluster({ gap = "medium", align = "center", justify = "start", className = "", ...props }: DivProps & { gap?: Space; align?: "start" | "center" | "end"; justify?: "start" | "center" | "end" | "between" }) {
  return <div {...props} className={`ds-cluster ${className}`} data-gap={gap} data-align={align} data-justify={justify} />;
}

export function Section({ spacing = "standard", className = "", ...props }: ComponentProps<"section"> & { spacing?: "none" | "compact" | "standard" | "generous" }) {
  return <section {...props} className={`ds-section ${className}`} data-spacing={spacing} />;
}

type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;
type HeadingSize = "display" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
export function Heading({ level = 2, size, className = "", ...props }: ComponentProps<"h2"> & { level?: HeadingLevel; size?: HeadingSize }) {
  const Tag = `h${level}` as const;
  return <Tag {...props} className={`ds-heading ${className}`} data-size={size ?? `h${level}`} />;
}

export function Text({ as = "p", size = "body", tone = "default", className = "", ...props }: ComponentProps<"p"> & { as?: "p" | "span"; size?: "lead" | "body" | "small" | "caption"; tone?: "default" | "muted" }) {
  const Tag = as;
  return <Tag {...props} className={`ds-text ${className}`} data-size={size} data-tone={tone} />;
}

export function Eyebrow({ className = "", ...props }: ComponentProps<"span">) {
  return <span {...props} className={`ds-eyebrow ${className}`} />;
}

export function SectionHeader({ id, title, eyebrow, description, level = 2, action }: { id: string; title: string; eyebrow?: string; description?: string; level?: HeadingLevel; action?: ReactNode }) {
  return <div className="ds-section-header"><div>{eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}<Heading id={id} level={level}>{title}</Heading>{description && <Text tone="muted">{description}</Text>}</div>{action && <div className="ds-section-action">{action}</div>}</div>;
}
