"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "Sessão expirada. Faça login novamente.",
  missing_code_or_state: "Resposta incompleta do Mercado Livre.",
  invalid_state: "State OAuth inválido. Tente conectar de novo.",
  token_exchange_failed: "Falha ao trocar o código por token. Verifique as credenciais ML.",
};

export function CallbackToast() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    const connected = searchParams.get("connected");
    const error = searchParams.get("error");
    if (!connected && !error) return;

    fired.current = true;
    if (connected) {
      toast.success("Conta Mercado Livre conectada!");
    } else if (error) {
      toast.error(ERROR_MESSAGES[error] ?? `Erro: ${error}`);
    }

    // Clear the query string so refresh doesn't re-fire the toast.
    router.replace("/integracoes");
  }, [searchParams, router]);

  return null;
}
