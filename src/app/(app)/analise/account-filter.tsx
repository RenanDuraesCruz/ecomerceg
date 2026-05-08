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
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next ?? ALL_ACCOUNTS)}
    >
      <SelectTrigger className="w-[240px]">
        <Store className="mr-2 h-4 w-4 text-muted-foreground" />
        <SelectValue placeholder="Selecione uma loja" />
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
  );
}
