"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserRound } from "lucide-react";
import { toast } from "sonner";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const NONE = "__none__";

type SellerOption = { id: string; name: string };

export function ResponsibleSellerSelect({
  accountId,
  sellers,
  initial,
}: {
  accountId: string;
  sellers: SellerOption[];
  initial: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState<string>(initial ?? NONE);
  const [pending, startTransition] = useTransition();

  function renderValue(v: string | null) {
    if (!v || v === NONE) return "Sem vendedor";
    const s = sellers.find((s) => s.id === v);
    return s?.name ?? "—";
  }

  async function onChange(next: string | null) {
    const target = next ?? NONE;
    if (target === value) return;
    const previous = value;
    setValue(target);
    try {
      const res = await fetch(`/api/integrations/accounts/${accountId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          responsibleSellerId: target === NONE ? null : target,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha ao salvar vendedor");
      toast.success("Vendedor responsável atualizado");
      startTransition(() => router.refresh());
    } catch (err) {
      setValue(previous);
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    }
  }

  return (
    <Select value={value} onValueChange={onChange} disabled={pending}>
      <SelectTrigger size="sm" className="w-full">
        <UserRound className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
        <SelectValue>{(v) => renderValue(v as string | null)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>Sem vendedor</SelectItem>
        {sellers.length === 0 ? (
          <div className="px-2 py-1.5 text-xs text-muted-foreground">
            Cadastre vendedores em /gestao/comercial/vendedores
          </div>
        ) : (
          sellers.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))
        )}
      </SelectContent>
    </Select>
  );
}
