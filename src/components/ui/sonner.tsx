// shadcn/ui Sonner: brief notices that need no action from the learner, and one that offers an action (app update).
import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import { resolvedTheme } from "@/theme";

export function Toaster(props: ToasterProps) {
  return (
    <Sonner theme={resolvedTheme()} position="top-center" offset={{ top: "calc(12px + env(safe-area-inset-top, 0px))" }} mobileOffset={{ top: "calc(12px + env(safe-area-inset-top, 0px))" }}
      style={{ "--normal-bg": "var(--ink)", "--normal-text": "var(--bg)", "--normal-border": "var(--ink)", fontFamily: "var(--font-ja)" } as CSSProperties}
      {...props} />
  );
}
