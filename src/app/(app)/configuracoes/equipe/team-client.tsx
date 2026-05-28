"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Pencil, Plus, Trash2, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  PERMISSION_GROUPS,
  PERMISSION_KEYS,
  type PermissionKey,
  type PermissionsMap,
} from "@/lib/permissions";

type SellerLite = { id: string; name: string };

type Member = {
  id: string;
  email: string;
  name: string | null;
  role: "OWNER" | "MEMBER";
  permissions: PermissionsMap;
  linkedSeller: { id: string; name: string; active?: boolean } | null;
  active: boolean;
  createdAt: string;
};

type Invitation = {
  id: string;
  token: string;
  email: string | null;
  name: string | null;
  permissions: PermissionsMap;
  linkedSeller: { id: string; name: string } | null;
  expiresAt: string;
  createdAt: string;
  createdByName: string | null;
};

function PermissionGrid({
  value,
  onChange,
  disabled,
}: {
  value: PermissionsMap;
  onChange: (next: PermissionsMap) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-4">
      {PERMISSION_GROUPS.map((group) => (
        <div key={group.label} className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {group.label}
          </p>
          <div className="grid gap-2">
            {group.permissions.map((perm) => {
              const checked = value[perm.key] === true;
              return (
                <label
                  key={perm.key}
                  className="flex items-start gap-3 rounded-md border border-border/60 p-2.5 text-sm leading-tight cursor-pointer hover:bg-muted/40"
                >
                  <Checkbox
                    checked={checked}
                    disabled={disabled}
                    onCheckedChange={(c) =>
                      onChange({ ...value, [perm.key]: c === true })
                    }
                    className="mt-0.5"
                  />
                  <span className="flex-1">
                    <span className="font-medium">{perm.label}</span>
                    {perm.description && (
                      <span className="block text-xs text-muted-foreground">
                        {perm.description}
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function PermissionSummary({ permissions }: { permissions: PermissionsMap }) {
  const count = PERMISSION_KEYS.filter((k) => permissions[k]).length;
  if (count === 0) return <span className="text-muted-foreground">Nenhuma</span>;
  return (
    <Badge variant="secondary" className="font-normal">
      {count} {count === 1 ? "permissão" : "permissões"}
    </Badge>
  );
}

export function TeamClient({
  canManage,
  currentUserId,
  baseUrl,
  members,
  invitations,
  sellers,
}: {
  canManage: boolean;
  currentUserId: string;
  baseUrl: string;
  members: Member[];
  invitations: Invitation[];
  sellers: SellerLite[];
}) {
  const router = useRouter();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Member | null>(null);
  const [showLink, setShowLink] = useState<{ name: string; link: string } | null>(null);
  const [pending, setPending] = useState(false);

  // Estado do dialog "convidar".
  const [invName, setInvName] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invSeller, setInvSeller] = useState<string>("none");
  const [invPerms, setInvPerms] = useState<PermissionsMap>({});

  // Estado do dialog "editar".
  const [editName, setEditName] = useState("");
  const [editSeller, setEditSeller] = useState<string>("none");
  const [editPerms, setEditPerms] = useState<PermissionsMap>({});
  const [editActive, setEditActive] = useState(true);

  const sellerById = useMemo(
    () => new Map(sellers.map((s) => [s.id, s.name])),
    [sellers],
  );

  function openInvite() {
    setInvName("");
    setInvEmail("");
    setInvSeller("none");
    setInvPerms({});
    setInviteOpen(true);
  }

  function openEdit(member: Member) {
    setEditTarget(member);
    setEditName(member.name ?? "");
    setEditSeller(member.linkedSeller?.id ?? "none");
    setEditPerms(member.permissions);
    setEditActive(member.active);
  }

  async function submitInvite() {
    if (!invName.trim()) {
      toast.error("Nome obrigatório");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: invName.trim(),
          email: invEmail.trim() || undefined,
          linkedSellerId: invSeller === "none" ? null : invSeller,
          permissions: invPerms,
        }),
      });
      const json = (await res.json()) as
        | { invitation: { name: string | null; link: string } }
        | { error: string };
      if (!res.ok) throw new Error("error" in json ? json.error : "Falha ao criar convite");
      const okJson = json as { invitation: { name: string | null; link: string } };
      setInviteOpen(false);
      setShowLink({ name: okJson.invitation.name ?? "", link: okJson.invitation.link });
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  async function submitEdit() {
    if (!editTarget) return;
    setPending(true);
    try {
      const res = await fetch(`/api/team/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim() || undefined,
          active: editActive,
          linkedSellerId: editSeller === "none" ? null : editSeller,
          permissions: editPerms,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha ao salvar");
      toast.success("Funcionário atualizado. Ele precisa fazer logout/login pra ver as mudanças.");
      setEditTarget(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  async function reactivateMember(member: Member) {
    setPending(true);
    try {
      const res = await fetch(`/api/team/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: true }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha ao reativar");
      toast.success(`${member.name ?? member.email} reativado.`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  async function cancelInvitation(id: string) {
    setPending(true);
    try {
      const res = await fetch(`/api/invitations/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao cancelar");
      }
      toast.success("Convite cancelado");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copiado");
    } catch {
      toast.error("Não consegui copiar — selecione e copie manualmente.");
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base">Funcionários</CardTitle>
              <CardDescription className="text-xs">
                {members.length}{" "}
                {members.length === 1 ? "membro" : "membros"} na conta.
              </CardDescription>
            </div>
            {canManage && (
              <Button size="sm" onClick={openInvite}>
                <Plus className="mr-1 h-4 w-4" />
                Convidar
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Função</TableHead>
                <TableHead>Vendedor vinculado</TableHead>
                <TableHead>Permissões</TableHead>
                <TableHead className="text-right">Status</TableHead>
                {canManage && <TableHead className="w-[80px] text-right">Ações</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => (
                <TableRow key={m.id} className={m.active ? "" : "opacity-60"}>
                  <TableCell className="font-medium">
                    {m.name ?? m.email}
                    {m.id === currentUserId && (
                      <span className="ml-2 text-xs text-muted-foreground">(você)</span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{m.email}</TableCell>
                  <TableCell>
                    <Badge variant={m.role === "OWNER" ? "default" : "secondary"} className="font-normal">
                      {m.role === "OWNER" ? "Dono" : "Funcionário"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {m.linkedSeller?.name ?? "—"}
                  </TableCell>
                  <TableCell>
                    {m.role === "OWNER" ? (
                      <span className="text-sm text-muted-foreground">Tudo</span>
                    ) : (
                      <PermissionSummary permissions={m.permissions} />
                    )}
                  </TableCell>
                  <TableCell className="text-right text-sm">
                    {m.active ? (
                      <span className="text-foreground">Ativo</span>
                    ) : (
                      <span className="text-muted-foreground">Inativo</span>
                    )}
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      {m.role !== "OWNER" && (
                        <>
                          {!m.active && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => reactivateMember(m)}
                              aria-label="Reativar"
                              disabled={pending}
                            >
                              <UserCheck className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(m)}
                            aria-label="Editar"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {invitations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Convites pendentes</CardTitle>
            <CardDescription className="text-xs">
              Compartilhe o link com o funcionário pra ele criar a senha.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Vendedor</TableHead>
                  <TableHead>Permissões</TableHead>
                  <TableHead>Expira em</TableHead>
                  <TableHead className="w-[180px] text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((inv) => {
                  const link = `${baseUrl}/convite/${inv.token}`;
                  const exp = new Date(inv.expiresAt);
                  const expired = exp < new Date();
                  return (
                    <TableRow key={inv.id} className={expired ? "opacity-60" : ""}>
                      <TableCell className="font-medium">{inv.name ?? "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{inv.email ?? "—"}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {inv.linkedSeller?.name ?? "—"}
                      </TableCell>
                      <TableCell>
                        <PermissionSummary permissions={inv.permissions} />
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {expired ? "Expirado" : exp.toLocaleDateString("pt-BR")}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => copyLink(link)}
                          aria-label="Copiar link"
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => cancelInvitation(inv.id)}
                            aria-label="Cancelar convite"
                            disabled={pending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="border-b p-4">
            <DialogTitle className="text-primary">Convidar funcionário</DialogTitle>
          </DialogHeader>
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="inv-name">Nome</Label>
                <Input
                  id="inv-name"
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  placeholder="Ex.: Maria"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-email">Email (opcional)</Label>
                <Input
                  id="inv-email"
                  type="email"
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  placeholder="maria@exemplo.com"
                />
                <p className="text-xs text-muted-foreground">
                  Se preencher, o funcionário precisa usar esse email no aceite.
                </p>
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label>Vendedor vinculado (opcional)</Label>
                <Select
                  value={invSeller}
                  onValueChange={(v) => setInvSeller(v as string)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Nenhum">
                      {invSeller === "none"
                        ? "Nenhum"
                        : sellerById.get(invSeller) ?? "Nenhum"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum</SelectItem>
                    {sellers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Necessário quando a permissão &quot;restrito ao próprio vendedor&quot; estiver ligada.
                </p>
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold">Permissões</p>
              <PermissionGrid value={invPerms} onChange={setInvPerms} />
            </div>
          </div>
          <DialogFooter className="m-0 rounded-none">
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button onClick={submitInvite} disabled={pending || !invName.trim()}>
              Gerar link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showLink !== null} onOpenChange={(o) => !o && setShowLink(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Link de convite gerado</DialogTitle>
            <DialogDescription>
              Manda esse link pro {showLink?.name || "funcionário"}. Ele abre e cria a senha.
              Válido por 14 dias.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input value={showLink?.link ?? ""} readOnly />
            <Button
              variant="outline"
              size="icon"
              onClick={() => showLink && copyLink(showLink.link)}
              aria-label="Copiar"
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <DialogFooter>
            <DialogClose render={<Button />}>Fechar</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editTarget !== null}
        onOpenChange={(o) => !o && setEditTarget(null)}
      >
        <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="border-b p-4">
            <DialogTitle>Editar funcionário</DialogTitle>
            <DialogDescription>
              {editTarget?.email}. Mudanças se aplicam quando ele relogar.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-name">Nome</Label>
                <Input
                  id="edit-name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Vendedor vinculado</Label>
                <Select value={editSeller} onValueChange={(v) => setEditSeller(v as string)}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Nenhum">
                      {editSeller === "none"
                        ? "Nenhum"
                        : sellerById.get(editSeller) ?? "Nenhum"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum</SelectItem>
                    {sellers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={editActive}
                    onCheckedChange={(c) => setEditActive(c === true)}
                  />
                  <span>Funcionário ativo (pode fazer login)</span>
                </label>
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold">Permissões</p>
              <PermissionGrid value={editPerms} onChange={setEditPerms} />
            </div>
          </div>
          <DialogFooter className="m-0 rounded-none">
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            {editActive ? (
              <Button
                variant="ghost"
                onClick={() => setEditActive(false)}
                disabled={pending}
                className="mr-auto text-destructive hover:bg-destructive/10"
              >
                <UserX className="mr-1 h-4 w-4" />
                Desativar
              </Button>
            ) : (
              <Button
                variant="ghost"
                onClick={() => setEditActive(true)}
                disabled={pending}
                className="mr-auto"
              >
                <UserCheck className="mr-1 h-4 w-4" />
                Reativar
              </Button>
            )}
            <Button onClick={submitEdit} disabled={pending}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
