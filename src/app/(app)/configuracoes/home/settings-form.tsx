"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { UserSettings } from "@/lib/user-settings";

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-3 transition-colors hover:bg-muted/40">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors",
          checked
            ? "border-accent bg-accent"
            : "border-border bg-muted",
        )}
      >
        <span
          className={cn(
            "absolute h-4 w-4 rounded-full bg-background shadow transition-all",
            checked ? "left-[calc(100%-1.125rem)]" : "left-0.5",
          )}
        />
      </button>
      <div className="space-y-0.5">
        <div className="text-sm font-medium">{label}</div>
        {description && (
          <div className="text-xs text-muted-foreground">{description}</div>
        )}
      </div>
    </label>
  );
}

export function SettingsForm({ initial }: { initial: UserSettings }) {
  const router = useRouter();
  const [settings, setSettings] = useState(initial);
  const [pending, setPending] = useState(false);

  async function saveOne(patch: Partial<UserSettings>) {
    setPending(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = (await res.json()) as {
        error?: string;
        settings?: UserSettings;
      };
      if (!res.ok) throw new Error(json.error ?? "Falha ao salvar.");
      if (json.settings) setSettings(json.settings);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
      // Rollback otimista: refetch via refresh já volta o servidor; manter
      // local state como estava antes do save falho.
    } finally {
      setPending(false);
    }
  }

  function update<K extends keyof UserSettings>(key: K, value: UserSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }));
    saveOne({ [key]: value } as Partial<UserSettings>);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Página inicial</CardTitle>
          <CardDescription className="text-xs">
            Escolha o que aparece na sua Home.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ToggleRow
            label="Boas-vindas e integrações"
            description="Card de saudação com atalho pra Integrações."
            checked={settings.homeShowWelcome}
            onChange={(v) => update("homeShowWelcome", v)}
          />
          <ToggleRow
            label="Calendário"
            description="Sistema de organização e medição do tempo na Home."
            checked={settings.homeShowCalendar}
            onChange={(v) => update("homeShowCalendar", v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Calendário</CardTitle>
          <CardDescription className="text-xs">
            Define se sábado e domingo contam como dias úteis pras atividades.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ToggleRow
            label="Trabalho aos sábados"
            description="Quando desligado, sábados não contam como período de campanhas/projetos."
            checked={settings.workOnSaturday}
            onChange={(v) => update("workOnSaturday", v)}
          />
          <ToggleRow
            label="Trabalho aos domingos"
            description="Quando desligado, domingos não contam como período de campanhas/projetos."
            checked={settings.workOnSunday}
            onChange={(v) => update("workOnSunday", v)}
          />
        </CardContent>
      </Card>

      <p className="col-span-full text-xs text-muted-foreground">
        {pending ? "Salvando…" : "Mudanças são salvas automaticamente."}
      </p>
    </div>
  );
}
