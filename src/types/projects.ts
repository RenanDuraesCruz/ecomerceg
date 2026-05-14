// Tipos compartilhados entre rotas, server pages e client components.

export type ProjectListRow = {
  id: string;
  name: string;
  status: string;
  statusChangedAt: string;
  itemsCount: number;
};

export type ProjectStatusLogEntry = {
  status: string;
  enteredAt: string;
};

// Referência cruzada de um SKU. Pode ser outro projeto Produtos Novos OU uma
// campanha (Campanha de Anúncios). O `kind` define o tipo e a URL de destino.
export type AlsoInRef = {
  kind: "project" | "campaign";
  id: string;
  name: string;
};

export type ProjectItemRow = {
  id: string;
  sku: string;
  name: string;
  createdAt: string;
  alsoIn: AlsoInRef[];
};

export type ProjectWithItems = {
  id: string;
  name: string;
  status: string;
  statusChangedAt: string;
  createdAt: string;
  items: ProjectItemRow[];
  statusLogs: ProjectStatusLogEntry[];
};

export type ItemWarning = {
  sku: string;
  otherProjects: AlsoInRef[];
};

export type AddItemsResponse = {
  created: number;
  warnings: ItemWarning[];
};
