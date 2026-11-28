// shadcn/ui Progress (Radix).
import { Progress as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Progress({ className, value, max = 100, ...props }: ComponentProps<typeof Primitive.Root>) {
  const pct = max ? Math.min(100, Math.max(0, ((value || 0) / max) * 100)) : 0;
  return (
    <Primitive.Root className={cn("relative h-2 w-full overflow-hidden rounded-full bg-border", className)} value={value} max={max} {...props}>
      <Primitive.Indicator className="h-full w-full rounded-full bg-primary transition-transform" style={{ transform: `translateX(-${100 - pct}%)` }} />
    </Primitive.Root>
  );
}
