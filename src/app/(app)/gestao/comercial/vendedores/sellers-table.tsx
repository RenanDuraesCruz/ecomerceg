"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Seller = {
  id: string;
  name: string;
  campaignsCount: number;
  accountsCount: number;
};

type SellerApiRow = {
  id: string;
  name: string;
  _count?: { campaigns?: number; responsibleFor?: number };
};

export function SellersTable({
  initial,
  canEdit,
}: {
  initial: Seller[];
  canEdit: boolean;
}) {
  const [sellers, setSellers] = useState(initial);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Seller | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Seller | null>(null);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);

  async function refresh() {
    const res = await fetch("/api/sellers");
    if (!res.ok) return;
    const json = (await res.json()) as { sellers: SellerApiRow[] };
    setSellers(
      json.sellers.map((s) => ({
        id: s.id,
        name: s.name,
        campaignsCount: s._count?.campaigns ?? 0,
        accountsCount: s._count?.responsibleFor ?? 0,
      })),
    );
  }

  async function onCreate() {
    if (!name.trim()) return;
    setPending(true);
    try {
      const res = await fetch("/api/sellers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha ao criar");
      toast.success("Vendedor criado");
      setCreateOpen(false);
      setName("");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  async function onEdit() {
    if (!editTarget || !name.trim()) return;
    setPending(true);
    try {
      const res = await fetch(`/api/sellers/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha ao renomear");
      toast.success("Vendedor atualizado");
      setEditTarget(null);
      setName("");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  async function onDelete() {
    if (!deleteTarget) return;
    setPending(true);
    try {
      const res = await fetch(`/api/sellers/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao desativar");
      }
      toast.success("Vendedor desativado");
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  function openEdit(s: Seller) {
    setEditTarget(s);
    setName(s.name);
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="text-base">Equipe</CardTitle>
            <CardDescription className="text-xs">
              {sellers.length} {sellers.length === 1 ? "vendedor ativo" : "vendedores ativos"}
            </CardDescription>
          </div>
          {canEdit && (
            <Button
              size="sm"
              onClick={() => {
                setName("");
                setCreateOpen(true);
              }}
            >
              <Plus className="mr-1 h-4 w-4" />
              Novo
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {sellers.length === 0 ? (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nenhum vendedor cadastrado.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead className="w-[120px] text-right">Lojas</TableHead>
                <TableHead className="w-[120px] text-right">Campanhas</TableHead>
                {canEdit && (
                  <TableHead className="w-[140px] text-right">Ações</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sellers.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">{s.name}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {s.accountsCount}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {s.campaignsCount}
                  </TableCell>
                  {canEdit && (
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEdit(s)}
                        aria-label="Renomear"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(s)}
                        aria-label="Desativar"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo vendedor</DialogTitle>
            <DialogDescription>Adicione um nome — fica disponível nas próximas campanhas.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="seller-name">Nome</Label>
            <Input
              id="seller-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Ruan"
              autoFocus
            />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button onClick={onCreate} disabled={pending || !name.trim()}>
              Criar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Renomear vendedor</DialogTitle>
            <DialogDescription>Atualiza o nome em todas as campanhas.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="seller-edit">Nome</Label>
            <Input
              id="seller-edit"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button onClick={onEdit} disabled={pending || !name.trim()}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Desativar vendedor?</DialogTitle>
            <DialogDescription>
              <strong>{deleteTarget?.name}</strong> some da lista, mas campanhas existentes mantêm o
              registro. Pra reativar, cadastre o mesmo nome de novo.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button variant="destructive" onClick={onDelete} disabled={pending}>
              Desativar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
