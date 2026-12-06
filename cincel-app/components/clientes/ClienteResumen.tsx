"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Calendar, CircleUserRound, ExternalLink, FileText, Globe, Layers, MapPin, Megaphone, Tag, ChartNoAxesColumn } from "lucide-react";

import { ClienteDocumentos } from "@/components/clientes/ClienteDocumentos";
import { ClienteNotas } from "@/components/clientes/ClienteNotas";
import { ClienteProyectosCard } from "@/components/clientes/ClienteProyectos";
import { ContactosPrincipalesCard } from "@/components/clientes/ClienteContactos";
import { Badge } from "@/components/ui/shadcn/badge";
import { InfoCard, type InfoCardRow } from "@/components/widgets/InfoCard";
import { ProgressBar } from "@/components/widgets/ProgressBar";
import {
  CLIENTE_ESTADO_BADGE,
  clienteFichaHref,
  formatRelationSince,
  websiteHref,
  websiteLabel,
} from "@/lib/clientes-v2/ficha-format";
import { CLIENTE_ESTADO_LABEL, type ClienteFicha } from "@/lib/types/clientes-v2";
import { cn } from "@/lib/utils";

/**
 * The Resumen tab (#1275, slide 15): three cards (Información del cliente,
 * Contactos principales, Relación con Cincel), then Proyectos con <cliente>,
 * Documentos del cliente and Notas y seguimiento. Plain shadcn cards; every
 * color comes from the theme.
 */
export type ClienteResumenProps = {
  ficha: ClienteFicha;
  className?: string;
};

/** Documents shown in the Resumen card. */
export const RESUMEN_DOCUMENTS_LIMIT = 3;

const EMPTY = <span className="text-muted-foreground">—</span>;

function text(value: string | null): InfoCardRow["value"] {
  return value ? value : EMPTY;
}

export function InformacionCard({ info }: { info: ClienteFicha["info"] }) {
  const href = websiteHref(info.website);
  const rows: InfoCardRow[] = [
    { icon: Building2, term: "Razón social", value: text(info.legalName) },
    { icon: Tag, term: "Giro", value: text(info.industry) },
    { icon: MapPin, term: "Dirección", value: text(info.address) },
    {
      icon: Globe,
      term: "Sitio web",
      value:
        info.website && href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {websiteLabel(info.website)}
            <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="sr-only">(se abre en una pestaña nueva)</span>
          </a>
        ) : (
          text(info.website)
        ),
    },
  ];
  if (info.acquisitionChannel) rows.push({ icon: Megaphone, term: "Cómo llegó", value: info.acquisitionChannel });
  return <InfoCard title="Información del cliente" rows={rows} />;
}

export function RelacionCard({ relation }: { relation: ClienteFicha["relation"] }) {
  const rows: InfoCardRow[] = [
    { icon: Calendar, term: "Inicio de relación", value: formatRelationSince(relation.since) },
    { icon: Layers, term: "Proyectos realizados", value: <span className="tabular-nums">{relation.projectsDone}</span> },
    { icon: CircleUserRound, term: "Proyectos en curso", value: <span className="tabular-nums">{relation.projectsInProgress}</span> },
    {
      icon: FileText,
      term: "Último proyecto",
      value: relation.lastProject ? (
        <Link href={`/proyectos/${relation.lastProject.id}`} className="hover:underline">
          {relation.lastProject.name}
        </Link>
      ) : (
        EMPTY
      ),
    },
  ];
  if (relation.level !== null) {
    rows.push({
      icon: ChartNoAxesColumn,
      term: "Nivel de relación",
      value: <ProgressBar value={relation.level} label="Nivel de relación" />,
    });
  }
  return (
    <InfoCard
      title="Relación con Cincel"
      rows={rows}
      action={<Badge variant={CLIENTE_ESTADO_BADGE[relation.estado]}>{CLIENTE_ESTADO_LABEL[relation.estado]}</Badge>}
    />
  );
}

export function ClienteResumen({ ficha, className }: ClienteResumenProps) {
  const router = useRouter();
  const documents = ficha.documents;
  const moreDocuments = documents !== null && documents.length > RESUMEN_DOCUMENTS_LIMIT;
  return (
    <div data-slot="cliente-resumen" className={cn("flex flex-col gap-6", className)}>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <InformacionCard info={ficha.info} />
        <ContactosPrincipalesCard clientId={ficha.id} contacts={ficha.contacts} canEdit={ficha.can.edit} />
        <RelacionCard relation={ficha.relation} />
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <ClienteProyectosCard
          className="lg:col-span-3"
          clientId={ficha.id}
          name={ficha.name}
          projects={ficha.projects}
        />
        <div className="flex flex-col gap-4 lg:col-span-2">
          <ClienteDocumentos documents={documents} limit={RESUMEN_DOCUMENTS_LIMIT} />
          {moreDocuments ? (
            <Link
              href={clienteFichaHref(ficha.id, "documentos")}
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Ver todos los documentos
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          ) : null}
          <ClienteNotas clientId={ficha.id} notes={ficha.notes.latest} total={ficha.notes.total} variant="card"
            onViewAll={() => router.push(clienteFichaHref(ficha.id, "notas"))}
          />
        </div>
      </div>
    </div>
  );
}
