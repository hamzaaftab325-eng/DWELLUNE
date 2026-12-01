export const categories = [
  {
    slug: "lighting",
    name: "Lighting",
    description: "Table lamps and lighting for living rooms, desks and quieter corners.",
    image: "/editorial/lighting.webp",
  },
  {
    slug: "indoor-plants",
    name: "Indoor plants",
    description: "Greenery for shelves, desks and sunlit windowsills.",
    image: "/editorial/indoor-plants.webp",
  },
  {
    slug: "decor",
    name: "Décor",
    description: "Objects and accents that make a space feel personal.",
    image: "/editorial/decor.webp",
  },
] as const;

export function getStorefrontCategory(slug: string) {
  return categories.find((category) => category.slug === (slug === "table-lamps" ? "lighting" : slug));
}
