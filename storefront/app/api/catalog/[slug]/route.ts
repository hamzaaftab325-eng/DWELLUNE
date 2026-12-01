import { getCatalogProduct } from "@/lib/catalog";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };
const errors = {
  invalid: { status: 400, message: "Invalid product slug." },
  "not-found": { status: 404, message: "Product not found." },
  unavailable: { status: 503, message: "Catalog unavailable." },
  "upstream-error": { status: 502, message: "Catalog could not be loaded." },
} as const;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await params;
  const result = await getCatalogProduct(slug);
  if (result.kind === "found") return Response.json(result.product, { headers });

  const { message, status } = errors[result.kind];
  return Response.json({ error: message }, { status, headers });
}
