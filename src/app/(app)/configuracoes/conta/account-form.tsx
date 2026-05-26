"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock } from "lucide-react";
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
import {
  REQUIRED_ACCOUNT_FIELDS,
  type RequiredAccountField,
} from "@/lib/account-onboarding";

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

const REQUIRED_SET = new Set<string>(REQUIRED_ACCOUNT_FIELDS);

function Field({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  className,
  maxLength,
  required,
  readOnly,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  className?: string;
  maxLength?: number;
  required?: boolean;
  readOnly?: boolean;
  hint?: React.ReactNode;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={id} className="flex items-center gap-1.5">
        <span>
          {label}
          {required && <span className="ml-1 text-destructive">*</span>}
        </span>
        {readOnly && <Lock className="h-3 w-3 text-muted-foreground" />}
      </Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        readOnly={readOnly}
        className={readOnly ? "bg-muted text-muted-foreground cursor-not-allowed" : undefined}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function AccountForm({
  initial,
  onboardingComplete,
}: {
  initial: AccountFields;
  onboardingComplete: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<FormState>(toFormState(initial));
  const [pending, setPending] = useState(false);

  // CNPJ é write-once. Quando o initial já vem com valor, o campo fica
  // readonly e qualquer edição precisa passar pelo suporte (futuro).
  const cnpjLocked = Boolean(initial.cnpj?.trim());

  // Lista de obrigatórios que ainda faltam pra mostrar o banner / desabilitar.
  const missing = REQUIRED_ACCOUNT_FIELDS.filter(
    (key) => !state[key as keyof FormState]?.trim(),
  );

  function update<K extends keyof FormState>(key: K, value: string) {
    setState((s) => ({ ...s, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!state.name.trim()) {
      toast.error("Identificador curto é obrigatório.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state),
      });
      const json = (await res.json()) as {
        error?: string;
        issues?: { fieldErrors?: Record<string, string[]> };
      };
      if (!res.ok) {
        const fieldErrors = json.issues?.fieldErrors;
        if (fieldErrors && Object.keys(fieldErrors).length > 0) {
          const details = Object.entries(fieldErrors)
            .map(([field, msgs]) => `${field}: ${msgs?.join(", ")}`)
            .join(" · ");
          throw new Error(`${json.error ?? "Falha ao salvar"} — ${details}`);
        }
        throw new Error(json.error ?? "Falha ao salvar");
      }
      toast.success(
        missing.length === 0
          ? "Conta liberada — todos os campos obrigatórios preenchidos."
          : "Dados da conta atualizados",
      );
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  function isRequired(key: keyof FormState): boolean {
    return REQUIRED_SET.has(key as string);
  }

  return (
    <form className="mx-auto max-w-4xl space-y-6" onSubmit={onSubmit}>
      {!onboardingComplete && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardHeader>
            <CardTitle className="text-destructive">Conta ainda não liberada</CardTitle>
            <CardDescription>
              {missing.length === 0 ? (
                <>
                  Todos os campos obrigatórios estão preenchidos. Clique em{" "}
                  <strong>Salvar</strong> no final da página pra liberar o uso do sistema.
                </>
              ) : (
                <>
                  Preencha os campos marcados com{" "}
                  <span className="text-destructive">*</span> pra liberar o uso do sistema.{" "}
                  {missing.length}{" "}
                  {missing.length === 1 ? "campo pendente" : "campos pendentes"}.
                </>
              )}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-primary">Empresa</CardTitle>
          <CardDescription>
            Dados PJ — usados em cobranças e exibição.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field
            id="tradeName"
            label="Nome fantasia"
            value={state.tradeName}
            onChange={(v) => update("tradeName", v)}
            placeholder="Ex.: Bruen Acabamentos"
            required={isRequired("tradeName")}
          />
          <Field
            id="legalName"
            label="Razão social"
            value={state.legalName}
            onChange={(v) => update("legalName", v)}
            placeholder="Ex.: Bruen Acabamentos LTDA"
            required={isRequired("legalName")}
          />
          <Field
            id="cnpj"
            label="CNPJ"
            value={state.cnpj}
            onChange={(v) => update("cnpj", v)}
            placeholder="00.000.000/0000-00"
            maxLength={20}
            required={isRequired("cnpj")}
            readOnly={cnpjLocked}
            hint={
              cnpjLocked
                ? "CNPJ não pode ser alterado. Entre em contato com o suporte."
                : "Atenção: depois de salvo, não dá pra alterar sem suporte."
            }
          />
          <Field
            id="stateRegistration"
            label="Inscrição estadual"
            value={state.stateRegistration}
            onChange={(v) => update("stateRegistration", v)}
            placeholder="Isento, se for o caso"
            maxLength={40}
            required={isRequired("stateRegistration")}
          />
          <Field
            id="companyEmail"
            label="Email da empresa"
            value={state.companyEmail}
            onChange={(v) => update("companyEmail", v)}
            placeholder="contato@empresa.com"
            type="email"
            required={isRequired("companyEmail")}
          />
          <Field
            id="companyPhone"
            label="Telefone da empresa"
            value={state.companyPhone}
            onChange={(v) => update("companyPhone", v)}
            placeholder="(11) 0000-0000"
            required={isRequired("companyPhone")}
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
            required={isRequired("addressZip")}
          />
          <Field
            id="addressStreet"
            label="Logradouro"
            value={state.addressStreet}
            onChange={(v) => update("addressStreet", v)}
            placeholder="Rua, avenida..."
            className="md:col-span-3"
            required={isRequired("addressStreet")}
          />
          <Field
            id="addressNumber"
            label="Número"
            value={state.addressNumber}
            onChange={(v) => update("addressNumber", v)}
            maxLength={20}
            className="md:col-span-1"
            required={isRequired("addressNumber")}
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
            required={isRequired("addressNeighborhood")}
          />
          <Field
            id="addressCity"
            label="Cidade"
            value={state.addressCity}
            onChange={(v) => update("addressCity", v)}
            className="md:col-span-4"
            required={isRequired("addressCity")}
          />
          <Field
            id="addressState"
            label="UF"
            value={state.addressState}
            onChange={(v) => update("addressState", v.toUpperCase())}
            maxLength={2}
            placeholder="SP"
            className="md:col-span-2"
            required={isRequired("addressState")}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-primary">Responsável</CardTitle>
          <CardDescription>
            Pessoa física que respondeu pelo contrato.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field
            id="responsibleName"
            label="Nome completo"
            value={state.responsibleName}
            onChange={(v) => update("responsibleName", v)}
            required={isRequired("responsibleName")}
          />
          <Field
            id="responsibleCpf"
            label="CPF"
            value={state.responsibleCpf}
            onChange={(v) => update("responsibleCpf", v)}
            placeholder="000.000.000-00"
            maxLength={20}
            required={isRequired("responsibleCpf")}
          />
          <Field
            id="responsibleEmail"
            label="Email pessoal"
            value={state.responsibleEmail}
            onChange={(v) => update("responsibleEmail", v)}
            type="email"
            required={isRequired("responsibleEmail")}
          />
          <Field
            id="responsiblePhone"
            label="Telefone"
            value={state.responsiblePhone}
            onChange={(v) => update("responsiblePhone", v)}
            placeholder="(11) 00000-0000"
            required={isRequired("responsiblePhone")}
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
