import * as React from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Link } from "../../components/ui/link";
import { useAuth } from "../../lib/auth";

const navItems = [
  { path: "/", label: "Home" },
  { path: "/matches", label: "Match centre" },
  { path: "/leaderboard", label: "Leaderboard" },
];

export function MainLayout() {
  const { user, logout, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = React.useState(false);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-2">
          <div className="h-8 w-8 rounded-full bg-accent flex items-center justify-center">
            <span className="text-background font-display font-bold">K</span>
          </div>
          <div className="h-1 w-24 rounded-full bg-accent animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-text-primary selection:bg-accent selection:text-background">
      <nav className="border-b border-border bg-background/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3 lg:gap-4">
              <Link to="/" className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-xl bg-accent flex items-center justify-center shadow-[0_0_16px_rgb(184,243,74,0.35)]">
                  <span className="text-background font-display font-bold text-base">K</span>
                </div>
                <span className="font-display font-bold text-xl tracking-tighter">
                  Krikbuzz Live
                </span>
              </Link>
            </div>

            <div className="hidden lg:flex items-center gap-8">
              {navItems.map((item) => {
                const active = location.pathname === item.path;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={[
                      "text-sm font-medium transition-colors",
                      active
                        ? "text-accent"
                        : "text-text-secondary hover:text-text-primary",
                    ].join(" ")}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>

            <div className="flex items-center gap-3">
              {!isAuthenticated && (
                <>
                  <Link to="/login" className="btn btn-outline btn-sm hidden sm:flex">
                    Login
                  </Link>
                  <Link to="/register" className="btn btn-primary btn-sm hidden sm:flex">
                    Register
                  </Link>
                </>
              )}
              <button
                onClick={() => setMenuOpen(!menuOpen)}
                className="md:hidden p-2 rounded-lg text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors"
                aria-label="Open menu"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              {isAuthenticated ? (
                <>
                  <span className="hidden sm:flex text-sm text-text-secondary">
                    {user?.name}
                  </span>
                  <button
                    onClick={logout}
                    className="btn btn-ghost btn-sm hidden sm:flex"
                  >
                    Logout
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </nav>

      {menuOpen && (
        <div className="fixed inset-0 z-40 flex flex-col lg:hidden">
          <div
            className="fixed inset-0 bg-background/90 backdrop-blur"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-md mx-auto h-full border-l border-border bg-surface shadow-card">
            <div className="p-6 border-b border-border/60">
              <button
                onClick={() => setMenuOpen(false)}
                className="text-text-secondary hover:text-text-primary transition-colors"
                aria-label="Close menu"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <nav className="p-6 space-y-2">
              {navItems.map((item) => {
                const active = location.pathname === item.path;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMenuOpen(false)}
                    className={[
                      "block px-4 py-3 rounded-xl font-medium transition-colors",
                      active
                        ? "bg-accent text-background"
                        : "text-text-secondary hover:bg-surface-hover hover:text-text-primary",
                    ].join(" ")}
                  >
                    {item.label}
                  </Link>
                );
              })}
              <div className="pt-4 border-t border-border/60">
                {isAuthenticated ? (
                  <>
                    <div className="px-4 py-3 text-sm text-text-secondary">{user?.name}</div>
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        logout();
                      }}
                      className="mt-2 block w-full text-left px-4 py-3 btn btn-ghost"
                    >
                      Logout
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/login" className="block w-full text-left px-4 py-3 btn btn-outline btn-sm">
                      Login
                    </Link>
                    <Link to="/register" className="block w-full text-left px-4 py-3 btn btn-primary btn-sm">
                      Register
                    </Link>
                  </>
                )}
              </div>
            </nav>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {React.createElement(Outlet as any) as React.ReactElement}
      </main>
    </div>
  );
}
