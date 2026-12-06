'use client';

import { useState, useRef, useEffect } from 'react';
import {
  GraduationCap,
  KeyRound,
  Send,
  Lock,
  ShieldAlert,
  Sparkles,
  Loader2,
  ArrowRight,
  LogOut,
  CheckCircle2,
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/common/MarkdownRenderer';

interface StudentSessionInfo {
  accessIdId: string;
  code: string;
  studentName: string | null;
}

interface SwitchableModel {
  id: string;
  name: string;
  provider: string;
}

interface KmpsStudentPortalProps {
  initialSession: StudentSessionInfo | null;
  initialWelcomeMessage: string;
  initialHasApiKey: boolean;
  initialRemainingQueries: number;
  initialDailyLimit: number;
  allowModelSwitch: boolean;
  defaultProvider: string;
  defaultModel: string;
  availableModels: SwitchableModel[];
}

interface ChatItem {
  role: 'user' | 'assistant';
  content: string;
  wasBlocked?: boolean;
  modelName?: string;
  timestamp: string;
}

export function KmpsStudentPortal({
  initialSession,
  initialWelcomeMessage,
  initialHasApiKey,
  initialRemainingQueries,
  initialDailyLimit,
  allowModelSwitch,
  defaultProvider,
  defaultModel,
  availableModels,
}: KmpsStudentPortalProps) {
  const [student, setStudent] = useState<StudentSessionInfo | null>(initialSession);
  const [welcomeMessage, setWelcomeMessage] = useState(initialWelcomeMessage);
  const [hasApiKey, setHasApiKey] = useState(initialHasApiKey);
  const [remainingQueries, setRemainingQueries] = useState(initialRemainingQueries);

  // Lock screen state
  const [uniqueIdInput, setUniqueIdInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Chat state
  const [messages, setMessages] = useState<ChatItem[]>(() => [
    {
      role: 'assistant',
      content: initialWelcomeMessage,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedModelKey, setSelectedModelKey] = useState<string>(
    defaultProvider && defaultModel ? `${defaultProvider}::${defaultModel}` : ''
  );

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = uniqueIdInput.trim();
    if (!trimmed) {
      setAuthError('Please enter your Unique ID.');
      return;
    }

    setVerifying(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/kmps/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uniqueId: trimmed }),
      });
      const data = await res.json();
      if (!res.ok || !data.unlocked) {
        setAuthError(data.error || 'Invalid Unique ID.');
        return;
      }

      setStudent({
        accessIdId: data.code,
        code: data.code,
        studentName: data.studentName || null,
      });
      if (data.welcomeMessage) {
        setWelcomeMessage(data.welcomeMessage);
        setMessages([
          {
            role: 'assistant',
            content: data.welcomeMessage,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      }
      if (typeof data.hasApiKey === 'boolean') setHasApiKey(data.hasApiKey);
      if (typeof data.dailyLimit === 'number') setRemainingQueries(data.dailyLimit);
      setUniqueIdInput('');
    } catch (err: any) {
      setAuthError(err?.message || 'Connection error. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const handleLock = async () => {
    await fetch('/api/kmps/verify', { method: 'DELETE' }).catch(() => {});
    setStudent(null);
    setMessages([
      {
        role: 'assistant',
        content: welcomeMessage,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const sendQuestion = async (textToSend?: string) => {
    const clean = (textToSend ?? question).trim();
    if (!clean || sending) return;

    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatItem = { role: 'user', content: clean, timestamp: nowLabel };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setQuestion('');
    setSending(true);

    try {
      const [prov, ...modelParts] = selectedModelKey ? selectedModelKey.split('::') : [];
      const modelId = modelParts.join('::');

      const res = await fetch('/api/kmps/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          provider: allowModelSwitch && prov ? prov : undefined,
          model: allowModelSwitch && modelId ? modelId : undefined,
        }),
      });

      const data = await res.json();

      if (res.status === 401 || data.requiresAuth) {
        setStudent(null);
        setAuthError(data.error || 'Session expired. Please enter your Unique ID again.');
        return;
      }

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: data.error || 'Unable to process your KMPS query right now.',
            wasBlocked: true,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        if (typeof data.remainingQueries === 'number') {
          setRemainingQueries(data.remainingQueries);
        }
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.reply,
          wasBlocked: data.allowed === false,
          modelName: data.modelName,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);

      if (typeof data.remainingQueries === 'number') {
        setRemainingQueries(data.remainingQueries);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Network error communicating with the KMPS AI assistant.',
          wasBlocked: true,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  // Locked View: Unique ID Entry Gate
  if (!student) {
    return (
      <div className="mx-auto max-w-md py-10">
        <div className="rounded-2xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-7 shadow-xl space-y-6">
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--amber-badge-bg)] border border-[var(--amber-badge-border)] text-[var(--yellow-bright)]">
              <GraduationCap className="h-7 w-7" />
            </div>
            <span className="inline-flex items-center space-x-1 rounded-full border border-[var(--amber-badge-border)] bg-[var(--amber-badge-bg)] px-2.5 py-0.5 text-[10px] font-mono font-bold text-[var(--amber-badge-text)]">
              <Lock className="h-3 w-3" />
              <span>KMPS • CLASS 6TH ONLY</span>
            </span>
            <h1 className="text-xl font-bold text-[var(--gh-text)]">
              KMPS Student Class 6th Portal
            </h1>
            <p className="text-xs text-[var(--gh-text-secondary)] leading-relaxed">
              Enter the <strong>Unique ID</strong> provided by your administrator to unlock the KMPS Class 6th AI Assistant.
            </p>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-mono font-medium text-[var(--gh-text-secondary)] mb-1.5">
                Student Unique ID
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--gh-text-muted)]" />
                <input
                  type="text"
                  value={uniqueIdInput}
                  onChange={(e) => setUniqueIdInput(e.target.value)}
                  placeholder="Enter your Unique ID (e.g. KMPS-6-001)"
                  autoFocus
                  className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] pl-9 pr-3 py-2.5 text-sm font-mono text-[var(--gh-text)] placeholder-[var(--gh-text-dim)] focus:border-[var(--yellow-primary)] focus:outline-none"
                />
              </div>
            </div>

            {authError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400 flex items-center space-x-2">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={verifying || !uniqueIdInput.trim()}
              className="w-full flex items-center justify-center space-x-2 rounded-xl bg-[var(--yellow-primary)] py-2.5 text-xs font-bold text-black hover:bg-[var(--yellow-bright)] transition disabled:opacity-50"
            >
              {verifying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>Enter KMPS Portal</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Unlocked View: KMPS Class 6th AI Chat
  return (
    <div className="rounded-2xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] shadow-xl overflow-hidden flex flex-col min-h-[600px] max-h-[82vh]">
      {/* Header */}
      <div className="border-b border-[var(--gh-border)] bg-[var(--gh-bg)] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--amber-badge-bg)] border border-[var(--amber-badge-border)] text-[var(--yellow-bright)] shrink-0">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-sm font-bold text-[var(--gh-text)]">
                KMPS Class 6th AI Assistant
              </h1>
              <span className="inline-flex items-center space-x-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono text-emerald-400">
                <CheckCircle2 className="h-3 w-3" />
                <span>{student.studentName ? `${student.studentName} (${student.code})` : student.code}</span>
              </span>
            </div>
            <p className="text-[11px] font-mono text-[var(--gh-text-muted)] mt-0.5">
              KMPS-only study &amp; school portal • {remainingQueries}/{initialDailyLimit} queries left today
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {allowModelSwitch && availableModels.length > 0 && (
            <select
              value={selectedModelKey}
              onChange={(e) => setSelectedModelKey(e.target.value)}
              className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] px-2.5 py-1.5 text-[11px] font-mono text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none max-w-[200px] truncate"
            >
              {availableModels.map((m) => (
                <option key={`${m.provider}::${m.id}`} value={`${m.provider}::${m.id}`}>
                  [{m.provider.toUpperCase()}] {m.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleLock}
            className="inline-flex items-center space-x-1.5 rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] px-3 py-1.5 text-xs font-mono text-[var(--gh-text-secondary)] hover:text-rose-400 transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Lock ID</span>
          </button>
        </div>
      </div>

      {/* Strict Guardrail Banner */}
      <div className="border-b border-[var(--gh-border)] bg-[var(--amber-badge-bg)]/50 px-5 py-2 text-[11px] font-mono text-[var(--amber-badge-text)] flex items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <Sparkles className="h-3.5 w-3.5 text-[var(--yellow-bright)] shrink-0" />
          <span>
            Answers strictly about <strong>KMPS &amp; Class 6th KMPS topics</strong>. Non-KMPS topics are automatically blocked.
          </span>
        </div>
        {!hasApiKey && (
          <span className="text-rose-400 font-bold shrink-0">Admin AI key pending</span>
        )}
      </div>

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div className="flex items-center space-x-1.5 text-[10px] font-mono text-[var(--gh-text-muted)] mb-1 px-1">
              <span>{msg.role === 'user' ? student.code : 'KMPS Assistant'}</span>
              <span>•</span>
              <span>{msg.timestamp}</span>
              {msg.modelName && <span>• {msg.modelName}</span>}
            </div>

            <div
              className={`rounded-2xl px-4 py-3 text-xs leading-relaxed max-w-[88%] ${
                msg.role === 'user'
                  ? 'bg-[var(--gh-bg)] text-[var(--gh-text)] border border-[var(--gh-border)] rounded-tr-none whitespace-pre-wrap'
                  : msg.wasBlocked
                  ? 'border border-amber-500/40 bg-amber-500/10 text-[var(--gh-text)] rounded-tl-none font-medium'
                  : 'border border-[var(--gh-border)] bg-[var(--gh-bg)] text-[var(--gh-text)] rounded-tl-none'
              }`}
            >
              {msg.role === 'assistant' ? (
                <MarkdownRenderer content={msg.content} />
              ) : (
                msg.content
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex items-center space-x-2 text-xs font-mono text-[var(--yellow-bright)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Checking KMPS Knowledge Base...</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Starter Chips */}
      <div className="border-t border-[var(--gh-border)]/60 bg-[var(--gh-bg)]/60 px-5 py-2 flex flex-wrap gap-2">
        {[
          'Class 6th ke teachers & sections batao',
          'VI-Raman ka timetable kya hai?',
          'Uniform rules aur school timing kya hai?',
          'Class 6 NCERT subjects & syllabus',
        ].map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={sending || remainingQueries <= 0}
            onClick={() => sendQuestion(chip)}
            className="rounded-full border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] px-3 py-1 text-[11px] text-[var(--gh-text-secondary)] hover:border-[var(--yellow-primary)]/60 hover:text-[var(--yellow-bright)] transition disabled:opacity-40"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion();
        }}
        className="border-t border-[var(--gh-border)] bg-[var(--gh-bg)] p-4"
      >
        <div className="relative">
          <textarea
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendQuestion();
              }
            }}
            disabled={sending || remainingQueries <= 0}
            placeholder={
              remainingQueries > 0
                ? 'Ask a question about KMPS or Class 6th KMPS topics...'
                : 'Daily query limit reached for this Unique ID.'
            }
            className="w-full resize-none rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-3 pr-12 text-xs text-[var(--gh-text)] placeholder-[var(--gh-text-dim)] focus:border-[var(--yellow-primary)] focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={sending || !question.trim() || remainingQueries <= 0}
            className="absolute bottom-3 right-3 rounded-lg bg-[var(--yellow-primary)] p-2 text-black hover:bg-[var(--yellow-bright)] transition disabled:opacity-30"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
}
