import Link from "next/link";

export const metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <div className="error-page">
      <span className="error-page__code">404</span>
      <h1 className="error-page__title">Not found</h1>
      <p className="error-page__detail">
        That page doesn&apos;t exist. It may have been an account, customer or detection that
        isn&apos;t in the graph.
      </p>
      <div className="row row--tight mt-4">
        <Link className="button button--primary" href="/">
          Back to overview
        </Link>
        <Link className="button" href="/accounts">
          Browse accounts
        </Link>
        <Link className="button" href="/rings">
          Browse detections
        </Link>
      </div>
    </div>
  );
}
