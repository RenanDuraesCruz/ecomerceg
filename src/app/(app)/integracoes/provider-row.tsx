"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Plus,
  ShoppingBag,
  Store,
  Zap,
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  MULTI_ACCOUNT_PROVIDERS,
  PROVIDER_DESCRIPTIONS,
  PROVIDER_LABELS,
  type IntegrationProvider,
  type IntegrationStatus,
} from "@/lib/integrations";
import { cn } from "@/lib/utils";

import { ConnectButton } from "./connect-button";
import { DisconnectButton } from "./disconnect-button";
import { ResponsibleSellerSelect } from "./responsible-seller-select";
import { SyncButton } from "./sync-button";
import { TinyStockSyncButton } from "./tiny-stock-sync-button";
import { TinySyncButton } from "./tiny-sync-button";
import { TinyWebhookEvents } from "./tiny-webhook-events";
import { WebhookUrlField } from "./webhook-url-field";

const ICONS: Record<IntegrationProvider, typeof ShoppingBag> = {
  MERCADO_LIVRE: ShoppingBag,
  SHOPEE: Store,
  TINY_ERP: Zap,
};

const STATUS_VARIANT: Record<
  IntegrationStatus,
  { label: string; variant: "secondary" | "default" | "destructive" | "outline" }
> = {
  AWAITING_CONFIG: { label: "Aguardando", variant: "secondary" },
  CONNECTED: { label: "Conectado", variant: "default" },
  ERROR: { label: "Erro", variant: "destructive" },
  DISCONNECTED: { label: "Desconectado", variant: "outline" },
};

type Account = {
  id: string;
  label: string;
  status: string;
  externalAccountId: string | null;
  lastSyncAt: Date | null;
  lastSyncError: string | null;
  responsibleSellerId: string | null;
  webhookToken: string | null;
  webhookLastAt: Date | null;
  webhookLastEvent: string | null;
  webhookCount: number;
};

type SellerOption = { id: string; name: string };

function accountCountLabel(n: number, supportsMulti: boolean): string {
  if (n === 0) return supportsMulti ? "Nenhuma conta conectada" : "Não conectado";
  if (n === 1) return "1 conta conectada";
  return `${n} contas conectadas`;
}

export function ProviderRow({
  provider,
  accounts,
  sellers,
  comingSoon = false,
  canConnect = false,
  canDisconnect = false,
  canSync = false,
}: {
  provider: IntegrationProvider;
  accounts: Account[];
  sellers: SellerOption[];
  comingSoon?: boolean;
  canConnect?: boolean;
  canDisconnect?: boolean;
  canSync?: boolean;
}) {
  const Icon = ICONS[provider];
  const supportsMulti = MULTI_ACCOUNT_PROVIDERS.has(provider);
  const hasAccounts = accounts.length > 0;
  const hasError = accounts.some((a) => a.status === "ERROR");
  // Auto-expandido só quando algo precisa de atenção (erro). Default colapsado
  // pra a página caber inteira na primeira dobra.
  const [expanded, setExpanded] = useState(hasError);

  const overallStatus: IntegrationStatus = hasError
    ? "ERROR"
    : hasAccounts
      ? "CONNECTED"
      : "AWAITING_CONFIG";
  const overall = STATUS_VARIANT[overallStatus];

  // Tiny é single-account: esconde botão conectar se já tem conta CONECTADA.
  // Exceção: se a conta está em ERRO (ex.: refresh token revogado), o botão
  // reaparece pra permitir reautorizar in-place — o callback mescla pela conta
  // existente (mesmo externalAccountId), preservando o espelho de produtos.
  // Gateia por permissão: sem `conectar_integracao` o botão não aparece.
  const showConnectAction =
    !comingSoon &&
    canConnect &&
    (provider === "MERCADO_LIVRE" ||
      (provider === "TINY_ERP" && (!hasAccounts || hasError)));

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => !comingSoon && setExpanded((v) => !v)}
        disabled={comingSoon}
        className={cn(
          "flex w-full items-center gap-4 px-4 py-3 text-left",
          !comingSoon && "hover:bg-muted/40",
          comingSoon && "opacity-60",
        )}
        aria-expanded={expanded}
      >
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{PROVIDER_LABELS[provider]}</span>
            <Badge variant={overall.variant} className="text-[10px]">
              {comingSoon ? "Em breve" : overall.label}
            </Badge>
            {supportsMulti && !comingSoon && (
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Multi-conta
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {comingSoon
              ? PROVIDER_DESCRIPTIONS[provider]
              : accountCountLabel(accounts.length, supportsMulti)}
          </p>
        </div>
        {!comingSoon && hasAccounts && (
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
              expanded && "rotate-180",
            )}
          />
        )}
      </button>

      {expanded && !comingSoon && (
        <div className="border-t border-border bg-muted/20 px-4 py-3 space-y-3">
          {hasAccounts ? (
            <ul className="space-y-2">
              {accounts.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  provider={provider}
                  sellers={sellers}
                  canDisconnect={canDisconnect}
                  canSync={canSync}
                />
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">
              {PROVIDER_DESCRIPTIONS[provider]}
            </p>
          )}
          {showConnectAction && (
            <div className="flex justify-end">
              <ConnectButton provider={provider} />
            </div>
          )}
        </div>
      )}

      {/* Quando colapsado e sem contas, mostra o botão conectar inline pra
          não esconder a ação principal atrás do click. */}
      {!expanded && !hasAccounts && showConnectAction && (
        <div className="border-t border-border bg-muted/20 px-4 py-2">
          <ConnectButton provider={provider} />
        </div>
      )}
    </Card>
  );
}

