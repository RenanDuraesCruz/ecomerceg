"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

// Client-side gate: quando o OWNER ainda não preencheu os dados obrigatórios
// da Account, redirect pra /configuracoes/conta de qualquer outra rota. Não
// renderiza nada visível (banner fica na própria página /conta).
//
// Foi feito client-side em vez de no layout porque não tem jeito limpo de
// detectar o pathname atual num Server Component de layout (header
// propagation via middleware é frágil). Tradeoff: pequeno flash de conteúdo
// antes do router.push, mas é instantâneo na prática com prefetch.
export function OwnerOnboardingGate({ active }: { active: boolean }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    if (
      pathname === "/configuracoes/conta" ||
      pathname.startsWith("/configuracoes/conta/")
    ) {
      return;
    }
    router.replace("/configuracoes/conta");
  }, [active, pathname, router]);

  return null;
}
