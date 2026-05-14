import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { DEFAULT_USER_SETTINGS, getUserSettings } from "@/lib/user-settings";

const patchSchema = z
  .object({
    homeShowWelcome: z.boolean().optional(),
    homeShowCalendar: z.boolean().optional(),
    workOnSaturday: z.boolean().optional(),
    workOnSunday: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Nada pra atualizar.",
  });

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const settings = await getUserSettings(session.user.id);
  return Response.json({ settings });
}

export async function PATCH(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos." }, { status: 400 });
  }

  // Upsert — primeiro PATCH cria a row com defaults sobrepostos.
  const settings = await prisma.userSettings.upsert({
    where: { userId: session.user.id },
    create: {
      userId: session.user.id,
      ...DEFAULT_USER_SETTINGS,
      ...parsed.data,
    },
    update: parsed.data,
    select: {
      homeShowWelcome: true,
      homeShowCalendar: true,
      workOnSaturday: true,
      workOnSunday: true,
    },
  });
  return Response.json({ settings });
}
