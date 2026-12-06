"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { PrestacionesSettings } from "@/components/talentos/PrestacionesSettings";
import { beneficiosCatalogOptions } from "@/lib/query/options/talentos-v2";

/** Ajustes › Prestaciones: reads the catalog the page prefetched under `qk.personas.beneficios()`. */
export function PrestacionesClient() {
  const { data } = useSuspenseQuery(beneficiosCatalogOptions());
  return <PrestacionesSettings data={data} />;
}
