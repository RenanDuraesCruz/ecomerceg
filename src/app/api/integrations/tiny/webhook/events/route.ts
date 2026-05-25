import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

// GET — últimos 30 eventos do webhook do Tiny pra debug/UI.
export async function GET() {
  const session = await auth();
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;
  const account = await prisma.integrationAccount.findFirst({
    where: {
      accountId: guard.accountId,
      provider: "TINY_ERP",
      status: "CONNECTED",
    },
    select: { id: true },
  });
  if (!account) {
    return Response.json({ events: [] });
  }
  const events = await prisma.tinyWebhookEvent.findMany({
    where: { accountId: account.id },
    orderBy: { receivedAt: "desc" },
    take: 30,
    select: {
      id: true,
      receivedAt: true,
      eventType: true,
      sku: true,
      productName: true,
      saldo: true,
      delta: true,
    },
  });
  return Response.json({
    events: events.map((e) => ({
      ...e,
      receivedAt: e.receivedAt.toISOString(),
    })),
  });
}
