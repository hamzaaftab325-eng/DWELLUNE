import Link from "next/link";
import "./logo.css";

export type LogoSize = "compact" | "header" | "standard" | "display";

type LogoProps = {
  size?: LogoSize;
  href?: string;
  label?: string;
  decorative?: boolean;
  clearSpace?: boolean;
  className?: string;
};

/** All placements use the original approved SVG; variants change size, not artwork. */
export function Logo({ size = "standard", href, label = "Dwellune", decorative = false, clearSpace = false, className = "" }: LogoProps) {
  const image = (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="dw-logo-image" src="/dwellune.svg" alt={href || decorative ? "" : label} width={941} height={400} />
  );
  const classes = `dw-logo ${className}`;
  return href ? (
    <Link href={href} className={classes} data-size={size} data-clear-space={clearSpace || undefined} aria-label={label}>{image}</Link>
  ) : (
    <span className={classes} data-size={size} data-clear-space={clearSpace || undefined}>{image}</span>
  );
}
