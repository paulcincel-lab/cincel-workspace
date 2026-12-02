import { Skeleton } from "@/components/ui/shadcn/skeleton";

/**
 * `/proyectos/[id]` loading state (Resumen): the header and tabs, then the
 * 3-column grid of the Resumen (progress card over two columns and the
 * photos, three info cards, three charts and the activity across the bottom).
 */
export default function ProyectoResumenLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only" role="status">
        Cargando el proyecto…
      </span>
      <div className="flex flex-col gap-3" aria-hidden="true">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <div className="flex gap-4 border-b border-border pb-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-4 w-16" />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-3" aria-hidden="true">
        <Skeleton className="h-[230px] rounded-[14px] lg:col-span-2" />
        <Skeleton className="h-[230px] rounded-[14px]" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-[260px] rounded-[14px]" />
        ))}
        <Skeleton className="h-40 rounded-[14px] lg:col-span-3" />
      </div>
    </div>
  );
}
