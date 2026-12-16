import Link from "next/link";
import { CommerceImage } from "./media";

export function CollectionCard({ slug, name, image }: { slug:string; name:string; image:string }) {
  return <Link className="home-category-link" href={`/collections/${slug}`}><CommerceImage src={image} alt="" width={640} height={640} loading="lazy" className="home-category-image" fit="cover" fallback="Image unavailable"/><span className="home-category-caption">{name} <span aria-hidden="true">→</span></span></Link>;
}
