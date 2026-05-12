"use client";

import { Store } from "lucide-react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PROVIDER_LABELS,
  type IntegrationProvider,
} from "@/lib/integrations";

export type AccountOption = {
  id: string;
  label: string;
  provider: string;
};

export const ALL_ACCOUNTS = "all";

export function AccountFilter({
  accounts,
  value,
  onChange,
}: {
  accounts: AccountOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  function renderValue(v: string | null) {
    if (!v || v === ALL_ACCOUNTS) return "Todas as lojas";
    const acc = accounts.find((a) => a.id === v);
    if (!acc) return "Selecione";
    const platform =
      PROVIDER_LABELS[acc.provider as IntegrationProvider] ?? acc.provider;
    return `${platform} · ${acc.label}`;
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        Loja
      </span>
      <Select
        value={value}
        onValueChange={(next) => onChange(next ?? ALL_ACCOUNTS)}
      >
        <SelectTrigger className="w-[240px]">
          <Store className="mr-2 h-4 w-4 text-muted-foreground" />
          <SelectValue placeholder="Selecione uma loja">
            {(v) => renderValue(v as string | null)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_ACCOUNTS}>Todas as lojas</SelectItem>
          {accounts.length === 0 ? (
            <div className="px-2 py-1.5 text-xs text-muted-foreground">
              Nenhuma conta conectada.
            </div>
          ) : (
            accounts.map((account) => (
              <SelectItem key={account.id} value={account.id}>
                {PROVIDER_LABELS[account.provider as IntegrationProvider] ?? account.provider}
                {" · "}
                {account.label}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
    </div>
  );
}
