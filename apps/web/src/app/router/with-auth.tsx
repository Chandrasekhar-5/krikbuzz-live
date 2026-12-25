import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../lib/auth";

export function requireAuth(element: React.ReactNode) {
  return function RequireAuth() {
    const { isAuthenticated, isLoading } = useAuth();
    const location = useLocation();

    if (isLoading) {
      return null;
    }

    if (!isAuthenticated) {
      return (
        <Navigate
          to="/login"
          state={{ from: location }}
          replace
        />
      );
    }

    return <>{element}</>;
  };
}
