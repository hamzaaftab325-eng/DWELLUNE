import { CollectionPage, collectionMetadata, type CollectionSearchParams } from "./collection-page";

type Props = { searchParams: Promise<CollectionSearchParams> };

export async function generateMetadata({ searchParams }: Props) {
  return collectionMetadata(await searchParams);
}

export default async function Collections({ searchParams }: Props) {
  return <CollectionPage params={await searchParams} />;
}
