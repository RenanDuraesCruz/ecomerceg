import { UserMenu } from "@/components/user-menu";

export function AppTopbar({
  title,
  subtitle,
  user,
}: {
  title: string;
  subtitle?: string;
  user: { name?: string | null; email?: string | null };
}) {
  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-border bg-background/80 px-6 backdrop-blur">
      <div>
        <h1 className="text-base font-semibold leading-tight">{title}</h1>
        {subtitle && (
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        )}
      </div>
      <UserMenu name={user.name} email={user.email} />
    </header>
  );
}
