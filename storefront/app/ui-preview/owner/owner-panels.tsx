"use client";

import { useState } from "react";
import { Alert, Button, EmptyState, Select, Stack } from "@/components/ui/ui";

type Workspace = "catalog" | "orders";

const panels = {
  catalog: {
    label: "Catalog",
    emptyTitle: "No catalog data connected",
    description: "Product management will use the store’s Supabase catalog.",
  },
  orders: {
    label: "Orders",
    emptyTitle: "No order data connected",
    description: "Orders will appear here once the store can accept purchases.",
  },
} satisfies Record<Workspace, { label: string; emptyTitle: string; description: string }>;

export function OwnerPanels() {
  const [selection, setSelection] = useState<Workspace>("catalog");
  const [workspace, setWorkspace] = useState<Workspace>("catalog");
  const active = panels[workspace];

  return (
    <section id="workspace" tabIndex={-1} aria-labelledby="workspace-title" className="owner-workspace">
      <Stack gap="medium">
        <h2 id="workspace-title" className="owner-section-title">Workspace</h2>
        <form
          className="owner-workspace-form"
          onSubmit={(event) => {
            event.preventDefault();
            setWorkspace(selection);
          }}
        >
          <Select
            id="owner-workspace"
            label="Workspace view"
            value={selection}
            onChange={(event) => setSelection(event.target.value === "orders" ? "orders" : "catalog")}
          >
            <option value="catalog">Catalog</option>
            <option value="orders">Orders</option>
          </Select>
          <Button variant="primary" type="submit">Show view</Button>
        </form>
        <Alert heading={`${active.label} view`} announce>This preview uses the shared owner layout.</Alert>
        <EmptyState headingLevel={3} title={active.emptyTitle} description={active.description} />
      </Stack>
    </section>
  );
}