function AccountRow({
  account,
  provider,
  sellers,
  canDisconnect,
  canSync,
}: {
  account: Account;
  provider: IntegrationProvider;
  sellers: SellerOption[];
  canDisconnect: boolean;
  canSync: boolean;
}) {
  const status = STATUS_VARIANT[account.status as IntegrationStatus];
  const isConnected = account.status === "CONNECTED";
  const isError = account.status === "ERROR";
  const showExternalId =
    account.externalAccountId &&
    !account.externalAccountId.startsWith("pending:") &&
    provider !== "TINY_ERP";

  return (
    <li className="rounded-md border border-border bg-background p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {isError ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
            ) : isConnected ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            ) : (
              <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate font-medium">{account.label}</span>
            <Badge variant={status.variant} className="text-[10px]">
              {status.label}
            </Badge>
          </div>
          <div className="mt-1 ml-6 space-y-0.5 text-xs text-muted-foreground">
            {showExternalId && <div>ID {account.externalAccountId}</div>}
            {isConnected && account.lastSyncAt && (
              <div title={format(account.lastSyncAt, "dd/MM/yyyy HH:mm")}>
                Última sync{" "}
                {formatDistanceToNow(account.lastSyncAt, {
                  addSuffix: true,
                  locale: ptBR,
                })}
              </div>
            )}
            {isError && account.lastSyncError && (
              <div className="text-destructive">{account.lastSyncError}</div>
            )}
          </div>
        </div>
        {canDisconnect && (
          <DisconnectButton
            accountId={account.id}
            label={account.label}
            providerLabel={PROVIDER_LABELS[provider]}
          />
        )}
      </div>

      {provider === "MERCADO_LIVRE" && isConnected && (
        <div className="mt-3 ml-6 space-y-2">
          {canSync && (
            <SyncButton
              accountId={account.id}
              lastSyncAt={account.lastSyncAt}
              lastSyncError={account.lastSyncError}
            />
          )}
          <ResponsibleSellerSelect
            accountId={account.id}
            sellers={sellers}
            initial={account.responsibleSellerId}
          />
        </div>
      )}

      {provider === "TINY_ERP" && isConnected && (
        <div className="mt-3 ml-6 space-y-3">
          {canSync && (
            <div className="flex flex-wrap items-center gap-2">
              <TinySyncButton
                accountId={account.id}
                lastSyncAt={account.lastSyncAt}
                lastSyncError={account.lastSyncError}
              />
              <TinyStockSyncButton />
            </div>
          )}
          {account.webhookToken && (
            <>
              <WebhookUrlField
                token={account.webhookToken}
                lastAt={account.webhookLastAt}
                lastEvent={account.webhookLastEvent}
                count={account.webhookCount}
              />
              <TinyWebhookEvents />
            </>
          )}
        </div>
      )}
    </li>
  );
}

export function ComingSoonProvider({
  provider,
}: {
  provider: IntegrationProvider;
}) {
  return (
    <ProviderRow
      provider={provider}
      accounts={[]}
      sellers={[]}
      comingSoon
    />
  );
}

// Botão "+ Conectar conta" simplificado pra header de linha (caso queira no
// futuro mover o ConnectButton pro topo da row sem dialog inline). Hoje não é
// usado, mas exportado pra evolução.
export function ConnectAction({ provider }: { provider: IntegrationProvider }) {
  return (
    <Button variant="outline" size="sm">
      <Plus className="mr-1 h-3.5 w-3.5" />
      Conectar {PROVIDER_LABELS[provider]}
    </Button>
  );
}
