import Link from "next/link";
import type { ComponentProps } from "react";

type Props = ComponentProps<typeof Link> & {
  tone?: "primary" | "secondary" | "light";
  compact?: boolean;
};

export function ActionLink({ tone = "primary", compact, className = "", ...props }: Props) {
  return <Link {...props} className={`action ${tone} ${compact ? "compact" : ""} ${className}`} />;
}
