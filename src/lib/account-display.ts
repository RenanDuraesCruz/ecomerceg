// Display name canônico de uma Account: prefere `tradeName` (nome fantasia)
// quando preenchido, com fallback pro `name` (identificador legado).
//
// Usar SEMPRE este helper pra render UI ("Bem-vindo a {X}", convite,
// subdomínio, breadcrumbs, etc.) — evita inconsistência caso o user troque o
// nome fantasia sem mexer no `name`.

export function accountDisplayName(account: {
  name: string;
  tradeName?: string | null;
}): string {
  const fantasy = account.tradeName?.trim();
  if (fantasy) return fantasy;
  return account.name;
}
