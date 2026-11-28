// shadcn/ui Alert Dialog (Radix), trimmed to what this app uses. Buttons use the app's own .btn classes.
import { AlertDialog as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const AlertDialog = Primitive.Root;
export const AlertDialogTrigger = Primitive.Trigger;
export const AlertDialogAction = Primitive.Action;
export const AlertDialogCancel = Primitive.Cancel;

export function AlertDialogContent({ className, children, ...props }: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <Primitive.Content className={cn("fixed top-1/2 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-lg border border-solid border-border bg-card p-5 text-card-foreground shadow-xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95", className)} {...props}>
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  );
}
export const AlertDialogTitle = ({ className, ...props }: ComponentProps<typeof Primitive.Title>) => <Primitive.Title className={cn("text-[1.35rem] font-medium leading-snug", className)} {...props} />;
export const AlertDialogDescription = ({ className, ...props }: ComponentProps<typeof Primitive.Description>) => <Primitive.Description asChild {...props}><div className={cn("flex flex-col gap-2 text-[.9rem] text-muted-foreground", className)}>{props.children}</div></Primitive.Description>;
export const AlertDialogFooter = ({ className, ...props }: ComponentProps<"div">) => <div className={cn("mt-1 flex gap-2", className)} {...props} />;
