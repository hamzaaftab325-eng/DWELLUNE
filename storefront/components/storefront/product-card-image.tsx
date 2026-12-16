import { CommerceImage } from "@/components/commerce/media";

export function ProductCardImage({ src, alt }: { src: string; alt: string }) {
  return <CommerceImage key={src} src={src} alt={alt} width={640} height={640} loading="lazy" className="product-card-image"/>;
}
