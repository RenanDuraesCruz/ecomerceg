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

export type ProjectItemRow = {
  id: string;
  sku: string;
  name: string;
  createdAt: string;
  alsoIn: { id: string; name: string }[];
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
  otherProjects: { id: string; name: string }[];
};

export type AddItemsResponse = {
  created: number;
  warnings: ItemWarning[];
};
