"use client";

import { lazy, Suspense } from "react";

import type { LocationHoursChartProps } from "./LocationHoursChart";

/** Lazy wrapper of `LocationHoursChart`: recharts ships as its own chunk, and the fallback keeps the chart's box. */
const LocationHoursChart = lazy(() => import("./LocationHoursChart"));

export function LazyLocationHoursChart(props: LocationHoursChartProps) {
  return (
    <Suspense fallback={<div data-slot="chart-placeholder" className="h-64 w-full" />}>
      <LocationHoursChart {...props} />
    </Suspense>
  );
}
