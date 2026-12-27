import { useState, useEffect, useRef, useCallback } from "react";
import { chatApi } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";

export interface ChatMessage {
  id: string;
  user: { id: string; name: string };
  text: string;
  createdAt: string;
}

export interface ChatPanelProps {
  matchId: string;
  /**
   * Registers a handler function that ChatPanel calls when a new WebSocket
   * chat message should be added. The parent uses this to push messages
   * received via WebSocket into ChatPanel's state.
   */
  onNewMessage?: (handler: (message: ChatMessage) => void) => void;
}

const MAX_CHARS = 500;

/**
 * Dark broadcast-style chat panel for a live match.
 *
 * Features:
 * - Message list with usernames and timestamps
 * - Message composer with character counter
 * - Sending/sent/failed states
 * - Moderation rejection feedback (422)
 * - Loading and empty states
 * - Responsive layout
 * - Only authenticated users can send
 */
export function ChatPanel({ matchId, onNewMessage }: ChatPanelProps) {
  const { user, isAuthenticated } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState<string | undefined>();
  const [loadError, setLoadError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(async () => {
    try {
      const page = await chatApi.history(matchId, { cursor, limit: 50 });
      if (cursor === undefined) {
        setMessages(page.messages);
      } else {
        // Older messages (from cursor pagination) must be prepended so the
        // combined list stays in chronological order (oldest first).
        setMessages((prev) => [...page.messages, ...prev]);
      }
      setCursor(page.nextCursor);
      setLoadError(null);
    } catch (err: any) {
      if (err?.status === 401) {
        setLoadError("Log in to view match chat.");
      } else {
        setLoadError("Failed to load messages. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }, [matchId, cursor]);

  useEffect(() => {
    if (!isAuthenticated) {
      setLoading(false);
      setLoadError("Log in to join the chat.");
      return;
    }
    loadMessages();
  }, [matchId, loadMessages, isAuthenticated]);

  const scrollToBottom = useCallback(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, []);

  // Handle real-time WebSocket chat events. Deduplicate by message ID so the
  // sender does not see their own message twice (it arrives both via the REST
  // response and via the WebSocket broadcast).
  useEffect(() => {
    if (!onNewMessage) return;
    const handler = (message: ChatMessage) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === message.id)) return prev;
        const updated = [...prev, message].sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        );
        return updated;
      });
      scrollToBottom();
    };
    onNewMessage(handler);
  }, [onNewMessage, scrollToBottom]);

  useEffect(() => {
    if (!loading && messages.length > 0) {
      scrollToBottom();
    }
  }, [messages, loading, scrollToBottom]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchId || !isAuthenticated || !user || !input.trim() || sending) return;

    const text = input.trim();
    setSending(true);
    setError(null);

    try {
      const result = await chatApi.send(matchId, { text });
      setMessages((prev) => [...prev, result.message]);
      setInput("");
      scrollToBottom();
    } catch (err: any) {
      if (err.status === 422) {
        setError(err.message || "Message was not accepted.");
      } else {
        setError("Failed to send message. Please try again.");
      }
    } finally {
      setSending(false);
    }
  };

  const remainingChars = MAX_CHARS - input.length;

  return (
    <div className="flex flex-col h-full border border-border rounded-lg bg-surface text-text-primary">
      <div className="p-4 border-b border-border/50 bg-surface/50">
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-bold text-lg">Match Chat</h3>
          <span className="text-xs text-text-secondary">{messages.length} messages</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {loading ? (
          <div className="text-center py-8 text-text-secondary">
            Loading messages…
          </div>
        ) : loadError ? (
          <div className="text-center py-8 text-text-secondary">
            {loadError}
          </div>
        ) : messages.length === 0 ? (
          <div className="text-center py-8 text-text-secondary">
            No messages yet. Start the conversation!
          </div>
        ) : (
          <>
            {messages.map((msg) => (
              <div key={msg.id} className="flex gap-3">
                <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-accent/20 text-accent border border-accent/30">
                  {msg.user.name.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="text-sm font-semibold text-text-primary">
                      {msg.user.name}
                    </span>
                    <span className="text-xs text-text-secondary">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <div className="text-sm text-text-secondary break-words whitespace-pre-wrap">
                    {msg.text}
                  </div>
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      <div className="p-4 border-t border-border/50 bg-surface/50">
        {isAuthenticated ? (
          <form onSubmit={handleSend} className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={MAX_CHARS}
              placeholder="Say something about the match…"
              disabled={sending}
              className="flex-1 px-3 py-2.5 rounded-md border border-border bg-background text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:ring-accent disabled:bg-surface/50"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-4 py-2.5 rounded-md bg-accent text-background font-medium disabled:bg-surface/50 disabled:text-text-secondary disabled:cursor-not-allowed transition-colors"
            >
              {sending ? "Sending…" : "Send"}
            </button>
          </form>
        ) : (
          <div className="text-center py-4 text-text-secondary">
            <p className="text-sm">Log in to join the chat.</p>
          </div>
        )}

        <div className="flex items-center justify-between mt-2">
          <span className="text-xs text-text-secondary">
            {remainingChars} characters remaining
          </span>
          {error && <span className="text-xs text-danger">{error}</span>}
        </div>
      </div>
    </div>
  );
}
