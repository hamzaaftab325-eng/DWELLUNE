import { headers } from "next/headers";
import { notFound } from "next/navigation";

const loopback = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

export async function requireUiPreview() {
  if (process.env.DWELLUNE_UI_WORKBENCH !== "1") notFound();
  const host = (await headers()).get("host");
  if (!host || !loopback.test(host)) notFound();
}
