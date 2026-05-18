import { Suspense } from "react";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { ComingSoonProvider, ProviderRow } from "./provider-row";
import { CallbackToast } from "./callback-toast";
import { prisma } from "@/lib/prisma";
import {
  INTEGRATION_PROVIDERS,
  type IntegrationProvider,
} from "@/lib/integrations";

// Providers ainda em desenvolvimento: linha aparece desabilitada com badge "Em breve".
const COMING_SOON: ReadonlySet<IntegrationProvider> = new Set(["SHOPEE"]);

export const dynamic = "force-dynamic";

export default async function IntegracoesPage() {
  const session = await auth();
  const user = session!.user;

  const [accounts, sellers] = await Promise.all([
    prisma.integrationAccount.findMany({
      where: { userId: user.id },
      orderBy: [{ provider: "asc" }, { createdAt: "asc" }],
    }),
    prisma.seller.findMany({
      where: { userId: user.id, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const accountsByProvider = new Map<IntegrationProvider, typeof accounts>();
  for (const provider of INTEGRATION_PROVIDERS) accountsByProvider.set(provider, []);
  for (const account of accounts) {
    const list = accountsByProvider.get(account.provider as IntegrationProvider);
    if (list) list.push(account);
  }

  return (
    <>
      <AppTopbar
        title="Integrações"
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <Suspense>
          <CallbackToast />
        </Suspense>
        <div className="mx-auto max-w-3xl space-y-3">
          {INTEGRATION_PROVIDERS.map((provider) =>
            COMING_SOON.has(provider) ? (
              <ComingSoonProvider key={provider} provider={provider} />
            ) : (
              <ProviderRow
                key={provider}
                provider={provider}
                accounts={accountsByProvider.get(provider) ?? []}
                sellers={sellers}
              />
            ),
          )}
        </div>
      </main>
    </>
  );
}
