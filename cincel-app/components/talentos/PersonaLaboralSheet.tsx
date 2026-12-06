"use client";

import { useState } from "react";

import { FormSheet } from "@/components/patterns/FormSheet";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Label } from "@/components/ui/shadcn/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { updatePersonaLaboralAction } from "@/lib/actions/talentos-actions";
import { useActionMutation } from "@/lib/query/mutation";
import { qk } from "@/lib/query/keys";
import { usePersonasUi } from "@/lib/stores/personas-ui";
import { CONTRACT_TYPES, CONTRACT_TYPE_LABEL, type ContractType } from "@/lib/types/talentos-v2";

/**
 * "Editar" of the worker profile (#1282): a sheet with the Información laboral
 * field that is edited here, the tipo de contrato. Open state lives in
 * `usePersonasUi`; the write refreshes the profile and the overview.
 */
export type PersonaLaboralSheetProps = {
  staffId: string;
  name: string;
  contractType: ContractType | null;
};

const NONE = "__none__";
const ITEMS: Record<string, string> = {
  [NONE]: "Sin especificar",
  ...Object.fromEntries(CONTRACT_TYPES.map((type) => [type, CONTRACT_TYPE_LABEL[type]])),
};

export function PersonaLaboralSheet(props: PersonaLaboralSheetProps) {
  const open = usePersonasUi((s) => s.perfilEditOpen);
  const setOpen = usePersonasUi((s) => s.setPerfilEditOpen);
  // The form remounts per open so it always starts from the saved value.
  return open ? <Form key="open" {...props} onClose={() => setOpen(false)} /> : null;
}

function Form({ staffId, name, contractType, onClose }: PersonaLaboralSheetProps & { onClose(): void }) {
  const [value, setValue] = useState<string>(contractType ?? NONE);
  const save = useActionMutation(updatePersonaLaboralAction, {
    invalidate: [qk.personas.perfil(staffId), ["personas", "overview"]],
    successToast: "Información laboral actualizada",
    onFormError: () => undefined,
  });

  return (
    <FormSheet
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Editar información laboral"
      description={name}
      submitLabel="Guardar"
      pending={save.isPending}
      onSubmit={async () => {
        await save.mutateAsync({ staffId, contractType: value === NONE ? null : (value as ContractType) });
        onClose();
      }}
    >
      <FormField>
        <Label className="mb-2 block">Tipo de contrato</Label>
        <Select items={ITEMS} value={value} onValueChange={(next) => setValue((next as string | null) ?? NONE)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Sin especificar</SelectItem>
            {CONTRACT_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {CONTRACT_TYPE_LABEL[type]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
    </FormSheet>
  );
}
