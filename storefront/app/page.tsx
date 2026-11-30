import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { ActionLink, Container, Stack } from "@/components/ui/ui";

const categories = [
  { name: "Lighting", description: "Lamps for quieter corners and everyday spaces." },
  { name: "Indoor plants", description: "Greenery for shelves, desks, and windowsills." },
  { name: "Décor", description: "Finishing touches that make a space feel personal." },
];

export default function Home() {
  return (
    <StorefrontShell>
      <main id="main" tabIndex={-1} className="store-home">
        <Container className="store-hero">
          <Stack gap="medium" className="store-hero-content">
            {/* The approved local SVG is already sized and needs no image processing. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="brand-logo"
              src="/dwellune.svg"
              width={941}
              height={400}
              alt="Dwellune"
              fetchPriority="high"
            />
            <h1 className="display-heading">Home décor for everyday living</h1>
            <p className="supporting-copy">Lighting, indoor plants and décor for Pakistani homes.</p>
            <ActionLink href="#explore">Explore Dwellune</ActionLink>
          </Stack>
        </Container>
        <section id="explore" tabIndex={-1} className="store-explore" aria-labelledby="explore-title">
          <Container>
            <h2 id="explore-title" className="display-heading store-explore-heading">Explore by category</h2>
            <ul className="store-categories">
              {categories.map(({ name, description }) => (
                <li className="store-category" key={name}>
                  <h3>{name}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ul>
          </Container>
        </section>
      </main>
    </StorefrontShell>
  );
}
