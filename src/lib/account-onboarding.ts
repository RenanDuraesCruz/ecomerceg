// Helper pra avaliar se a Account está com os dados obrigatórios pra liberar
// o uso do sistema. Usado:
//  - na API PATCH /api/account pra setar `onboardingCompletedAt` automaticamente
//  - no `(app)/layout.tsx` pra forçar OWNER pra /configuracoes/conta
//  - no form `account-form.tsx` pra marcar campos obrigatórios na UI
//
// Quando adicionar novos campos obrigatórios, atualizar SOMENTE este arquivo —
// o resto se ajusta.

export const REQUIRED_ACCOUNT_FIELDS = [
  "tradeName",
  "legalName",
  "cnpj",
  "stateRegistration",
  "companyEmail",
  "companyPhone",
  "addressZip",
  "addressStreet",
  "addressNumber",
  "addressNeighborhood",
  "addressCity",
  "addressState",
  "responsibleName",
  "responsibleCpf",
  "responsibleEmail",
  "responsiblePhone",
] as const;

export type RequiredAccountField = (typeof REQUIRED_ACCOUNT_FIELDS)[number];

export type AccountRequiredShape = {
  [K in RequiredAccountField]: string | null;
};

export function isAccountOnboardingComplete(
  account: AccountRequiredShape,
): boolean {
  for (const key of REQUIRED_ACCOUNT_FIELDS) {
    const v = account[key];
    if (!v || !v.trim()) return false;
  }
  return true;
}

// Campos obrigatórios que ainda faltam preencher. Devolvido pro client pra
// renderizar lista no banner.
export function missingRequiredFields(
  account: AccountRequiredShape,
): RequiredAccountField[] {
  return REQUIRED_ACCOUNT_FIELDS.filter((key) => {
    const v = account[key];
    return !v || !v.trim();
  });
}
