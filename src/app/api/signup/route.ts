import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80).optional(),
  password: z.string().min(6).max(200),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Dados inválidos", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return Response.json({ error: "Já existe uma conta com esse email." }, { status: 409 });
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  // Signup direto cria sempre uma Account nova (signups via convite usam
  // /api/invitations/[token]/accept, que reusa a Account do invitador).
  const accountName = parsed.data.name ?? email;
  const user = await prisma.$transaction(async (tx) => {
    const account = await tx.account.create({ data: { name: accountName } });
    return tx.user.create({
      data: {
        email,
        name: parsed.data.name,
        passwordHash,
        accountId: account.id,
        role: "OWNER",
        permissionsJson: "{}",
        active: true,
      },
      select: { id: true, email: true, name: true },
    });
  });

  return Response.json({ user }, { status: 201 });
}
