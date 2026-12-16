"use client";

import { useRouter } from "next/navigation";
import { useTransition, type FormEvent } from "react";
import { ActionLink, Button, Select } from "@/components/ui/ui";

type Query = { sort: "newest" | "price-asc" | "price-desc"; inStock: boolean; page: number };

export function CollectionFilters({ path, query, total }: { path: string; query: Query; total: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const hasFilters = query.inStock || query.sort !== "newest";

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    if (form.get("availability") === "in-stock") params.set("availability", "in-stock");
    const sort = form.get("sort");
    if (sort === "price-asc" || sort === "price-desc") params.set("sort", sort);
    const suffix = params.toString();
    startTransition(() => router.push(suffix ? path + "?" + suffix : path, { scroll: false }));
  }

  return <div className="collection-toolbar">
    <p className="collection-count" role="status" aria-atomic="true">{pending ? "Updating products…" : `${total} ${total === 1 ? "product" : "products"}`}</p>
    <form aria-label="Sort and filter products" className="collection-filters" action={path} method="get" onSubmit={apply} aria-busy={pending}>
      <Select key={String(query.inStock)} id="collection-availability" label="Availability" name="availability" defaultValue={query.inStock ? "in-stock" : ""}>
        <option value="">Any availability</option><option value="in-stock">In stock</option>
      </Select>
      <Select key={query.sort} id="collection-sort" label="Sort by" name="sort" defaultValue={query.sort}>
        <option value="newest">Newest</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option>
      </Select>
      <div className="collection-filter-actions">
        <Button variant="secondary" type="submit" disabled={pending}>Apply</Button>
        {hasFilters && <ActionLink href={path} variant="quiet" scroll={false}>Clear filters</ActionLink>}
      </div>
    </form>
  </div>;
}
