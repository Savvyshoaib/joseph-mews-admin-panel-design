import type { ReactNode } from "react";
import logoYellow from "../../../assets/images/JM_Logo_Core_Yellow.png";

export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-x-clip px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-background bg-[radial-gradient(ellipse_at_top,rgba(252,193,29,0.12),transparent_55%)]" />

      <div className="relative z-10 flex w-full max-w-md flex-col items-center gap-8 animate-fade-up">
        <img
          src={logoYellow}
          alt="Joseph Mews"
          className="h-9 w-auto sm:h-10"
        />

        <div className="w-full rounded-md border border-border bg-card/80 p-8 shadow-2xl">
          <h1 className="font-serif text-3xl text-foreground">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{description}</p>
          <div className="mt-8">{children}</div>
          {footer ? <div className="mt-6">{footer}</div> : null}
        </div>
      </div>
    </div>
  );
}
