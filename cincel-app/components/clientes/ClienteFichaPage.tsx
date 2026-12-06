"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  Ellipsis,
  FileText,
  FolderOpen,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  Trash2,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";

import { ClienteCambios } from "@/components/clientes/ClienteCambios";
import { ClienteContactos } from "@/components/clientes/ClienteContactos";
import { ClienteContactoSheet } from "@/components/clientes/ClienteContactoSheet";
import { ClienteDocumentos } from "@/components/clientes/ClienteDocumentos";
import { ClienteFormDialog } from "@/components/clientes/ClienteFormDialog";
import { ClienteNotas } from "@/components/clientes/ClienteNotas";
import { ClienteProyectos } from "@/components/clientes/ClienteProyectos";
import { ClienteResumen } from "@/components/clientes/ClienteResumen";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button, buttonVariants } from "@/components/ui/shadcn/button";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/shadcn/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/shadcn/dropdown-menu";
import { ConfirmDeleteDialog } from "@/components/widgets/ConfirmDeleteDialog";
import { SectionTabs, type SectionTabItem } from "@/components/widgets/SectionTabs";
import { deleteContactAction } from "@/lib/actions/contacts-actions";
import { archiveClientAction, restoreClientAction } from "@/lib/actions/clientes-actions";
import {
  CLIENTE_FICHA_TABS,
  CLIENTE_FICHA_TAB_LABEL,
  clienteFichaHref,
  mailtoHref,
  telHref,
  type ClienteFichaTab,
} from "@/lib/clientes-v2/ficha-format";
import { useActionMutation } from "@/lib/query/mutation";
import { clienteFichaOptions, clienteNotasOptions, CLIENTES_PREFIX } from "@/lib/query/options/clientes-v2";
import { CATALOG_CONTACTS_PREFIX, PERSONAS_CONTACTS_PREFIX } from "@/lib/query/options/personas";
import { useClientesUi } from "@/lib/stores/clientes-ui";
import { CLIENTE_KIND_HEADER_LABEL, type ClienteFicha } from "@/lib/types/clientes-v2";
import { cn } from "@/lib/utils";

/**
 * The client page `/clientes/[id]` (#1275, slide 15): breadcrumb, header with
 * the photo, name, kind, mail and phone pills, "Editar cliente" and the `⋯`
 * menu, then the tabs Resumen, Proyectos, Documentos, Contactos and Notas
 * (`?tab=`). Reads `qk.clientes.ficha(id)`, which the page prefetches. The
 * drawer of the old Clientes tab is not used here; the Bitácora is the
 * "Cambios" block of the Notas tab.
 */
export type ClienteFichaPageProps = {
  clientId: string;
  /** The tab from `?tab=`. */
  tab: ClienteFichaTab;
  className?: string;
};

export const CLIENTE_TABS_LABEL = "Secciones del cliente";

const TAB_ICON: Record<ClienteFichaTab, LucideIcon> = {
  resumen: User,
  proyectos: FolderOpen,
  documentos: FileText,
  contactos: Users,
  notas: MessageSquare,
};

function NotFound() {
  return (
    <div data-slot="cliente-not-found" className="flex flex-col items-start gap-3">
      <h1 className="text-2xl font-semibold">Cliente no encontrado</h1>
      <p className="text-sm text-muted-foreground">No existe un cliente con este identificador o no tienes acceso a él.</p>
      <Link href="/clientes" className={buttonVariants()}>
        Volver a clientes
      </Link>
    </div>
  );
}

function Pill({ href, icon: Icon, label, text }: { href: string; icon: LucideIcon; label: string; text: string }) {
  return (
    <a
      href={href}
      aria-label={`${label}: ${text}`}
      className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1.5 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{text}</span>
    </a>
  );
}

