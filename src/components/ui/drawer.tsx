// shadcn/ui Drawer (vaul): a panel that slides up from the bottom and can be swiped away.
import type { ComponentProps } from "react";
import { Drawer as Primitive } from "vaul";
import { cn } from "@/lib/utils";

export const Drawer = (props: ComponentProps<typeof Primitive.Root>) => <Primitive.Root repositionInputs={false} {...props} />;
export const DrawerClose = Primitive.Close;

export function DrawerContent({ className, children, ...props }: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
      <Primitive.Content className={cn("fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] w-full max-w-[592px] flex-col rounded-t-lg bg-background text-foreground outline-none", className)} {...props}>
        <div className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-border" aria-hidden="true" />
        <div className="flex flex-col gap-3 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">{children}</div>
      </Primitive.Content>
    </Primitive.Portal>
  );
}
export const DrawerTitle = ({ className, ...props }: ComponentProps<typeof Primitive.Title>) => <Primitive.Title className={cn("text-[1.35rem] font-medium leading-snug", className)} {...props} />;
export const DrawerDescription = ({ className, ...props }: ComponentProps<typeof Primitive.Description>) => <Primitive.Description className={cn("text-[.85rem] text-muted-foreground", className)} {...props} />;
