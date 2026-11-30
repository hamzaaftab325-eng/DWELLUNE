/* The approved logo is a local, dimensioned SVG, served without raster optimization. */
/* eslint-disable @next/next/no-img-element */
export default function Home() {
  return (
    <main id="main" tabIndex={-1} className="foundation grid min-h-svh place-items-center">
      <div className="foundation-panel w-full">
        <img
          className="brand-logo"
          src="/dwellune.svg"
          width={941}
          height={400}
          alt="Dwellune"
          fetchPriority="high"
        />
        <h1 className="display-heading">The Details That Make a Home</h1>
        <p className="supporting-copy">Lighting, indoor plants and décor for Pakistani homes.</p>
      </div>
    </main>
  );
}
