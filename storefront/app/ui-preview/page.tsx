import type { Metadata } from "next";
import { requireUiPreview } from "./access";
import { Workbench } from "./workbench";

export async function generateMetadata(): Promise<Metadata> {
  await requireUiPreview();
  return {
    title: "Component workbench | Dwellune",
    robots: { index: false, follow: false },
  };
}

export default async function UiPreviewPage() {
  await requireUiPreview();
  return <Workbench />;
}