function ClientePhoto({ name, src }: { name: string; src: string | null }) {
  const box = "h-24 w-36 shrink-0 rounded-lg sm:h-28 sm:w-44";
  if (!src) {
    return (
      <span
        data-slot="cliente-photo"
        role="img"
        aria-label={`Foto de ${name}`}
        className={cn(box, "flex items-center justify-center bg-muted text-3xl font-semibold text-muted-foreground")}
      >
        <span aria-hidden="true">{name.trim().slice(0, 2).toUpperCase()}</span>
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the cover route serves a fixed-size thumbnail
    <img
      data-slot="cliente-photo"
      src={src.replace(/([?&])w=\d+/, "$1w=640")}
      alt={`Foto de ${name}`}
      width={176}
      height={112}
      className={cn(box, "object-cover")}
    />
  );
}

/** The Notas tab: every note (`qk.clientes.notas(id)`, prefetched by the page) and the Cambios below it. */
function NotasTab({ clientId }: { clientId: string }) {
  const { data } = useSuspenseQuery(clienteNotasOptions(clientId));
  return (
    <div className="flex flex-col gap-6">
      <ClienteNotas clientId={clientId} notes={data.notes} total={data.notes.length} variant="tab" />
      <ClienteCambios clientId={clientId} />
    </div>
  );
}

function FichaActions({ ficha }: { ficha: ClienteFicha }) {
  const router = useRouter();
  const confirmDelete = useClientesUi((s) => s.contactoToDelete === ficha.id);
  const { openClienteForm, askDeleteContacto } = useClientesUi.getState();
  const afterWrite = [CLIENTES_PREFIX, PERSONAS_CONTACTS_PREFIX, CATALOG_CONTACTS_PREFIX];

  const archive = useActionMutation(() => archiveClientAction({ id: ficha.id }), {
    invalidate: afterWrite,
    successToast: "Cliente archivado",
  });
  const restore = useActionMutation(() => restoreClientAction({ id: ficha.id }), {
    invalidate: afterWrite,
    successToast: "Cliente restaurado",
  });
  const remove = useActionMutation(() => deleteContactAction(ficha.id), {
    invalidate: afterWrite,
    successToast: "Cliente eliminado",
  });

  const canMenu = ficha.can.archive || ficha.can.delete;
  return (
    <div className="flex items-center gap-2">
      {ficha.can.edit ? (
        <Button type="button" onClick={() => openClienteForm(ficha.id)}>
          <Pencil aria-hidden="true" />
          Editar cliente
        </Button>
      ) : null}
      {canMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" size="icon" aria-label="Más acciones" />}>
            <Ellipsis aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-max min-w-40">
            {ficha.can.archive && !ficha.archivedAt ? (
              <DropdownMenuItem
                onClick={() => archive.mutate(undefined, { onSuccess: () => router.push("/clientes") })}
              >
                <Archive aria-hidden="true" />
                Archivar
              </DropdownMenuItem>
            ) : null}
            {ficha.can.archive && ficha.archivedAt ? (
              <DropdownMenuItem onClick={() => restore.mutate(undefined)}>
                <ArchiveRestore aria-hidden="true" />
                Restaurar
              </DropdownMenuItem>
            ) : null}
            {ficha.can.delete ? (
              <>
                {ficha.can.archive ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem variant="destructive" onClick={() => askDeleteContacto(ficha.id)}>
                  <Trash2 aria-hidden="true" />
                  Eliminar
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <ConfirmDeleteDialog
        open={confirmDelete}
        onOpenChange={(open) => {
          if (!open) askDeleteContacto(null);
        }}
        title={`¿Eliminar a ${ficha.name}?`}
        description="El cliente deja de aparecer en el directorio. Sus proyectos no se eliminan."
        pending={remove.isPending}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              askDeleteContacto(null);
              router.push("/clientes");
            },
          })
        }
      />
    </div>
  );
}

export function ClienteFichaPage({ clientId, tab, className }: ClienteFichaPageProps) {
  const { data: ficha } = useSuspenseQuery(clienteFichaOptions(clientId));
  const clienteForm = useClientesUi((s) => s.clienteForm);
  if (!ficha) return <NotFound />;

  const mail = mailtoHref(ficha.email);
  const tel = telHref(ficha.phone);
  const items: SectionTabItem[] = CLIENTE_FICHA_TABS.map((id) => ({
    id,
    label: CLIENTE_FICHA_TAB_LABEL[id],
    href: clienteFichaHref(ficha.id, id),
    icon: TAB_ICON[id],
  }));

  return (
    <div data-slot="cliente-ficha" className={cn("flex flex-col gap-6", className)}>
      <Breadcrumb aria-label="Ruta">
        <BreadcrumbList className="text-sm">
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/clientes" />}>Clientes</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{ficha.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <header className="flex flex-wrap items-start gap-4 sm:gap-6">
        <ClientePhoto name={ficha.name} src={ficha.coverUrl} />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 text-3xl font-bold tracking-tight [overflow-wrap:anywhere]">{ficha.name}</h1>
              {ficha.archivedAt ? <Badge variant="outline">Archivado</Badge> : null}
            </div>
            <p className="text-base text-muted-foreground">{CLIENTE_KIND_HEADER_LABEL[ficha.kind]}</p>
          </div>
          {mail || tel ? (
            <div className="flex flex-wrap gap-2">
              {mail && ficha.email ? <Pill href={mail} icon={Mail} label="Correo" text={ficha.email} /> : null}
              {tel && ficha.phone ? <Pill href={tel} icon={Phone} label="Teléfono" text={ficha.phone} /> : null}
            </div>
          ) : null}
        </div>
        <FichaActions ficha={ficha} />
      </header>

      <SectionTabs items={items} current={tab} ariaLabel={CLIENTE_TABS_LABEL} />

      {tab === "resumen" ? <ClienteResumen ficha={ficha} /> : null}
      {tab === "proyectos" ? <ClienteProyectos name={ficha.name} projects={ficha.projects} /> : null}
      {tab === "documentos" ? <ClienteDocumentos documents={ficha.documents} /> : null}
      {tab === "contactos" ? <ClienteContactos clientId={ficha.id} contacts={ficha.contacts} canEdit={ficha.can.edit} /> : null}
      {tab === "notas" ? <NotasTab clientId={ficha.id} /> : null}

      <ClienteContactoSheet clientId={ficha.id} contacts={ficha.contacts} />
      <ClienteFormDialog clientId={clienteForm} giros={ficha.info.industry ? [ficha.info.industry] : []} />
    </div>
  );
}
