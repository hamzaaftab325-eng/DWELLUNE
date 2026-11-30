"use client";

export default function ErrorBoundary({ reset }: Readonly<{ reset: () => void }>) {
  return (
    <main id="main" tabIndex={-1} className="foundation grid min-h-svh place-items-center">
      <div className="foundation-panel w-full">
        <h1 className="display-heading">This page couldn’t load</h1>
        <p className="supporting-copy">Please try loading it again.</p>
        <button className="return-link" type="button" onClick={reset}>Try again</button>
      </div>
    </main>
  );
}
