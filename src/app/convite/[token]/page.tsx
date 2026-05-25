import Link from "next/link";

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { accountDisplayName } from "@/lib/account-display";
import { prisma } from "@/lib/prisma";
import { parsePermissions, PERMISSION_GROUPS } from "@/lib/permissions";

import { AcceptInviteForm } from "./accept-form";

export const dynamic = "force-dynamic";

export default async function ConvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const invitation = await prisma.invitation.findUnique({
    where: { token },
    select: {
      id: true,
      name: true,
      email: true,
      permissionsJson: true,
      expiresAt: true,
      acceptedAt: true,
      account: { select: { name: true, tradeName: true } },
      linkedSeller: { select: { name: true } },
    },
  });

  const accountDisplay = invitation
    ? accountDisplayName(invitation.account)
    : "";

  return (
    <div className="grid min-h-screen place-items-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        {!invitation && (
          <>
            <CardHeader>
              <CardTitle className="text-2xl">Convite inválido</CardTitle>
              <CardDescription>
                Esse link não corresponde a nenhum convite. Peça pro responsável
                pela conta gerar um novo.
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Link href="/login" className="text-sm text-primary hover:underline">
                Ir pro login
              </Link>
            </CardFooter>
          </>
        )}

        {invitation && invitation.acceptedAt && (
          <>
            <CardHeader>
              <CardTitle className="text-2xl">Convite já aceito</CardTitle>
              <CardDescription>
                Esse convite já foi usado. Faça login normalmente.
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Link href="/login" className="text-sm text-primary hover:underline">
                Ir pro login
              </Link>
            </CardFooter>
          </>
        )}

        {invitation && !invitation.acceptedAt && invitation.expiresAt < new Date() && (
          <>
            <CardHeader>
              <CardTitle className="text-2xl">Convite expirado</CardTitle>
              <CardDescription>
                Esse convite passou da data de validade. Peça outro pro
                responsável.
              </CardDescription>
            </CardHeader>
          </>
        )}

        {invitation &&
          !invitation.acceptedAt &&
          invitation.expiresAt >= new Date() && (
            <>
              <CardHeader>
                <CardTitle className="text-2xl">Bem-vindo!</CardTitle>
                <CardDescription>
                  Você foi convidado{invitation.name ? `, ${invitation.name},` : ""} pra
                  trabalhar em <strong>{accountDisplay}</strong>. Crie sua
                  senha pra entrar.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <PermissionsPreview permissionsJson={invitation.permissionsJson} />
                <AcceptInviteForm
                  token={token}
                  prefilledEmail={invitation.email}
                  prefilledName={invitation.name}
                />
              </CardContent>
            </>
          )}
      </Card>
    </div>
  );
}

function PermissionsPreview({ permissionsJson }: { permissionsJson: string }) {
  const perms = parsePermissions(permissionsJson);
  const granted = PERMISSION_GROUPS.flatMap((g) => g.permissions)
    .filter((p) => perms[p.key])
    .map((p) => p.label);
  if (granted.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border/60 p-3 text-xs text-muted-foreground">
        Sem permissões liberadas — peça pro responsável ajustar antes do aceite,
        se necessário.
      </div>
    );
  }
  return (
    <div className="rounded-md border border-border/60 bg-muted/40 p-3 text-xs">
      <p className="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">
        Você poderá:
      </p>
      <ul className="list-disc space-y-0.5 pl-4 text-foreground">
        {granted.map((label) => (
          <li key={label}>{label}</li>
        ))}
      </ul>
    </div>
  );
}
