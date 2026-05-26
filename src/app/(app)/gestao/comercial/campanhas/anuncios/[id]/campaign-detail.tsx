"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderTree, History, Trash2 } from "lucide-react";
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
import {
  CAMPAIGN_STATUS_BADGE,
  CAMPAIGN_STATUS_LABELS,
  isCampaignStatus,
} from "@/lib/campaigns";
import { cn } from "@/lib/utils";
import {
  CampaignForm,
  type CampaignFormInitial,
} from "../campaign-form";

type SellerOption = { id: string; name: string };

type StatusLog = { status: string; enteredAt: string; note: string | null };

type CampaignOrigin = {
  projectId: string;
  projectName: string;
  parent: { id: string; name: string } | null;
  children: { id: string; name: string }[];
};

function durationLabel(ms: number): string {
  const days = Math.floor(ms / 86_400_000);
  if (days >= 1) return days === 1 ? "1 dia" : `${days} dias`;
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 1) return hours === 1 ? "1 hora" : `${hours} horas`;
  const mins = Math.floor(ms / 60_000);
  return mins <= 1 ? "menos de 1 min" : `${mins} min`;
}

function StatusLogTimeline({ logs }: { logs: StatusLog[] }) {
  if (logs.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Sem histórico de transições ainda.
      </p>
    );
  }
  const now = Date.now();
  return (
    <ol className="space-y-3">
      {logs.map((log, i) => {
        const enteredMs = new Date(log.enteredAt).getTime();
        const endMs = i < logs.length - 1
          ? new Date(logs[i + 1].enteredAt).getTime()
          : now;
        const duration = Math.max(0, endMs - enteredMs);
        const isCurrent = i === logs.length - 1;
        const statusLabel = isCampaignStatus(log.status)
          ? CAMPAIGN_STATUS_LABELS[log.status]
          : log.status;
        const badgeClass = isCampaignStatus(log.status)
          ? CAMPAIGN_STATUS_BADGE[log.status]
          : "bg-muted text-foreground border-border";
        return (
          <li key={i} className="flex items-start gap-3">
            <div className="flex flex-col items-center pt-1">
              <span
                className={cn(
                  "h-2.5 w-2.5 rounded-full border-2",
                  isCurrent
                    ? "border-accent bg-accent"
                    : "border-muted-foreground bg-background",
                )}
              />
              {i < logs.length - 1 && (
                <span className="mt-1 h-8 w-px bg-border" />
              )}
            </div>
            <div className="flex-1 pb-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                    badgeClass,
                  )}
                >
                  {statusLabel}
                </span>
                <span className="font-medium">
                  {isCurrent ? "atual" : durationLabel(duration)}
                </span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Entrou em{" "}
                {new Date(log.enteredAt).toLocaleString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {isCurrent && ` · há ${durationLabel(duration)}`}
              </div>
              {log.note && (
                <div className="mt-0.5 text-[11px] italic text-muted-foreground">
                  {log.note}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function CampaignDetail({
  sellers,
  initial,
  statusLogs,
  origin,
  canEdit,
  canDelete,
  canPublish,
}: {
  sellers: SellerOption[];
  initial: CampaignFormInitial;
  statusLogs: StatusLog[];
  origin: CampaignOrigin | null;
  canEdit: boolean;
  canDelete: boolean;
  canPublish: boolean;
}) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function onDelete() {
    setPending(true);
    try {
      const res = await fetch(`/api/campaigns/${initial.id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao excluir");
      }
      toast.success("Campanha excluída");
      router.push("/gestao/comercial/campanhas/anuncios");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {origin && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <FolderTree className="h-5 w-5 text-primary" />
              <CardTitle className="text-base">Origem</CardTitle>
            </div>
            <CardDescription>
              De qual projeto essa campanha foi gerada.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div>
              Projeto:{" "}
              <Link
                href={`/gestao/comercial/projeto/produtos-novos/${origin.projectId}`}
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                {origin.projectName}
              </Link>
            </div>
            {origin.parent && (
              <div className="text-xs text-muted-foreground">
                Subprojeto de:{" "}
                <Link
                  href={`/gestao/comercial/projeto/produtos-novos/${origin.parent.id}`}
                  className="font-medium text-foreground underline-offset-2 hover:underline"
                >
                  {origin.parent.name}
                </Link>
              </div>
            )}
            {origin.children.length > 0 && (
              <div className="text-xs text-muted-foreground">
                Subprojetos:{" "}
                {origin.children.map((ch, idx) => (
                  <span key={ch.id}>
                    {idx > 0 && ", "}
                    <Link
                      href={`/gestao/comercial/projeto/produtos-novos/${ch.id}`}
                      className="font-medium text-foreground underline-offset-2 hover:underline"
                    >
                      {ch.name}
                    </Link>
                  </span>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <CampaignForm
        sellers={sellers}
        mode="edit"
        initial={initial}
        canEdit={canEdit}
        canPublish={canPublish}
      />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">Histórico de status</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <StatusLogTimeline logs={statusLogs} />
        </CardContent>
      </Card>

      {canDelete && (
        <div className="flex justify-end">
          <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="mr-1 h-4 w-4" />
            Excluir campanha
          </Button>
        </div>
      )}

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir campanha?</DialogTitle>
            <DialogDescription>
              Esta ação apaga a campanha <strong>{initial.name}</strong> e todos os items associados. Não dá pra desfazer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button variant="destructive" onClick={onDelete} disabled={pending}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
