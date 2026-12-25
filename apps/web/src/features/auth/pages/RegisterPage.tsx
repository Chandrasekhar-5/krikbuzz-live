import { useState } from "react";
import { useAuth } from "../../../lib/auth";
import { useNavigate } from "react-router-dom";
import { Link } from "../../../components/ui/link";
import { Button } from "../../../components/ui/button";
import { Card, CardTitle, CardDescription } from "../../../components/ui/card";
import { Input } from "../../../components/ui/input";

export function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { signup, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  if (isAuthenticated) {
    navigate("/");
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await signup(name, email, password);
      navigate("/");
    } catch (err: any) {
      setError(err?.message ?? "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <Card className="w-full max-w-md p-8 md:p-10">
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-2 mb-3">
            <div className="h-8 w-8 rounded-xl bg-accent flex items-center justify-center">
              <span className="text-background font-display font-bold text-sm">K</span>
            </div>
            <span className="font-display font-bold text-xl tracking-tight">Krikbuzz Live</span>
          </div>
          <CardTitle className="mb-2">Create account</CardTitle>
          <CardDescription>Join to submit predictions and join match chat.</CardDescription>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <label className="block text-sm font-medium text-text-secondary">
              Full name
            </label>
            <Input
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium text-text-secondary">
              Email address
            </label>
            <Input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium text-text-secondary">
              Password
            </label>
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
          </div>
          {error && (
            <div className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs text-danger">
              {error}
            </div>
          )}
          <Button type="submit" variant="primary" className="w-full" disabled={loading}>
            {loading ? "Creating account…" : "Create account"}
          </Button>
        </form>

        <p className="mt-8 text-center text-text-secondary text-sm">
          Already have an account?{" "}
          <Link to="/login" className="text-accent hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}
