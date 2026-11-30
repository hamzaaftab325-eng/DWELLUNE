import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/ui/ui";
import { requireUiPreview } from "../access";
import { OwnerPanels } from "./owner-panels";
import "./owner.css";

export async function generateMetadata(): Promise<Metadata> {
  await requireUiPreview();
  return { title: "Owner workspace preview | Dwellune" };
}

export default async function OwnerPreview() {
  await requireUiPreview();

  return (
    <div className="owner-shell">
      <header className="owner-header">
        <Container className="owner-header-inner">
          <p className="owner-brand">Dwellune</p>
          <Link className="owner-back" href="/ui-preview">Component preview</Link>
        </Container>
      </header>
      <Container className="owner-layout">
        <aside className="owner-sidebar">
          <nav aria-label="Owner preview navigation">
            <ul>
              <li><a href="#main" aria-current="page">Overview</a></li>
              <li><a href="#workspace">Workspace</a></li>
            </ul>
          </nav>
        </aside>
        <main id="main" tabIndex={-1} className="owner-main">
          <h1 className="display-heading">Owner workspace</h1>
          <p className="owner-description">Local preview of the catalog and order management layout.</p>
          <OwnerPanels />
        </main>
      </Container>
    </div>
  );
}
