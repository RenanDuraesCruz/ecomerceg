import { Fragment } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/user-menu";

export type TopbarParent = { label: string; href: string };

export function AppTopbar({
  title,
  subtitle,
  user,
  backHref,
  parents,
}: {
  title: string;
  subtitle?: string;
  user: { name?: string | null; email?: string | null };
  /** Quando setado, mostra botão "voltar" à esquerda do título. */
  backHref?: string;
  /** Cadeia de páginas-pai pra renderizar breadcrumb clicável.
   *  Ex.: [{ label: "Cadastros", href: "/cadastros" }] →
   *  "Cadastros / {title}". O último segmento é o `title` (sem link). */
  parents?: TopbarParent[];
}) {
  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-border bg-background/80 px-6 backdrop-blur">
      <div className="flex min-w-0 items-center gap-3">
        {backHref && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Voltar"
            className="text-accent hover:bg-accent/10 hover:text-accent"
            nativeButton={false}
            render={<Link href={backHref} />}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        )}
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5 text-base font-semibold leading-tight">
            {parents?.map((p) => (
              <Fragment key={p.href}>
                <Link
                  href={p.href}
                  className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
                >
                  {p.label}
                </Link>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </Fragment>
            ))}
            <h1 className="truncate">{title}</h1>
          </div>
          {subtitle && (
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
      <UserMenu name={user.name} email={user.email} />
    </header>
  );
}
