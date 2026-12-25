import * as React from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Link } from "../../components/ui/link";
import { useAuth } from "../../lib/auth";

export function MainLayout() {
  const { user, logout, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-text-primary">
      <nav className="border-b border-border bg-surface/95 backdrop-blur sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded bg-accent flex items-center justify-center">
                <span className="text-background font-bold text-sm">K</span>
              </div>
              <span className="font-bold text-xl tracking-tight">Krikbuzz Live</span>
            </div>

            <div className="hidden md:flex items-center gap-6">
              <Link
                to="/"
                className={`
                  px-3 py-2 text-text-secondary rounded-md transition-colors
                  ${location.pathname === "/" ? "bg-surface-raised text-text-primary" : ""
                  }`}
              >
                Home
              </Link>
              <Link
                to="/matches"
                className={`
                  px-3 py-2 text-text-secondary rounded-md transition-colors
                  ${location.pathname === "/matches" ? "bg-surface-raised text-text-primary" : ""
                  }`}
              >
                Matches
              </Link>
              <Link
                to="/leaderboard"
                className={`
                  px-3 py-2 text-text-secondary rounded-md transition-colors
                  ${location.pathname === "/leaderboard" ? "bg-surface-raised text-text-primary" : ""
                  }`}
              >
                Leaderboard
              </Link>
            </div>

            <div className="flex items-center gap-4">
              {isAuthenticated ? (
                <>
                  <span className="text-sm text-text-secondary">{user?.name}</span>
                  <button
                    onClick={logout}
                    className="text-text-secondary hover:text-text-primary transition-colors"
                  >
                    Logout
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" className="btn btn-outline">Login</Link>
                  <Link to="/register" className="btn btn-primary">Register</Link>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {React.createElement(Outlet as any)}
      </main>
    </div>
  );
}
