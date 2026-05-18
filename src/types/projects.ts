// Tipos compartilhados entre rotas, server pages e client components.

export type ProjectListRow = {
  id: string;
  name: string;
  status: string;
  statusChangedAt: string;
  itemsCount: number;
  parentProjectId: string | null;
  parentName: string | null;
  createdAt: string;
  // ISO da transição PRA finalizada. Null se o projeto ainda não finalizou.
  // Usado pelo filtro "vivo nessa data" no kanban.
  finalizedAt: string | null;
  // Vínculo com a campanha mais recente (Campaign.projectId aponta pra cá).
  // Mostrado como chip no card. Null quando o projeto nunca foi spawnado.
  linkedCampaignId: string | null;
  linkedCampaignName: string | null;
  linkedCampaignStatus: string | null;
  // Quantos sub-projetos (children) esse projeto tem. Mostrado como chip.
  childrenCount: number;
};

export type ProjectStatusLogEntry = {
  status: string;
  enteredAt: string;
  // Nota descritiva opcional explicando o gatilho da transição. Ex.: "Iniciado
  // pela campanha X" ou "Finalizado pela campanha Y". Logs retroativos têm null.
  note: string | null;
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
  // Quando o projeto foi gerado via spawn (split), aponta pro pai.
  parentProjectId: string | null;
  parentName: string | null;
  // Campanha vinculada via Campaign.projectId. null se nunca houve spawn.
  linkedCampaign: { id: string; name: string; status: string } | null;
};

export type ItemWarning = {
  sku: string;
  otherProjects: AlsoInRef[];
};

export type AddItemsResponse = {
  created: number;
  warnings: ItemWarning[];
};
