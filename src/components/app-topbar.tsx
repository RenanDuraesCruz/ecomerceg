import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/user-menu";

export function AppTopbar({
  title,
  subtitle,
  user,
  backHref,
}: {
  title: string;
  subtitle?: string;
  user: { name?: string | null; email?: string | null };
  /** Quando setado, mostra botão "voltar" à esquerda do título. */
  backHref?: string;
}) {
  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-border bg-background/80 px-6 backdrop-blur">
      <div className="flex min-w-0 items-center gap-3">
        {backHref && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Voltar"
            render={<Link href={backHref} />}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold leading-tight">{title}</h1>
          {subtitle && (
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
      <UserMenu name={user.name} email={user.email} />
    </header>
  );
}
