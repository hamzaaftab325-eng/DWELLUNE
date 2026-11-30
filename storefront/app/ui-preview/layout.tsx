import type { ReactNode } from "react";
import { requireUiPreview } from "./access";

export const dynamic = "force-dynamic";

export default async function UiPreviewLayout({ children }: Readonly<{ children: ReactNode }>) {
  await requireUiPreview();
  return children;
}
