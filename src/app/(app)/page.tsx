import Link from "next/link";
import { ArrowRight, Plug } from "lucide-react";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { HomeCalendar, type CalendarItem } from "./home-calendar";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await auth();
  const user = session!.user;

  const [accountsCount, campaigns, projects] = await Promise.all([
    prisma.integrationAccount.count({
      where: { userId: user.id, status: "CONNECTED" },
    }),
    prisma.campaign.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        name: true,
        startDate: true,
        endDate: true,
      },
    }),
    prisma.project.findMany({
      where: { userId: user.id, type: "PRODUTOS_NOVOS" },
      select: {
        id: true,
        name: true,
        createdAt: true,
        statusLogs: {
          where: { status: "finalizada" },
          orderBy: { enteredAt: "desc" },
          take: 1,
          select: { enteredAt: true },
        },
      },
    }),
  ]);

  const calendarItems: CalendarItem[] = [
    ...campaigns.map((c) => ({
      kind: "campaign" as const,
      id: c.id,
      name: c.name,
      start: c.startDate.toISOString(),
      end: c.endDate?.toISOString() ?? null,
    })),
    ...projects.map((p) => ({
      kind: "project" as const,
      id: p.id,
      name: p.name,
      start: p.createdAt.toISOString(),
      end: p.statusLogs[0]?.enteredAt.toISOString() ?? null,
    })),
  ];

  return (
    <>
      <AppTopbar
        title="Visão geral"
        subtitle="Resumo do seu EcomerceG+"
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <Card>
          <CardHeader>
            <CardTitle>Olá, {user.name ?? user.email} 👋</CardTitle>
            <CardDescription>
              Configure suas integrações para começar a sincronizar vendas
              dos marketplaces.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>
              Você tem{" "}
              <strong className="text-foreground">{accountsCount}</strong>{" "}
              {accountsCount === 1 ? "conta conectada" : "contas conectadas"}.
            </span>
            <Button
              variant="accent"
              size="sm"
              nativeButton={false}
              render={<Link href="/integracoes" />}
            >
              <Plug className="mr-2 h-4 w-4" />
              {accountsCount === 0
                ? "Configurar integrações"
                : "Gerenciar integrações"}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>

        <HomeCalendar items={calendarItems} />
      </main>
    </>
  );
}
