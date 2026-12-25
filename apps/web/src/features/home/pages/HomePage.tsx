import { Link } from "../../../components/ui/link";

export function HomePage() {
  return (
    <div className="space-y-8">
      <div className="card">
        <h1 className="text-3xl font-bold mb-2">Krikbuzz Live</h1>
        <p className="text-text-secondary">
          Live cricket experience with real-time match updates, predictions,
          and leaderboards.
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        <div className="card">
          <h3 className="font-semibold mb-4">Live Demo Match</h3>
          <p className="text-text-secondary text-sm mb-4">
            Follow the permanent demo match with live ball-by-ball updates.
          </p>
          <Link to="/matches" className="btn btn-primary w-full">
            View Live Matches
          </Link>
        </div>

        <div className="card">
          <h3 className="font-semibold mb-4">Leaderboards</h3>
          <p className="text-text-secondary text-sm mb-4">
            See who's leading the match and global rankings.
          </p>
          <Link to="/leaderboard" className="btn btn-primary w-full">
            View Leaderboards
          </Link>
        </div>

        <div className="card">
          <h3 className="font-semibold mb-4">Get Started</h3>
          <p className="text-text-secondary text-sm mb-4">
            Register to submit predictions and join match chat.
          </p>
          <div className="flex gap-2">
            <Link to="/login" className="btn btn-outline flex-1">Login</Link>
            <Link to="/register" className="btn btn-primary flex-1">Register</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
