const API_BASE = import.meta.env.VITE_API_BASE ?? "/api";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: unknown[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token =
    typeof localStorage !== "undefined" ? localStorage.getItem("kb_token") : null;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options.headers) {
    Object.assign(headers, options.headers as Record<string, string>);
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let body: { error?: { code?: string; message?: string } } = {};
    try {
      body = await res.json();
    } catch {
      // ignore parse errors
    }
    const errorDetails = (body.error as { details?: unknown[] })?.details;
    const details: unknown[] = Array.isArray(errorDetails) ? errorDetails : [];
    throw new ApiError(
      res.status,
      body.error?.code ?? "UNKNOWN_ERROR",
      body.error?.message ?? `Request failed with status ${res.status}`,
      details,
    );
  }

  if (res.status === 204) {
    return undefined as unknown as T;
  }

  return res.json();
}

export const api = {
  get: <T>(path: string, options?: RequestInit) =>
    request<T>(path, { ...options, method: "GET" }),
  post: <T>(
    path: string,
    body?: unknown,
    options?: RequestInit,
  ) =>
    request<T>(path, {
      ...options,
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    }),
};

export const authApi = {
  signup: (body: {
    email: string;
    password: string;
    name: string;
  }) =>
    api.post<{
      token: string;
      user: {
        id: string;
        name: string;
        email: string;
        role: string;
      };
    }>("/api/auth/signup", body),
  login: (body: { email: string; password: string }) =>
    api.post<{
      token: string;
      user: {
        id: string;
        name: string;
        email: string;
        role: string;
      };
    }>("/api/auth/login", body),
};

export const matchesApi = {
  list: () =>
    api.get<{
      matches: Array<{
        id: string;
        slug: string;
        status: string;
        isDemo: boolean;
        currentCycleNumber: number;
        format: string;
        oversLimit: number;
        homeTeam: {
          id: string;
          name: string;
          shortName: string;
        };
        awayTeam: {
          id: string;
          name: string;
          shortName: string;
        };
        createdAt: string;
      }>;
    }>("/api/matches"),
  balls: (matchId: string, since: number) =>
    api.get<{
      balls: Array<{
        type: "ball";
        seq: number;
        matchId: string;
        ball: {
          innings: number;
          over: number;
          ball: number;
          batRuns: number;
          extraRuns: number;
          totalRuns: number;
          isLegal: boolean;
          isWicket: boolean;
          cycleNumber: number;
        };
      }>;
    }>(`/api/matches/${matchId}/balls?since=${since}`),
};

export const predictionsApi = {
  submit: (
    matchId: string,
    body: { innings: number; over: number; bucket: string },
  ) =>
    api.post<{
      prediction: {
        id: string;
        innings: number;
        over: number;
        bucket: string;
        status: string;
      };
    }>(`/api/matches/${matchId}/predictions`, body),
};

export const leaderboardApi = {
  match: (matchId: string) =>
    api.get<{
      leaderboard: Array<{
        userId: string;
        displayName: string;
        totalPoints: number;
        correctPredictions: number;
        adjacentPredictions: number;
        totalSettledPredictions: number;
        rank: number;
      }>;
    }>(`/api/matches/${matchId}/leaderboard`),
  global: () =>
    api.get<{
      leaderboard: Array<{
        userId: string;
        displayName: string;
        totalPoints: number;
        correctPredictions: number;
        adjacentPredictions: number;
        totalSettledPredictions: number;
        rank: number;
      }>;
    }>("/api/leaderboard"),
};

export const chatApi = {
  send: (matchId: string, body: { text: string }) =>
    api.post<{
      message: {
        id: string;
        user: { id: string; name: string };
        text: string;
        createdAt: string;
      };
    }>(`/api/matches/${matchId}/chat`, body),
  history: (matchId: string, params?: { cursor?: string; limit?: number }) => {
    const search = new URLSearchParams();
    if (params?.cursor) search.set("cursor", params.cursor);
    if (params?.limit) search.set("limit", String(params.limit));
    const qs = search.toString() ? `?${search}` : "";
    return api.get<{
      messages: Array<{
        id: string;
        user: { id: string; name: string };
        text: string;
        createdAt: string;
      }>;
      nextCursor?: string;
    }>(`/api/matches/${matchId}/chat${qs}`);
  },
};
