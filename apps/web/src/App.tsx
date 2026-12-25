import { AuthProvider } from "./lib/auth";
import { QueryProvider } from "./lib/query";
import Router from "./app/router";

export default function App() {
  return (
    <QueryProvider>
      <AuthProvider>
        <Router />
      </AuthProvider>
    </QueryProvider>
  );
}
