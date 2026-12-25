import { Link } from "../../../components/ui/link";

export function NotFoundPage() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-6 py-20">
      <div className="inline-flex items-center justify-center rounded-xl border border-accent/20 bg-accent/5 p-4 mb-8 text-accent">
        <span className="text-6xl font-display font-bold">404</span>
      </div>
      <h1 className="text-3xl font-display font-bold text-text-primary mb-3">
        Page not found
      </h1>
      <p className="text-text-secondary text-lg max-w-md mb-10">
        The page you're looking for doesn't exist. Head back to the match
        centre or start at home.
      </p>
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <Link to="/" className="btn btn-primary">
          Back to home
        </Link>
        <Link to="/matches" className="btn btn-outline">
          Match centre
        </Link>
      </div>
    </div>
  );
}
