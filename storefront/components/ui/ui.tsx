import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Layout } from "./layout";
import "./ui.css";

type Variant = "primary" | "secondary" | "quiet";
type Tone = "neutral" | "highlight" | "success" | "error";

function classes(base: string, extra?: string) {
  return extra ? `${base} ${extra}` : base;
}

export function Container({ className, ...props }: ComponentProps<"div">) {
  return <Layout {...props} gutter="legacy" className={classes("dw-container", className)} />;
}

type StackProps = ComponentProps<"div"> & {
  gap?: "small" | "medium" | "large";
};

export function Stack({ className, gap = "medium", ...props }: StackProps) {
  return <div {...props} className={classes("dw-stack", className)} data-gap={gap} />;
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: Variant;
  loading?: boolean;
  loadingLabel?: string;
};

export function Button({
  children,
  className,
  disabled,
  loading = false,
  loadingLabel = "Working…",
  type = "button",
  variant = "primary",
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      className={classes("dw-action", className)}
      data-variant={variant}
      data-loading={loading || undefined}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || props["aria-busy"]}
    >
      {loading ? loadingLabel : children}
    </button>
  );
}

type ActionLinkProps = ComponentProps<typeof Link> & {
  variant?: Variant;
};

export function ActionLink({ className, variant = "primary", ...props }: ActionLinkProps) {
  return <Link {...props} className={classes("dw-action", className)} data-variant={variant} />;
}

type FieldCopy = {
  id: string;
  label: string;
  hint?: string;
  error?: string;
};

type FieldProps = FieldCopy & {
  children: ReactNode;
  className?: string;
  required?: boolean;
};

function fieldDescription({ id, hint, error }: Omit<FieldCopy, "label">, existing?: string) {
  return [existing, error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
}

export function Field({ id, label, hint, error, required, className, children }: FieldProps) {
  return (
    <div className={classes("dw-field", className)}>
      <label className="dw-field-label" htmlFor={id}>
        {label}
        {required && <span aria-hidden="true" className="dw-field-required"> (required)</span>}
      </label>
      {children}
      {error && <p id={`${id}-error`} className="dw-field-error">{error}</p>}
      {hint && <p id={`${id}-hint`} className="dw-field-hint">{hint}</p>}
    </div>
  );
}

type InputProps = FieldCopy & ComponentProps<"input">;

export function Input({ id, label, hint, error, required, className, ...props }: InputProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required}>
      <input
        {...props}
        id={id}
        className={classes("dw-control", className)}
        required={required}
        aria-invalid={error ? true : props["aria-invalid"]}
        aria-describedby={fieldDescription({ id, hint, error }, props["aria-describedby"])}
      />
    </Field>
  );
}

type SelectProps = FieldCopy & ComponentProps<"select">;

export function Select({ id, label, hint, error, required, className, ...props }: SelectProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required}>
      <select
        {...props}
        id={id}
        className={classes("dw-control", className)}
        required={required}
        aria-invalid={error ? true : props["aria-invalid"]}
        aria-describedby={fieldDescription({ id, hint, error }, props["aria-describedby"])}
      />
    </Field>
  );
}

type BadgeProps = ComponentProps<"span"> & { tone?: Tone };

export function Badge({ className, tone = "neutral", ...props }: BadgeProps) {
  return <span {...props} className={classes("dw-badge", className)} data-tone={tone} />;
}

type AlertProps = Omit<ComponentProps<"div">, "role"> & {
  heading?: string;
  tone?: Tone;
  announce?: boolean;
};

export function Alert({ className, children, heading, tone = "neutral", announce = false, ...props }: AlertProps) {
  return (
    <div
      {...props}
      className={classes("dw-alert", className)}
      data-tone={tone}
      role={announce ? "status" : undefined}
    >
      {heading && <strong className="dw-alert-heading">{heading}</strong>}
      {children}
    </div>
  );
}

type SkeletonProps = { className?: string; shape?: "line" | "block" };

export function Skeleton({ className, shape = "line" }: SkeletonProps) {
  return <span className={classes("dw-skeleton", className)} data-shape={shape} aria-hidden="true" />;
}

type EmptyStateProps = {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  headingLevel?: 2 | 3;
};

export function EmptyState({ title, description, action, className, headingLevel = 2 }: EmptyStateProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";

  return (
    <div className={classes("dw-empty", className)}>
      <Heading className="dw-empty-title">{title}</Heading>
      {description && <div className="dw-empty-copy">{description}</div>}
      {action && <div className="dw-empty-action">{action}</div>}
    </div>
  );
}
