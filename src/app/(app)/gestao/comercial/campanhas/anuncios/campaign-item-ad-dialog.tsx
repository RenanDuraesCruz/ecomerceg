"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

// Editor de dados de anúncio por item × marketplace × conta. V1 traz apenas
// título e descrição. Quando o scope é "Todos {marketplace}", o checkbox de
// override fica oculto — esses são os defaults. Quando o scope é uma conta
// específica, cada campo tem checkbox "Diferente de Todos" que ativa o
// override; sem marcar, o campo herda do default.

type Scope = {
  marketplace: string;
  accountId: string | null;
  label: string;
};

type AdRow = {
  marketplace: string;
  accountId: string | null;
  title: string | null;
  titleOverride: boolean;
  description: string | null;
  descriptionOverride: boolean;
};

type ApiResponse = {
  scopes: Scope[];
  ads: AdRow[];
};

function scopeKey(s: { marketplace: string; accountId: string | null }) {
  return `${s.marketplace}::${s.accountId ?? "ALL"}`;
}

function findAd(ads: AdRow[], scope: Scope): AdRow | undefined {
  return ads.find(
    (a) => a.marketplace === scope.marketplace && a.accountId === scope.accountId,
  );
}

function defaultAdFor(marketplace: string, ads: AdRow[]): AdRow | undefined {
  return ads.find((a) => a.marketplace === marketplace && a.accountId === null);
}

