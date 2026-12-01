import { notFound } from "next/navigation";
import { CollectionPage, collectionMetadata, getCollectionCategory, type CollectionSearchParams } from "../collection-page";

type Props = {
  params: Promise<{ category: string }>;
  searchParams: Promise<CollectionSearchParams>;
};

export async function generateMetadata({ params, searchParams }: Props) {
  const category = getCollectionCategory((await params).category);
  if (!category) notFound();
  return collectionMetadata(await searchParams, category);
}

export default async function CategoryCollection({ params, searchParams }: Props) {
  const category = getCollectionCategory((await params).category);
  if (!category) notFound();
  return <CollectionPage params={await searchParams} category={category} />;
}
