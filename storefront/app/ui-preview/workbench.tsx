"use client";

import { type FormEvent, useState } from "react";
import { Dialog, Drawer } from "@/components/ui/overlay";
import {
  ActionLink, Alert, Badge, Button, Container, EmptyState, Input, Select, Skeleton, Stack,
} from "@/components/ui/ui";
import "./workbench.css";

const sections = [
  { id: "actions", label: "Actions" },
  { id: "fields", label: "Form controls" },
  { id: "feedback", label: "Feedback" },
  { id: "overlays", label: "Overlays" },
];

export function Workbench() {
  const [selectedAction, setSelectedAction] = useState("");
  const [nameError, setNameError] = useState("");
  const [viewError, setViewError] = useState("");
  const [saved, setSaved] = useState(false);

  function savePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const missingName = !String(values.get("displayName") ?? "").trim();
    const missingView = !values.get("view");
    setNameError(missingName ? "Enter a display name." : "");
    setViewError(missingView ? "Choose a view." : "");
    setSaved(!missingName && !missingView);

    if (missingName || missingView) {
      const field = form.elements.namedItem(missingName ? "displayName" : "view");
      if (field instanceof HTMLElement) requestAnimationFrame(() => field.focus());
    }
  }

  return (
    <main id="main" tabIndex={-1} className="ui-workbench">
      <Container>
        <header className="workbench-header">
          <div>
            <h1>Component workbench</h1>
            <p>Review Dwellune’s shared controls, feedback, and overlays.</p>
          </div>
          <ActionLink href="/ui-preview/owner" variant="secondary">Owner workspace preview</ActionLink>
        </header>

        <div className="workbench-layout">
          <nav aria-label="Component groups" className="workbench-nav">
            {sections.map(({ id, label }) => (
              <a href={`#${id}`} key={id}>{label}</a>
            ))}
          </nav>

          <Stack gap="large" className="workbench-sections">
            <section id="actions" className="workbench-panel">
              <h2>Actions</h2>
              <div className="workbench-actions">
                <Button onClick={() => setSelectedAction("Primary action selected.")}>Primary action</Button>
                <Button variant="secondary" onClick={() => setSelectedAction("Secondary action selected.")}>
                  Secondary action
                </Button>
                <Button variant="quiet" onClick={() => setSelectedAction("")}>Clear selection</Button>
                <Button disabled>Disabled action</Button>
                <Button loading loadingLabel="Saving">Save</Button>
              </div>
              <p role="status" className="workbench-action-status">{selectedAction}</p>
            </section>

            <section id="fields" className="workbench-panel">
              <h2>Form controls</h2>
              <form onSubmit={savePreview} noValidate className="workbench-form">
                <Input
                  id="workbench-name"
                  name="displayName"
                  label="Display name"
                  hint="Use a short name for the preview."
                  error={nameError || undefined}
                  onChange={() => { setNameError(""); setSaved(false); }}
                  required
                />
                <Select
                  id="workbench-view"
                  name="view"
                  label="View"
                  defaultValue=""
                  error={viewError || undefined}
                  onChange={() => { setViewError(""); setSaved(false); }}
                  required
                >
                  <option value="" disabled>Choose a view</option>
                  <option value="list">List</option>
                  <option value="grid">Grid</option>
                </Select>
                <div className="workbench-form-feedback">
                  <Button type="submit">Save preview</Button>
                  <div role="status">{saved && <Alert tone="success">Preview saved.</Alert>}</div>
                </div>
              </form>
            </section>

            <section id="feedback" className="workbench-panel">
              <h2>Feedback</h2>
              <Stack gap="medium">
                <ul className="workbench-badges" aria-label="Badge variants">
                  <li><Badge>Draft</Badge></li>
                  <li><Badge tone="highlight">Needs review</Badge></li>
                  <li><Badge tone="success">Ready</Badge></li>
                  <li><Badge tone="error">Error</Badge></li>
                </ul>
                <div className="workbench-grid">
                  <Stack gap="small">
                    <h3>Notifications</h3>
                    <Alert tone="neutral">Changes are kept in this preview session.</Alert>
                    <Alert tone="highlight">Review the details before continuing.</Alert>
                    <Alert tone="error">The change could not be saved. Try again.</Alert>
                  </Stack>
                  <Stack gap="small">
                    <h3>Loading</h3>
                    <div className="workbench-skeleton" aria-hidden="true">
                      <Skeleton shape="block" />
                      <Skeleton shape="line" />
                      <Skeleton shape="line" />
                    </div>
                  </Stack>
                </div>
                <EmptyState
                  headingLevel={3}
                  title="No results"
                  description="Adjust the view to change what you see."
                  action={<ActionLink variant="quiet" href="#fields">Go to form controls</ActionLink>}
                />
              </Stack>
            </section>

            <section id="overlays" className="workbench-panel">
              <h2>Overlays</h2>
              <div className="workbench-actions">
                <Dialog title="Dialog example" triggerLabel="Open dialog">
                  <p>This dialog keeps keyboard focus inside until it closes.</p>
                </Dialog>
                <Drawer title="Drawer example" triggerLabel="Open drawer">
                  <p>This panel opens beside the page. Close it to return to the opener.</p>
                </Drawer>
              </div>
            </section>
          </Stack>
        </div>
      </Container>
    </main>
  );
}
