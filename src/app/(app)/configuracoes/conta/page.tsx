import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { isOwner } from "@/lib/permissions";

import { AccountForm } from "./account-form";

export const dynamic = "force-dynamic";

export default async function ContaPage() {
  const session = await auth();
  const user = session!.user;

  if (!isOwner(user.role)) {
    redirect("/configuracoes");
  }

  const account = await prisma.account.findUnique({
    where: { id: user.accountId },
    select: {
      name: true,
      legalName: true,
      tradeName: true,
      cnpj: true,
      stateRegistration: true,
      companyEmail: true,
      companyPhone: true,
      website: true,
      addressZip: true,
      addressStreet: true,
      addressNumber: true,
      addressComplement: true,
      addressNeighborhood: true,
      addressCity: true,
      addressState: true,
      responsibleName: true,
      responsibleCpf: true,
      responsibleEmail: true,
      responsiblePhone: true,
      billingEmail: true,
      onboardingCompletedAt: true,
    },
  });

  if (!account) redirect("/configuracoes");

  const { onboardingCompletedAt, ...accountFields } = account;

  return (
    <>
      <AppTopbar
        title="Conta"
        subtitle="Dados da empresa pra cobrança e exibição."
        user={{ name: user.name, email: user.email }}
        backHref="/configuracoes"
        parents={[{ label: "Configurações", href: "/configuracoes" }]}
      />
      <main className="flex-1 p-6">
        <AccountForm
          initial={accountFields}
          onboardingComplete={Boolean(onboardingCompletedAt)}
        />
      </main>
    </>
  );
}
