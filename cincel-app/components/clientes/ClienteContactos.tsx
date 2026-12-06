"use client";

import Link from "next/link";
import { Mail, Phone, Plus } from "lucide-react";

import { useSaveContactos } from "@/components/clientes/use-cliente-contactos";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button, buttonVariants } from "@/components/ui/shadcn/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { ConfirmDeleteDialog } from "@/components/widgets/ConfirmDeleteDialog";
import { RowActionsMenu } from "@/components/widgets/RowActionsMenu";
import type { TableRowAction } from "@/components/widgets/table-rows";
import {
  clienteFichaHref,
  contactosAfterMakePrimary,
  contactosAfterRemove,
  mailtoHref,
  sortContactos,
  telHref,
} from "@/lib/clientes-v2/ficha-format";
import { useClientesUi } from "@/lib/stores/clientes-ui";
import type { ClienteContactoPrincipal } from "@/lib/types/clientes-v2";

/**
 * Contacts of a client (#1275): the "Contactos principales" card of the
 * Resumen (mail and phone buttons, "+ Agregar contacto") and the editable
 * list of the Contactos tab. Add and edit open the contact drawer
 * (`ClienteContactoSheet`); the list is saved whole through
 * `setContactPeopleAction`.
 */

/** Contacts shown in the Resumen card. */
export const RESUMEN_CONTACTS_LIMIT = 3;

function ContactButton({ href, icon: Icon, label }: { href: string | null; icon: typeof Mail; label: string }) {
  if (!href) {
    return (
      <Button type="button" variant="outline" size="icon-sm" disabled aria-label={`${label} (no disponible)`}>
        <Icon aria-hidden="true" />
      </Button>
    );
  }
  return (
    <a href={href} aria-label={label} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
      <Icon aria-hidden="true" />
    </a>
  );
}

export function ContactosPrincipalesCard({
  clientId,
  contacts,
  canEdit,
}: {
  clientId: string;
  contacts: ClienteContactoPrincipal[];
  canEdit: boolean;
}) {
  const sorted = sortContactos(contacts);
  const shown = sorted.slice(0, RESUMEN_CONTACTS_LIMIT);
  return (
    <Card data-slot="cliente-contactos-card">
      <CardHeader>
        <CardTitle>
          <h2>Contactos principales</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay contactos.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {shown.map((person) => (
              <li key={person.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{person.name}</span>
                  {person.role ? <span className="block truncate text-xs text-muted-foreground">{person.role}</span> : null}
                </div>
                <ContactButton href={mailtoHref(person.email)} icon={Mail} label={`Escribir a ${person.name}`} />
                <ContactButton href={telHref(person.phone)} icon={Phone} label={`Llamar a ${person.name}`} />
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {canEdit ? (
            <Button type="button" variant="secondary" size="sm" onClick={() => useClientesUi.getState().openContactoSheet("nuevo")}>
              <Plus aria-hidden="true" />
              Agregar contacto
            </Button>
          ) : null}
          {contacts.length > RESUMEN_CONTACTS_LIMIT ? (
            <Link href={clienteFichaHref(clientId, "contactos")} className="text-sm font-medium text-primary hover:underline">
              Ver todos los contactos
            </Link>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

/** The Contactos tab: every contact, with edit, make primary and delete. */
export function ClienteContactos({
  clientId,
  contacts,
  canEdit,
}: {
  clientId: string;
  contacts: ClienteContactoPrincipal[];
  canEdit: boolean;
}) {
  const sorted = sortContactos(contacts);
  const toDelete = useClientesUi((s) => (s.contactoToDelete ? contacts.find((c) => c.id === s.contactoToDelete) ?? null : null));
  const { openContactoSheet, askDeleteContacto } = useClientesUi.getState();
  const save = useSaveContactos(clientId);
  const remove = useSaveContactos(clientId, { successToast: "Contacto eliminado" });

  const actionsFor = (person: ClienteContactoPrincipal): TableRowAction[] => {
    if (!canEdit) return [];
    const list: TableRowAction[] = [{ id: "edit", label: "Editar", onSelect: () => openContactoSheet(person.id) }];
    if (!person.isPrimary) {
      list.push({
        id: "primary",
        label: "Marcar como principal",
        onSelect: () => save.mutate(contactosAfterMakePrimary(contacts, person.id)),
      });
    }
    list.push({ id: "delete", label: "Eliminar", destructive: true, onSelect: () => askDeleteContacto(person.id) });
    return list;
  };

  return (
    <Card data-slot="cliente-contactos">
      <CardHeader>
        <CardTitle>
          <h2>Contactos</h2>
        </CardTitle>
        {canEdit ? (
          <CardAction>
            <Button type="button" variant="secondary" size="sm" onClick={() => openContactoSheet("nuevo")}>
              <Plus aria-hidden="true" />
              Agregar contacto
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay contactos.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nombre</TableHead>
                <TableHead>Puesto</TableHead>
                <TableHead>Correo</TableHead>
                <TableHead>Teléfono</TableHead>
                <TableHead className="w-10">
                  <span className="sr-only">Acciones</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((person) => {
                const mail = mailtoHref(person.email);
                const tel = telHref(person.phone);
                return (
                  <TableRow key={person.id} className="group/row">
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{person.name}</span>
                        {person.isPrimary ? <Badge variant="secondary">Principal</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell>{person.role ?? "—"}</TableCell>
                    <TableCell>
                      {mail && person.email ? (
                        <a href={mail} className="hover:underline">
                          {person.email}
                        </a>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>
                      {tel && person.phone ? (
                        <a href={tel} className="hover:underline">
                          {person.phone}
                        </a>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>
                      <RowActionsMenu rowLabel={person.name} actions={actionsFor(person)} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
      <ConfirmDeleteDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) askDeleteContacto(null);
        }}
        title={toDelete ? `¿Eliminar a ${toDelete.name}?` : "¿Eliminar contacto?"}
        description="El contacto se quita de este cliente."
        pending={remove.isPending}
        onConfirm={() => {
          if (!toDelete) return;
          remove.mutate(contactosAfterRemove(contacts, toDelete.id), { onSuccess: () => askDeleteContacto(null) });
        }}
      />
    </Card>
  );
}
