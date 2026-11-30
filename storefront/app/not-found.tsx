import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" tabIndex={-1} className="foundation grid min-h-svh place-items-center">
      <div className="foundation-panel w-full">
        <h1 className="display-heading">Page not found</h1>
        <p className="supporting-copy">Check the address or return to Dwellune.</p>
        <Link className="return-link" href="/">Back to Dwellune</Link>
      </div>
    </main>
  );
}
