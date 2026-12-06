"use client";

import Link from "next/link";
import { Briefcase, Pencil } from "lucide-react";

import { Button } from "@/components/ui/shadcn/button";
import { InfoCard } from "@/components/widgets/InfoCard";
import { WORKSPACE_TIME_ZONE, zonedIsoDate } from "@/lib/dates/zoned-formatters";
import { antiguedadLabel, formatProfileDate } from "@/lib/personas-v2/perfil-format";
import { usePersonasUi } from "@/lib/stores/personas-ui";
import { CONTRACT_TYPE_LABEL, type PersonaPerfil } from "@/lib/types/talentos-v2";

/**
 * Información laboral (#1282, slide 12): antigüedad, fecha de ingreso, tipo de
 * contrato, área and reporta a. "Editar" opens the profile's edit sheet and
 * only shows for who can edit.
 */
export type InformacionLaboralCardProps = {
  perfil: Pick<PersonaPerfil, "id" | "area" | "puesto" | "laboral" | "can">;
  className?: string;
};

export function InformacionLaboralCard({ perfil, className }: InformacionLaboralCardProps) {
  const { laboral, area, can } = perfil;
  const setPerfilEditOpen = usePersonasUi((s) => s.setPerfilEditOpen);
  const today = zonedIsoDate(new Date(), WORKSPACE_TIME_ZONE);

  return (
    <InfoCard
      className={className}
      title="Información laboral"
      icon={Briefcase}
      action={
        can.edit ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setPerfilEditOpen(true)}>
            <Pencil aria-hidden="true" />
            Editar
          </Button>
        ) : undefined
      }
      rows={[
        { term: "Antigüedad", value: antiguedadLabel(laboral.hireDate, today) },
        { term: "Fecha de ingreso", value: formatProfileDate(laboral.hireDate) },
        { term: "Tipo de contrato", value: laboral.contractType ? CONTRACT_TYPE_LABEL[laboral.contractType] : "—" },
        { term: "Área", value: area ?? "—" },
        {
          term: "Reporta a",
          value: laboral.leader ? (
            <Link href={`/personas/equipo/${laboral.leader.id}`} className="underline-offset-4 hover:underline">
              {laboral.leader.name}
            </Link>
          ) : (
            "—"
          ),
        },
      ]}
    />
  );
}
