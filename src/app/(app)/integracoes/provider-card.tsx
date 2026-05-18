import { CheckCircle2, Clock, Plus, ShoppingBag, Store, Zap } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  MULTI_ACCOUNT_PROVIDERS,
  PROVIDER_LABELS,
  type IntegrationProvider,
  type IntegrationStatus,
} from "@/lib/integrations";

import { ConnectButton } from "./connect-button";
import { DisconnectButton } from "./disconnect-button";
import { ResponsibleSellerSelect } from "./responsible-seller-select";
import { SyncButton } from "./sync-button";

const ICONS: Record<IntegrationProvider, typeof ShoppingBag> = {
  MERCADO_LIVRE: ShoppingBag,
  SHOPEE: Store,
  TINY_ERP: Zap,
};

const STATUS_VARIANT: Record<
  IntegrationStatus,
  { label: string; variant: "secondary" | "default" | "destructive" | "outline" }
> = {
  AWAITING_CONFIG: { label: "Aguardando Configuração", variant: "secondary" },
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
};

type SellerOption = { id: string; name: string };

export function ProviderCard({
  provider,
  accounts,
  sellers,
}: {
  provider: IntegrationProvider;
  accounts: Account[];
  sellers: SellerOption[];
}) {
  const Icon = ICONS[provider];
  const supportsMulti = MULTI_ACCOUNT_PROVIDERS.has(provider);
  const hasAccounts = accounts.length > 0;
  const overallStatus: IntegrationStatus = hasAccounts ? "CONNECTED" : "AWAITING_CONFIG";
  const overall = STATUS_VARIANT[overallStatus];

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base">{PROVIDER_LABELS[provider]}</CardTitle>
              <CardDescription className="text-xs">
                {supportsMulti ? "Suporta múltiplas contas" : "Conta única"}
              </CardDescription>
            </div>
          </div>
          <Badge variant={overall.variant}>{overall.label}</Badge>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-4">
        {hasAccounts && (
          <>
            <Separator />
            <ul className="space-y-2">
              {accounts.map((account) => {
                const status = STATUS_VARIANT[account.status as IntegrationStatus] ?? overall;
                return (
                  <li
                    key={account.id}
                    className="flex flex-col gap-2 rounded-md border border-border p-2 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {status.variant === "default" ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                          ) : (
                            <Clock className="h-4 w-4 text-muted-foreground" />
                          )}
                          <span className="truncate font-medium">{account.label}</span>
                        </div>
                        {account.externalAccountId &&
                          !account.externalAccountId.startsWith("pending:") &&
                          provider !== "TINY_ERP" && (
                            <p className="ml-6 text-xs text-muted-foreground">
                              ID {account.externalAccountId}
                            </p>
                          )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Badge variant={status.variant}>{status.label}</Badge>
                        <DisconnectButton
                          accountId={account.id}
                          label={account.label}
                          providerLabel={PROVIDER_LABELS[provider]}
                        />
                      </div>
                    </div>
                    {provider === "MERCADO_LIVRE" && account.status === "CONNECTED" && (
                      <>
                        <SyncButton
                          accountId={account.id}
                          lastSyncAt={account.lastSyncAt}
                          lastSyncError={account.lastSyncError}
                        />
                        <ResponsibleSellerSelect
                          accountId={account.id}
                          sellers={sellers}
                          initial={account.responsibleSellerId}
                        />
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <div className="mt-auto">
          {provider === "MERCADO_LIVRE" ? (
            <ConnectButton provider={provider} />
          ) : provider === "TINY_ERP" ? (
            // Tiny é single-account: esconde o botão de conectar se já tem
            // qualquer conta (CONNECTED ou em meio do OAuth).
            hasAccounts ? null : <ConnectButton provider={provider} />
          ) : (
            <Button variant="outline" className="w-full" disabled>
              <Plus className="mr-2 h-4 w-4" />
              {hasAccounts ? "Adicionar conta" : "Conectar"} (em breve)
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
