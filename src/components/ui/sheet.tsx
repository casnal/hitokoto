// shadcn/ui Sheet (Radix Dialog), bottom side only: a tall panel for long forms on a phone.
import { Dialog as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Sheet = Primitive.Root;
export const SheetClose = Primitive.Close;

export function SheetContent({ className, children, ...props }: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <Primitive.Content className={cn("fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[94dvh] w-full max-w-[592px] flex-col gap-4 overflow-y-auto rounded-t-lg bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] text-foreground shadow-xl outline-none duration-300 data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom", className)}
        onOpenAutoFocus={(e) => e.preventDefault()}   /* do not pop the keyboard up before the learner chooses a field */
        {...props}>
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  );
}
export const SheetTitle = ({ className, ...props }: ComponentProps<typeof Primitive.Title>) => <Primitive.Title className={cn("text-[1.35rem] font-medium leading-snug", className)} {...props} />;
export const SheetDescription = ({ className, ...props }: ComponentProps<typeof Primitive.Description>) => <Primitive.Description className={cn("text-[.85rem] text-muted-foreground", className)} {...props} />;
