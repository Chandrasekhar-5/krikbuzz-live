import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { authApi } from "./api";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface AuthContextType {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const storedToken = typeof localStorage !== "undefined" ? localStorage.getItem("kb_token") : null;
    const storedUser = typeof localStorage !== "undefined" ? localStorage.getItem("kb_user") : null;
    if (storedToken && storedUser) {
      setToken(storedToken);
      try {
        setUser(JSON.parse(storedUser));
      } catch {
        // ignore parse errors
      }
    }
    setIsLoading(false);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const result = await authApi.login({ email, password });
    setToken(result.token);
    setUser(result.user);
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("kb_token", result.token);
      localStorage.setItem("kb_user", JSON.stringify(result.user));
    }
  }, []);

  const signup = useCallback(async (name: string, email: string, password: string) => {
    const result = await authApi.signup({ name, email, password });
    setToken(result.token);
    setUser(result.user);
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("kb_token", result.token);
      localStorage.setItem("kb_user", JSON.stringify(result.user));
    }
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem("kb_token");
      localStorage.removeItem("kb_user");
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, signup, logout, isAuthenticated: !!token }}>
      {children}
    </AuthContext.Provider>
  );
}
