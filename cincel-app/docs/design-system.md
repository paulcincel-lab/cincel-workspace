# Cincel design system in code

The Cincel design system is the visual contract for every screen: [Cincel design system](https://claude.ai/artifact/1XSbxkFNtTdDG8qxNNRpLz). This page says which code component implements each design-system component. New UI starts here (see [ADR 0008](adr/0008-design-system-is-the-component-contract.md)).

It replaces `COMPONENT-INVENTORY.md`, `COMPONENT-USAGE-GUIDE.md`, `COMPONENT-QUICK-REFERENCE.md` and `ui-highlevel-components.md`.

## Rules

- Start from a row below. If the component you need is not listed, add it to the design system and to this catalog in the same PR.
- Extend an existing component with a prop or a `cva` variant before creating a new one. Plain shadcn, no custom-colored wrappers or `className` reskins.
- Per-style markup (Visual, Esencial, Analítico) lives only in `components/widgets/*`, through `StyleView`. Pages pass one data shape and never branch on the Estilo. Proyectos is the exception: it has one experience and no Estilos (ADR 0004).
- Colors come from tokens, never from fixed palette colors or color literals.

## Tokens

- Source: `lib/ui/themes.ts` (themes azul, cálido and grafito, light and dark).
- Generated CSS: `npm run themes:css`. A drift test fails when the generated file differs from the source.
- Roles used by the Proyectos components: `primary`, `primary-tint`, `primary-border`, `secondary`, `secondary-border`, `muted`, `card`, `chart-1` to `chart-5` and their tints.
- Numbers use the mono font.

## Existing components

| Design system | Code | Props / variants | Estilos | Built or extended by |
|---|---|---|---|---|
| Sidebar | `components/shell/Sidebar.tsx` | nav from `lib/ui/nav.ts`, projects block, user block, Jornada slot | All | Redesign shell; Jornada and Etapas in #1204 |
| Badge | `components/ui/shadcn/badge.tsx` | shadcn `variant` | All | shadcn |
| ChangePill | `Badge` inside `KpiTile` (`components/v2/layout/KpiRow.tsx`, `KpiDelta`) and `TrendCard` | `delta`, `formatKpiDelta`, tone good / bad / neutral | Visual, Analítico | Redesign; reused by #1199 |
| DashboardWidget | `components/widgets/WidgetCard.tsx` | title, action, `view`, loading, empty state | All | Redesign widget kit |
| DonutChart | `components/widgets/charts/DonutChart.tsx` (used by `StatusDonutWidget`, `DistributionWidget`) | slices, center label | Visual | Redesign widget kit |
| LineChart | `components/widgets/LineSeriesWidget.tsx`, `components/widgets/charts/AreaSeriesChart.tsx` | `LineSeries[]`, compact height | Visual, Analítico | Redesign widget kit |
| StatCard | `KpiTile` in `components/v2/layout/KpiRow.tsx`, composed by `components/widgets/KpiWidget.tsx` | label, value, delta, split, caption, `href`, `pressed`; icon and selected in #1199 | All | Redesign; extended by #1199 |
| AreaColorPicker | `components/ajustes/TokenRow.tsx` inside `components/ajustes/ThemeEditor.tsx` | token, value, contrast | Ajustes | Redesign (evolves `PrimaryColorPicker`) |

## Components added for Proyectos v2

| Design system | Code | Props / variants | Estilos | Built or extended by |
|---|---|---|---|---|
| JornadaCard | `components/shell/TimeClock.tsx` in the `Sidebar` Jornada slot | clock state, start and stop | All | planned in #1204 |
| TopBar | `components/shell/TopBar.tsx` | `session`, `searchPlaceholder` | All (desktop, 768 px and up) | planned in #1205 |
| SectionTabs | `components/widgets/SectionTabs.tsx` | `items` (`id`, `label`, `href`, `icon`, `count`), `current`, `countStyle` `"paren"` or `"pill"`, `ariaLabel` | All | #1199; `ProjectSectionNav` is a thin caller (project tabs: Resumen, Cronograma, Archivos, Clientes, Ficha; no Tareas tab, the project's tasks are `/tareas?proyecto=<id>`) |
| KpiTile | `components/v2/layout/KpiRow.tsx` | adds `icon`, `selected`, `href` | All | #1199 |
| TrendCard | `components/widgets/TrendCard.tsx` | `label`, `value`, `unit`, `changePct`, `points`, `rangeLabel` | Visual, Analítico | #1199 |
| FilterBar | `components/patterns/FiltersBar.tsx` | `chips`, `selects`, `search` | All | #1200 |
| ProjectTable | `components/proyectos/ProjectTable.tsx` (columns and cells by the caller: `ProjectsListView` for En proceso, `TerminadosWidget` for Terminados), with `ProjectThumb`, `AvatarGroup` and `ProgressBar` cells | project and terminado rows | the one Proyectos list | built in #1208, #1209 |
| ProgressBar | `components/ui/shadcn/progress.tsx` etapa `tone` variant, `components/v2/status/LoadBar.tsx` | `tone` per etapa slot | All | #1200 |
| AvatarGroup | shadcn `AvatarGroup` and `AvatarGroupCount` with `PersonAvatar`; chips in `components/widgets/MemberChip.tsx` | overlap, "+N" after 4, `onRemove` | All | #1200 |
| ProjectThumb | `components/widgets/ProjectThumb.tsx` | `name`, `src`, `priority` | All | #1200 |
| ProjectProgressCard | `components/widgets/ProjectProgressCard.tsx` | `progress`, `etapa`, `next`, `open`, `overdue`, `footer` | Visual | #1201 |
| PhotoCarousel | `components/widgets/PhotoCarousel.tsx` | `photos`, `viewAllHref`, `canUpload` | Visual | #1201 |
| InfoCard | `components/widgets/InfoCard.tsx` | `title`, `rows` (`icon`, `term`, `value`), `header`, `action` | All | #1201 |
| TeamCard | `components/widgets/TeamCard.tsx` | `manager`, `members`, `level` | All | #1201 |
| NextUpList | `components/widgets/NextUpList.tsx` | `items`, `onToggle`, `onAdd` | All | #1201 |
| ActivityTimeline | `components/widgets/ActivityFeedWidget.tsx` | `orientation` `"vertical"` (default) or `"horizontal"` | All | #1201 |
| Stepper | `components/widgets/Stepper.tsx` | `steps`, `current`, `onStepSelect` | All | #1202; the Google setup and Monday import wizards use it |
| OptionCard | `components/patterns/OptionCard.tsx` over shadcn `radio-group` | `value`, `label`, `icon`, `description` | All | #1202 |
| ChipRadio | `components/patterns/ChipRadio.tsx` over shadcn `radio-group` | `value`, `label` | All | #1202 |
| Dropzone | `components/patterns/Dropzone.tsx` | `accept`, `maxBytes`, `multiple`, `value`, `onFiles`, `error`, `progress` | All | #1202; Soporte attachments and portal uploads use it |

## Adding a component

1. Check this catalog and `components/widgets`, `components/patterns` for something to extend.
2. Add the component to the design system.
3. Add its row here in the same PR (code path, props, Estilos, issue).
