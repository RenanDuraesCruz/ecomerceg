"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AccountFields = {
  name: string;
  legalName: string | null;
  tradeName: string | null;
  cnpj: string | null;
  stateRegistration: string | null;
  companyEmail: string | null;
  companyPhone: string | null;
  website: string | null;
  addressZip: string | null;
  addressStreet: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  addressNeighborhood: string | null;
  addressCity: string | null;
  addressState: string | null;
  responsibleName: string | null;
  responsibleCpf: string | null;
  responsibleEmail: string | null;
  responsiblePhone: string | null;
  billingEmail: string | null;
};

type FormState = Record<keyof AccountFields, string>;

function toFormState(a: AccountFields): FormState {
  const out = {} as FormState;
  for (const [k, v] of Object.entries(a)) {
    out[k as keyof AccountFields] = v ?? "";
  }
  return out;
}

function Field({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  className,
  maxLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  className?: string;
  maxLength?: number;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
      />
    </div>
  );
}

export function AccountForm({ initial }: { initial: AccountFields }) {
  const router = useRouter();
  const [state, setState] = useState<FormState>(toFormState(initial));
  const [pending, setPending] = useState(false);

  function update<K extends keyof FormState>(key: K, value: string) {
    setState((s) => ({ ...s, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!state.name.trim()) {
      toast.error("Nome curto da conta é obrigatório.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha ao salvar");
      toast.success("Dados da conta atualizados");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="mx-auto max-w-4xl space-y-6" onSubmit={onSubmit}>
      <Card>
        <CardHeader>
          <CardTitle className="text-primary">Empresa</CardTitle>
          <CardDescription>
            Dados PJ — usados em cobranças e exibição (nome fantasia aparece no
            convite de funcionários, subdomínio e topbar).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field
            id="tradeName"
            label="Nome fantasia"
            value={state.tradeName}
            onChange={(v) => update("tradeName", v)}
            placeholder="Ex.: Bruen Acabamentos"
          />
          <Field
            id="legalName"
            label="Razão social"
            value={state.legalName}
            onChange={(v) => update("legalName", v)}
            placeholder="Ex.: Bruen Acabamentos LTDA"
          />
          <Field
            id="cnpj"
            label="CNPJ"
            value={state.cnpj}
            onChange={(v) => update("cnpj", v)}
            placeholder="00.000.000/0000-00"
            maxLength={20}
          />
          <Field
            id="stateRegistration"
            label="Inscrição estadual"
            value={state.stateRegistration}
            onChange={(v) => update("stateRegistration", v)}
            placeholder="Isento, se for o caso"
            maxLength={40}
          />
          <Field
            id="companyEmail"
            label="Email da empresa"
            value={state.companyEmail}
            onChange={(v) => update("companyEmail", v)}
            placeholder="contato@empresa.com"
            type="email"
          />
          <Field
            id="companyPhone"
            label="Telefone da empresa"
            value={state.companyPhone}
            onChange={(v) => update("companyPhone", v)}
            placeholder="(11) 0000-0000"
          />
          <Field
            id="website"
            label="Site"
            value={state.website}
            onChange={(v) => update("website", v)}
            placeholder="https://"
            className="md:col-span-2"
          />
          <Field
            id="name"
            label="Identificador curto"
            value={state.name}
            onChange={(v) => update("name", v)}
            placeholder="Usado quando o nome fantasia não está preenchido"
            className="md:col-span-2"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-primary">Endereço</CardTitle>
          <CardDescription>Endereço fiscal da empresa.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-6">
          <Field
            id="addressZip"
            label="CEP"
            value={state.addressZip}
            onChange={(v) => update("addressZip", v)}
            placeholder="00000-000"
            maxLength={10}
            className="md:col-span-2"
          />
          <Field
            id="addressStreet"
            label="Logradouro"
            value={state.addressStreet}
            onChange={(v) => update("addressStreet", v)}
            placeholder="Rua, avenida..."
            className="md:col-span-3"
          />
          <Field
            id="addressNumber"
            label="Número"
            value={state.addressNumber}
            onChange={(v) => update("addressNumber", v)}
            maxLength={20}
            className="md:col-span-1"
          />
          <Field
            id="addressComplement"
            label="Complemento"
            value={state.addressComplement}
            onChange={(v) => update("addressComplement", v)}
            placeholder="Sala, andar..."
            className="md:col-span-3"
          />
          <Field
            id="addressNeighborhood"
            label="Bairro"
            value={state.addressNeighborhood}
            onChange={(v) => update("addressNeighborhood", v)}
            className="md:col-span-3"
          />
          <Field
            id="addressCity"
            label="Cidade"
            value={state.addressCity}
            onChange={(v) => update("addressCity", v)}
            className="md:col-span-4"
          />
          <Field
            id="addressState"
            label="UF"
            value={state.addressState}
            onChange={(v) => update("addressState", v.toUpperCase())}
            maxLength={2}
            placeholder="SP"
            className="md:col-span-2"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-primary">Responsável</CardTitle>
          <CardDescription>
            Pessoa física que respondeu pelo contrato. Pode ser diferente do
            usuário operacional.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field
            id="responsibleName"
            label="Nome completo"
            value={state.responsibleName}
            onChange={(v) => update("responsibleName", v)}
          />
          <Field
            id="responsibleCpf"
            label="CPF"
            value={state.responsibleCpf}
            onChange={(v) => update("responsibleCpf", v)}
            placeholder="000.000.000-00"
            maxLength={20}
          />
          <Field
            id="responsibleEmail"
            label="Email pessoal"
            value={state.responsibleEmail}
            onChange={(v) => update("responsibleEmail", v)}
            type="email"
          />
          <Field
            id="responsiblePhone"
            label="Telefone"
            value={state.responsiblePhone}
            onChange={(v) => update("responsiblePhone", v)}
            placeholder="(11) 00000-0000"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-primary">Faturamento</CardTitle>
          <CardDescription>
            Email pra envio de notas fiscais e cobranças (separado do email
            empresarial). Se vazio, usamos o email do responsável.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Field
            id="billingEmail"
            label="Email de cobrança"
            value={state.billingEmail}
            onChange={(v) => update("billingEmail", v)}
            type="email"
          />
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Salvar
        </Button>
      </div>
    </form>
  );
}
