// @vitest-environment happy-dom
import { useCallback, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { GroupedTable } from "@/components/widgets/GroupedTable";
import { groupedTaskColumns, groupedTaskGroups, type GroupedTaskRow } from "@/components/widgets/fixtures/grouped-table";

afterEach(cleanup);

const getRowId = (row: GroupedTaskRow) => row.id;
const getRowLabel = (row: GroupedTaskRow) => row.tarea;

/** A table with its selection in state; `renders` counts how many times each row's cells were rendered. */
function Harness({ renders }: { renders: Map<string, number> }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // Counting inside `renderCell` counts the renders of the row that owns the cell (the first column only).
  const renderCell = useCallback(
    (columnKey: string, row: GroupedTaskRow) => {
      if (columnKey === groupedTaskColumns[0].key) renders.set(row.id, (renders.get(row.id) ?? 0) + 1);
      return undefined;
    },
    [renders],
  );
  return (
    <GroupedTable<GroupedTaskRow>
      label="Tareas"
      columns={groupedTaskColumns}
      groups={groupedTaskGroups}
      getRowId={getRowId}
      getRowLabel={getRowLabel}
      renderCell={renderCell}
      selectable
      selectedIds={selected}
      onSelectionChange={setSelected}
    />
  );
}

describe("GroupedTable re-renders (#1312)", () => {
  it("toggling one row's selection re-renders only that row", () => {
    const renders = new Map<string, number>();
    render(<Harness renders={renders} />);
    expect(renders.size).toBeGreaterThan(1);
    const before = new Map(renders);

    const [first] = screen.getAllByRole("checkbox").slice(1);
    const firstId = Array.from(before.keys())[0];
    fireEvent.click(first);

    expect(document.querySelectorAll("[data-selected]")).toHaveLength(1);
    for (const [id, count] of before) {
      const after = renders.get(id) ?? 0;
      if (id === firstId) expect(after).toBeGreaterThan(count);
      else expect(after, `row ${id}`).toBe(count);
    }
  });
});
