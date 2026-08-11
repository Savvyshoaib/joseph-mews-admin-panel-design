import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function FormSection({
  title,
  description,
  actions,
  children,
  defaultOpen = true,
  collapsible = false,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  /** When true, section header toggles open/closed. Default off — only Property unit blocks collapse. */
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();
  const expanded = collapsible ? open : true;

  return (
    <section className="w-full rounded-md border border-border bg-card/30 p-4 sm:p-5">
      <div
        className={cn(
          "flex items-start justify-between gap-3",
          expanded && "mb-4 border-b border-border pb-3",
        )}
      >
        {collapsible ? (
          <button
            type="button"
            className="min-w-0 flex-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={open}
            aria-controls={contentId}
            onClick={() => setOpen((v) => !v)}
          >
            <div className="flex items-start gap-2">
              <ChevronDown
                className={cn(
                  "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform",
                  !open && "-rotate-90",
                )}
                aria-hidden
              />
              <div className="min-w-0">
                <h2 className="text-sm font-medium text-foreground">{title}</h2>
                {description && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {description}
                  </p>
                )}
              </div>
            </div>
          </button>
        ) : (
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-medium text-foreground">{title}</h2>
            {description && (
              <p className="mt-1 text-xs text-muted-foreground">{description}</p>
            )}
          </div>
        )}
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
      {expanded ? (
        <div id={contentId} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {children}
        </div>
      ) : null}
    </section>
  );
}
