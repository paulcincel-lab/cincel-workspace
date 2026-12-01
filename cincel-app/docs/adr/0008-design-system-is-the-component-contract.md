# ADR 0008: The Cincel design system is the component contract

Status: Accepted

## Context

The Cincel design system documents the tokens and components of the product, but nothing in the repo pointed to it. The component docs (`COMPONENT-INVENTORY.md`, `COMPONENT-USAGE-GUIDE.md`, `COMPONENT-QUICK-REFERENCE.md`, `ui-highlevel-components.md`) date from September and still describe parts that no longer exist. New work had no single place saying which code component implements each design-system component, so parallel versions of the same part were easy to add.

## Decision

1. The design system is the contract for UI. `docs/design-system.md` is its catalog in code: one row per design-system component with its code path, props, Estilos and the issue that built or extended it.
2. New UI starts from the catalog. A page composes catalog components and does not write per-style markup.
3. A component that is missing is added to the design system and to the catalog in the same PR. A PR that adds a shared component without a catalog row is incomplete.
4. Existing components are extended with a prop or a `cva` variant before a new one is created. The reuse ledger in `docs/specs/redesign/frontend.md` §4.11.1 records each extension.
5. The old component documents carry a "Superseded by `docs/design-system.md`" note and are not rewritten.

## Consequences

- One place to look, and one place to update.
- Design and code stay aligned because both change in one PR.
- Reviewers can reject a duplicate component by pointing to its catalog row.