type Props = {
  campaignId: string;
  item: { id: string; sku: string; name: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CampaignItemAdDialog({
  campaignId,
  item,
  open,
  onOpenChange,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [ads, setAds] = useState<AdRow[]>([]);
  const [scopeIdx, setScopeIdx] = useState<number>(0);
  // Estado local do form (espelha a row em edição). Salvar persiste; trocar
  // scope sem salvar perde mudanças locais (mostra confirm via dirty flag).
  const [titleValue, setTitleValue] = useState("");
  const [titleOverride, setTitleOverride] = useState(false);
  const [descriptionValue, setDescriptionValue] = useState("");
  const [descriptionOverride, setDescriptionOverride] = useState(false);

  const currentScope = scopes[scopeIdx];
  const isAllScope = currentScope?.accountId === null;
  const defaultAd = useMemo(
    () => (currentScope ? defaultAdFor(currentScope.marketplace, ads) : undefined),
    [currentScope, ads],
  );

  // Carrega dados ao abrir.
  useEffect(() => {
    if (!open || !item) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const res = await fetch(
          `/api/campaigns/${campaignId}/items/${item.id}/ads`,
        );
        const json = (await res.json()) as ApiResponse | { error: string };
        if (cancelled) return;
        if (!res.ok || !("scopes" in json)) {
          throw new Error(
            "error" in json ? json.error : "Falha ao carregar dados",
          );
        }
        setScopes(json.scopes);
        setAds(json.ads);
        setScopeIdx(0);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Erro inesperado");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, item, campaignId]);

  // Quando troca scope ou ads mudam, atualiza form com a row correspondente.
  useEffect(() => {
    if (!currentScope) return;
    const row = findAd(ads, currentScope);
    setTitleValue(row?.title ?? "");
    setTitleOverride(row?.titleOverride ?? false);
    setDescriptionValue(row?.description ?? "");
    setDescriptionOverride(row?.descriptionOverride ?? false);
  }, [scopeIdx, currentScope, ads]);

  async function onSave() {
    if (!currentScope || !item) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/campaigns/${campaignId}/items/${item.id}/ads`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            marketplace: currentScope.marketplace,
            accountId: currentScope.accountId,
            title: titleValue || null,
            // No scope "Todos", override não tem significado — força true pra
            // que o backend saiba que o valor é o canônico do default.
            titleOverride: isAllScope ? true : titleOverride,
            description: descriptionValue || null,
            descriptionOverride: isAllScope ? true : descriptionOverride,
          }),
        },
      );
      const json = (await res.json()) as { ad?: AdRow; error?: string };
      if (!res.ok || !json.ad) {
        throw new Error(json.error ?? "Falha ao salvar");
      }
      // Atualiza ads locais (substitui a row do scope ou adiciona).
      setAds((prev) => {
        const without = prev.filter(
          (a) =>
            !(
              a.marketplace === currentScope.marketplace &&
              a.accountId === currentScope.accountId
            ),
        );
        return [...without, json.ad!];
      });
      toast.success("Salvo.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setSaving(false);
    }
  }

  // Valor exibido em campos overridable: se override está marcado, mostra o
  // valor local; senão, mostra o default herdado (read-only visual).
  const effectiveTitle =
    isAllScope || titleOverride ? titleValue : defaultAd?.title ?? "";
  const effectiveDescription =
    isAllScope || descriptionOverride
      ? descriptionValue
      : defaultAd?.description ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Editar anúncio</DialogTitle>
          <DialogDescription>
            {item ? (
              <>
                <span className="font-mono">{item.sku}</span> · {item.name}
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Carregando…
          </div>
        ) : scopes.length === 0 ? (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nenhum marketplace conectado. Conecte uma loja em /integracoes pra
            poder criar anúncios.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs">Marketplace · Conta</Label>
              <Select
                value={String(scopeIdx)}
                onValueChange={(v) => setScopeIdx(Number(v))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(v) => {
                      const i = Number(v);
                      return scopes[i]?.label ?? "";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {scopes.map((s, i) => (
                    <SelectItem key={scopeKey(s)} value={String(i)}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!isAllScope && (
                <p className="text-[11px] text-muted-foreground">
                  Campos sem override herdam do scope &ldquo;Todas as
                  contas&rdquo;.
                </p>
              )}
            </div>

            <FieldGroup
              label="Título"
              isAllScope={isAllScope}
              override={titleOverride}
              onOverrideChange={setTitleOverride}
              defaultValue={defaultAd?.title ?? ""}
            >
              <Input
                value={effectiveTitle}
                onChange={(e) => setTitleValue(e.target.value)}
                disabled={!isAllScope && !titleOverride}
                placeholder="Ex.: Acabamento C40 preto..."
                maxLength={200}
              />
            </FieldGroup>

            <FieldGroup
              label="Descrição"
              isAllScope={isAllScope}
              override={descriptionOverride}
              onOverrideChange={setDescriptionOverride}
              defaultValue={defaultAd?.description ?? ""}
            >
              <Textarea
                value={effectiveDescription}
                onChange={(e) => setDescriptionValue(e.target.value)}
                disabled={!isAllScope && !descriptionOverride}
                placeholder="Descrição completa do anúncio…"
                rows={5}
                maxLength={5000}
              />
            </FieldGroup>

            <div className="rounded-md border border-dashed bg-muted/30 p-3 text-[11px] text-muted-foreground">
              Mais campos virão por iteração: categoria ML, condição, embalagem
              (fábrica/envio), dimensões, peso, fotos. V1 cobre título +
              descrição.
            </div>
          </div>
        )}

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Fechar</DialogClose>
          <Button
            onClick={onSave}
            disabled={loading || saving || scopes.length === 0}
          >
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FieldGroup({
  label,
  isAllScope,
  override,
  onOverrideChange,
  defaultValue,
  children,
}: {
  label: string;
  isAllScope: boolean;
  override: boolean;
  onOverrideChange: (v: boolean) => void;
  defaultValue: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
      {!isAllScope && (
        <div className="flex items-center gap-2 pt-1">
          <Checkbox
            id={`override-${label}`}
            checked={override}
            onCheckedChange={(v) => onOverrideChange(v === true)}
          />
          <Label
            htmlFor={`override-${label}`}
            className="cursor-pointer text-[11px] font-normal text-muted-foreground"
          >
            Diferente de &ldquo;Todas as contas&rdquo;
            {!override && defaultValue && (
              <span className="ml-1 italic">
                (herdado: &ldquo;{defaultValue.slice(0, 40)}
                {defaultValue.length > 40 ? "…" : ""}&rdquo;)
              </span>
            )}
          </Label>
        </div>
      )}
    </div>
  );
}
