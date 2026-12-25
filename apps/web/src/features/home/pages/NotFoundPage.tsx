import { Link } from "../../../components/ui/link";

export function NotFoundPage() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center">
      <div className="card text-center">
        <h1 className="text-6xl font-bold text-accent mb-2">404</h1>
        <p className="text-text-secondary mb-6">Page not found</p>
        <Link to="/" className="btn btn-primary">
          Back to home
        </Link>
      </div>
    </div>
  );
}
