'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  KeyRound,
  Plus,
  Trash2,
  Power,
  Copy,
  Check,
  ExternalLink,
  Sparkles,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  ShieldCheck,
  Wand2,
  MessageSquare,
} from 'lucide-react';
import type { KmpsProvider, KmpsPublicConfig } from '@/lib/kmps/config';

interface AccessIdItem {
  id: string;
  code: string;
  studentName: string | null;
  notes: string | null;
  isActive: boolean;
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

interface QueryLogItem {
  id: string;
  uniqueCode: string;
  question: string;
  answer: string;
  wasBlocked: boolean;
  provider: string | null;
  modelName: string | null;
  createdAt: string;
}

interface SelectableModelItem {
  id: string;
  name: string;
  provider: string;
  isFree: boolean;
  isPinnedFromEnv?: boolean;
  isConfigured: boolean;
}

interface KmpsAdminConsoleProps {
  initialConfig: KmpsPublicConfig;
  initialAccessIds: AccessIdItem[];
  initialLogs: QueryLogItem[];
  initialModels: SelectableModelItem[];
  initialEnvPinnedIds: string[];
  initialLiveFreeCount: number;
  isReadOnly?: boolean;
}

export function KmpsAdminConsole({
  initialConfig,
  initialAccessIds,
  initialLogs,
  initialModels,
  initialEnvPinnedIds,
  initialLiveFreeCount,
  isReadOnly = false,
}: KmpsAdminConsoleProps) {
  const [config, setConfig] = useState<KmpsPublicConfig>(initialConfig);
  const [accessIds, setAccessIds] = useState<AccessIdItem[]>(initialAccessIds);
  const [logs, setLogs] = useState<QueryLogItem[]>(initialLogs);
  const [models, setModels] = useState<SelectableModelItem[]>(initialModels);
  const [envPinnedIds, setEnvPinnedIds] = useState<string[]>(initialEnvPinnedIds);
  const [liveFreeCount, setLiveFreeCount] = useState<number>(initialLiveFreeCount);

  // Access ID forms
  const [newCode, setNewCode] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [bulkCodes, setBulkCodes] = useState('');
  const [showBulk, setShowBulk] = useState(false);

  // Config form fields
  const [provider, setProvider] = useState<KmpsProvider>(initialConfig.provider);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [useEnvFallback, setUseEnvFallback] = useState(initialConfig.useEnvFallback);
  const [model, setModel] = useState(initialConfig.model);
  const [autoRotateFree, setAutoRotateFree] = useState(initialConfig.autoRotateFree);
  const [allowStudentModelSwitch, setAllowStudentModelSwitch] = useState(
    initialConfig.allowStudentModelSwitch
  );
  const [dailyLimit, setDailyLimit] = useState(String(initialConfig.dailyLimit));
  const [welcomeMessage, setWelcomeMessage] = useState(initialConfig.welcomeMessage);
  const [knowledgeBase, setKnowledgeBase] = useState(initialConfig.knowledgeBase);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const providerModels = models.filter((m) => m.provider === provider);

  const reloadAdminState = async () => {
    const res = await fetch('/api/admin/kmps');
    if (!res.ok) return;
    const data = await res.json();
    if (data.config) setConfig(data.config);
    if (Array.isArray(data.accessIds)) setAccessIds(data.accessIds);
    if (Array.isArray(data.recentLogs)) setLogs(data.recentLogs);
  };

  const refreshOpenRouterCatalog = async () => {
    setRefreshingModels(true);
    try {
      const res = await fetch('/api/ai/models?refresh=1');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.allModels)) setModels(data.allModels);
      if (Array.isArray(data.envPinnedIds)) setEnvPinnedIds(data.envPinnedIds);
      if (typeof data.liveFreeCount === 'number') setLiveFreeCount(data.liveFreeCount);
      setFeedback({
        type: 'success',
        text: `Synced ${data.liveFreeCount || 0} live OpenRouter free models (+${data.envPinnedIds?.length || 0} env-pinned).`,
      });
    } catch {
    } finally {
      setRefreshingModels(false);
    }
  };

  const handleGenerateCode = () => {
    const num = Math.floor(100 + Math.random() * 900);
    const suffix = Math.random().toString(36).substring(2, 5).toUpperCase();
    setNewCode(`KMPS-6-${num}${suffix}`);
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(label);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const runAdminPost = async (actionName: string, payload: Record<string, any>) => {
    setBusyAction(actionName);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/kmps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: actionName, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Action failed.' });
        return null;
      }
      await reloadAdminState();
      return data;
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Network error.' });
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateId = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim()) return;
    const data = await runAdminPost('create_access_id', {
      code: newCode,
      studentName: newStudentName,
      notes: newNotes,
    });
    if (data?.success) {
      setNewCode('');
      setNewStudentName('');
      setNewNotes('');
      setFeedback({ type: 'success', text: `Unique ID "${data.accessId.code}" added!` });
    }
  };

  const handleBulkCreate = async () => {
    if (!bulkCodes.trim()) return;
    const data = await runAdminPost('bulk_create_ids', { codes: bulkCodes });
    if (data?.success) {
      setBulkCodes('');
      setShowBulk(false);
      setFeedback({ type: 'success', text: `Added ${data.createdCount} new Unique IDs.` });
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = await runAdminPost('save_config', {
      provider,
      apiKey: apiKeyInput,
      useEnvFallback,
      model,
      autoRotateFree,
      allowStudentModelSwitch,
      dailyLimit: parseInt(dailyLimit || '30', 10),
      welcomeMessage,
      knowledgeBase,
    });
    if (data?.success) {
      setApiKeyInput('');
      setFeedback({ type: 'success', text: 'KMPS AI settings & Knowledge Base saved!' });
    }
  };

  const handleResetMasterKb = async () => {
    const data = await runAdminPost('reset_master_kb', {});
    if (data?.success && data.config) {
      setKnowledgeBase(data.config.knowledgeBase);
      setWelcomeMessage(data.config.welcomeMessage);
      setFeedback({
        type: 'success',
        text: `Loaded built-in Master KMPS Data (${data.config.knowledgeBase.length} chars) into database!`,
      });
    }
  };

  const handleTestAi = async () => {
    const data = await runAdminPost('test_ai_key', {
      provider,
      model,
      apiKey: apiKeyInput,
      useEnvFallback,
    });
    if (data?.success && data.result) {
      setFeedback({
        type: 'success',
        text: `Test succeeded via ${data.result.provider} (${data.result.modelName}): "${data.result.reply.slice(0, 120)}..."`,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start space-x-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--amber-badge-bg)] border border-[var(--amber-badge-border)] text-[var(--yellow-bright)] shrink-0">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-bold text-[var(--gh-text)]">
                KMPS Class 6th Student AI Portal
              </h2>
              <span className="rounded-full border border-[var(--amber-badge-border)] bg-[var(--amber-badge-bg)] px-2 py-0.5 text-[10px] font-mono text-[var(--amber-badge-text)]">
                Unlisted Portal
              </span>
            </div>
            <p className="text-xs text-[var(--gh-text-secondary)] mt-0.5">
              Issue Unique IDs to Class 6th students, configure a free AI key (Gemini / OpenRouter / Groq), and restrict answers strictly to KMPS topics.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              copyText(
                typeof window !== 'undefined'
                  ? `${window.location.origin}/kmps-student-class-6th`
                  : '/kmps-student-class-6th',
                'portal-url'
              )
            }
            className="inline-flex items-center space-x-1.5 rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs font-mono text-[var(--gh-text-secondary)] hover:text-[var(--yellow-bright)] transition"
          >
            {copiedId === 'portal-url' ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedId === 'portal-url' ? 'Copied URL' : 'Copy Portal Link'}</span>
          </button>

          <Link
            href="/kmps-student-class-6th"
            target="_blank"
            className="inline-flex items-center space-x-1.5 rounded-xl bg-[var(--yellow-primary)] px-3.5 py-2 text-xs font-bold text-black hover:bg-[var(--yellow-bright)] transition"
          >
            <span>Open /kmps-student-class-6th</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-3 text-xs flex items-center space-x-2 ${
            feedback.type === 'success'
              ? 'border-[var(--amber-badge-border)] bg-[var(--amber-badge-bg)] text-[var(--amber-badge-text)]'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-400'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--yellow-bright)]" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Section 1: Unique Student ID Manager */}
      <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--gh-border)] pb-3">
          <div className="flex items-center space-x-2">
            <KeyRound className="h-4 w-4 text-[var(--yellow-bright)]" />
            <h3 className="font-bold text-[var(--gh-text)] text-sm">
              Student Unique IDs ({accessIds.length})
            </h3>
          </div>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => setShowBulk((v) => !v)}
            className="text-xs font-mono text-[var(--yellow-bright)] hover:underline disabled:opacity-50"
          >
            {showBulk ? 'Hide Bulk Paste' : '+ Bulk Add Multiple IDs'}
          </button>
        </div>

        <form onSubmit={handleCreateId} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="flex space-x-1.5">
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value.toUpperCase())}
              placeholder="e.g. KMPS-6-001"
              disabled={isReadOnly}
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs font-mono text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleGenerateCode}
              disabled={isReadOnly}
              title="Auto-generate Unique ID"
              className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-2.5 text-[var(--gh-text-secondary)] hover:text-[var(--yellow-bright)] transition shrink-0"
            >
              <Wand2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <input
            type="text"
            value={newStudentName}
            onChange={(e) => setNewStudentName(e.target.value)}
            placeholder="Student Name / Section (optional)"
            disabled={isReadOnly}
            className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
          />

          <input
            type="text"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            placeholder="Notes / Roll No. (optional)"
            disabled={isReadOnly}
            className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
          />

          <button
            type="submit"
            disabled={isReadOnly || !newCode.trim() || busyAction === 'create_access_id'}
            className="inline-flex items-center justify-center space-x-1.5 rounded-xl bg-[var(--yellow-primary)] px-4 py-2 text-xs font-bold text-black hover:bg-[var(--yellow-bright)] transition disabled:opacity-50"
          >
            {busyAction === 'create_access_id' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>Add Unique ID</span>
          </button>
        </form>

        {showBulk && (
          <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] p-3 space-y-2">
            <textarea
              rows={3}
              value={bulkCodes}
              onChange={(e) => setBulkCodes(e.target.value)}
              placeholder="Paste multiple Unique IDs separated by commas, spaces, or newlines (e.g., KMPS-6-101, KMPS-6-102, KMPS-6-103)"
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-2.5 text-xs font-mono text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleBulkCreate}
                disabled={isReadOnly || !bulkCodes.trim() || busyAction === 'bulk_create_ids'}
                className="rounded-xl bg-[var(--yellow-primary)] px-4 py-1.5 text-xs font-bold text-black hover:bg-[var(--yellow-bright)] transition disabled:opacity-50"
              >
                Import All IDs
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--gh-border)] text-[var(--gh-text-muted)] font-mono">
                <th className="py-2 pr-3">Unique ID</th>
                <th className="py-2 pr-3">Student / Label</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Logins</th>
                <th className="py-2 pr-3">Last Used</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gh-border)]/50">
              {accessIds.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[var(--gh-text-muted)]">
                    No Unique IDs created yet. Add one above so students can enter `/kmps-student-class-6th`.
                  </td>
                </tr>
              ) : (
                accessIds.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-3 font-mono font-bold text-[var(--gh-text)]">
                      {item.code}
                    </td>
                    <td className="py-2.5 pr-3 text-[var(--gh-text-secondary)]">
                      {item.studentName || '—'}
                      {item.notes ? (
                        <span className="ml-1.5 text-[10px] text-[var(--gh-text-muted)]">
                          ({item.notes})
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-bold ${
                          item.isActive
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {item.isActive ? 'ACTIVE' : 'DISABLED'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[var(--gh-text-secondary)]">
                      {item.usageCount}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--gh-text-muted)]">
                      {item.lastUsedAt ? new Date(item.lastUsedAt).toLocaleString() : 'Never'}
                    </td>
                    <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => copyText(item.code, item.id)}
                        title="Copy Unique ID"
                        className="rounded-lg border border-[var(--gh-border)] bg-[var(--gh-bg)] p-1.5 text-[var(--gh-text-secondary)] hover:text-[var(--yellow-bright)] transition"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => runAdminPost('toggle_access_id', { id: item.id })}
                        title={item.isActive ? 'Disable ID' : 'Enable ID'}
                        className="rounded-lg border border-[var(--gh-border)] bg-[var(--gh-bg)] p-1.5 text-[var(--gh-text-secondary)] hover:text-[var(--yellow-bright)] transition disabled:opacity-50"
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => runAdminPost('delete_access_id', { id: item.id })}
                        title="Delete ID"
                        className="rounded-lg border border-[var(--gh-border)] bg-[var(--gh-bg)] p-1.5 text-rose-400 hover:bg-rose-500/10 transition disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2: Free AI Provider, Key & Knowledge Base */}
      <form onSubmit={handleSaveConfig} className="space-y-6">
        <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--gh-border)] pb-3">
            <div className="flex items-center space-x-2">
              <Sparkles className="h-4 w-4 text-[var(--yellow-bright)]" />
              <h3 className="font-bold text-[var(--gh-text)] text-sm">
                Free AI Model &amp; API Key Hosting
              </h3>
            </div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={refreshOpenRouterCatalog}
                disabled={refreshingModels}
                className="inline-flex items-center space-x-1.5 rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-1.5 text-xs font-mono text-[var(--gh-text-secondary)] hover:text-[var(--yellow-bright)] transition"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingModels ? 'animate-spin' : ''}`} />
                <span>Refresh OpenRouter ({liveFreeCount} Free)</span>
              </button>
              <button
                type="button"
                disabled={isReadOnly || busyAction === 'test_ai_key'}
                onClick={handleTestAi}
                className="inline-flex items-center space-x-1.5 rounded-xl border border-[var(--amber-badge-border)] bg-[var(--amber-badge-bg)] px-3 py-1.5 text-xs font-mono font-bold text-[var(--amber-badge-text)] hover:opacity-90 transition disabled:opacity-50"
              >
                {busyAction === 'test_ai_key' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                <span>Test KMPS AI</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] p-3 text-[11px] text-[var(--gh-text-secondary)] space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-semibold text-[var(--gh-text)]">Server Env Keys:</span>
              {(['openrouter', 'gemini', 'groq'] as KmpsProvider[]).map((p) => {
                const isSet = config.envKeysAvailable?.[p];
                return (
                  <span
                    key={p}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-mono border ${
                      isSet
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    {p.toUpperCase()}: {isSet ? 'SET IN ENV' : 'NOT IN ENV'}
                  </span>
                );
              })}
            </div>
            <p>
              <strong>Free API Key Guide:</strong>{' '}
              <span className="font-mono text-[var(--yellow-bright)]">OpenRouter</span> (openrouter.ai/keys + live free models &amp; <code>OPENROUTER_FREE_MODELS</code>: {envPinnedIds.length ? envPinnedIds.join(', ') : 'none'}) •{' '}
              <span className="font-mono text-[var(--yellow-bright)]">Gemini</span> (aistudio.google.com/apikey via <code>GEMINI_API_KEY</code>) •{' '}
              <span className="font-mono text-[var(--yellow-bright)]">Groq</span> (console.groq.com/keys)
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono">
            <div>
              <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
                AI Provider
              </label>
              <select
                value={provider}
                disabled={isReadOnly}
                onChange={(e) => {
                  const next = e.target.value as KmpsProvider;
                  setProvider(next);
                  const first = models.find((m) => m.provider === next);
                  if (first) setModel(first.id);
                }}
                className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
              >
                <option value="gemini">Google Gemini (Recommended Free)</option>
                <option value="openrouter">OpenRouter (Live Free Models + Env)</option>
                <option value="groq">Groq (Fast Free LPU)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
                Model Selection
              </label>
              <select
                value={model}
                disabled={isReadOnly}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
              >
                {providerModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.isPinnedFromEnv ? '[ENV]' : ''}
                  </option>
                ))}
                {!providerModels.some((m) => m.id === model) && model && (
                  <option value={model}>{model}</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
                Daily Limit per Unique ID
              </label>
              <input
                type="number"
                min="1"
                max="500"
                disabled={isReadOnly}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(e.target.value)}
                className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1 font-mono">
                Dedicated KMPS API Key (optional if using .env key)
              </label>
              <input
                type="password"
                disabled={isReadOnly}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  config.maskedApiKey
                    ? `Saved key: ${config.maskedApiKey} (leave blank to keep)`
                    : 'Paste API key or enable .env fallback'
                }
                className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs font-mono text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
              />
              {config.maskedApiKey && !isReadOnly && (
                <button
                  type="button"
                  onClick={() => runAdminPost('save_config', { clearApiKey: true })}
                  className="mt-1 text-[11px] text-rose-400 hover:underline"
                >
                  Clear stored custom API key
                </button>
              )}
            </div>

            <div className="flex flex-col justify-center space-y-2 text-xs text-[var(--gh-text-secondary)]">
              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={useEnvFallback}
                  onChange={(e) => setUseEnvFallback(e.target.checked)}
                />
                <span>
                  Use server <code>.env</code> key fallback (<code>GEMINI_API_KEY</code> /{' '}
                  <code>OPENROUTER_API_KEY</code>)
                </span>
              </label>

              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={autoRotateFree}
                  onChange={(e) => setAutoRotateFree(e.target.checked)}
                />
                <span>Auto-rotate across free OpenRouter models on rate limit</span>
              </label>

              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={allowStudentModelSwitch}
                  onChange={(e) => setAllowStudentModelSwitch(e.target.checked)}
                />
                <span>Show free model selector inside /kmps-student-class-6th</span>
              </label>
            </div>
          </div>
        </div>

        {/* Section 3: KMPS Knowledge Base & Welcome Message */}
        <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--gh-border)] pb-3">
            <div className="flex items-center space-x-2">
              <BookOpen className="h-4 w-4 text-[var(--yellow-bright)]" />
              <h3 className="font-bold text-[var(--gh-text)] text-sm">
                KMPS Class 6th Knowledge Base &amp; Strict Topic Scope
              </h3>
            </div>
            <button
              type="button"
              disabled={isReadOnly || busyAction === 'reset_master_kb'}
              onClick={handleResetMasterKb}
              className="inline-flex items-center space-x-1.5 rounded-xl border border-[var(--amber-badge-border)] bg-[var(--amber-badge-bg)] px-3 py-1.5 text-xs font-mono font-bold text-[var(--amber-badge-text)] hover:opacity-90 transition disabled:opacity-50"
            >
              {busyAction === 'reset_master_kb' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>Load Built-in Master KMPS Data</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
              Portal Welcome Message
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={welcomeMessage}
              onChange={(e) => setWelcomeMessage(e.target.value)}
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
              KMPS Information, Class 6th Syllabus, Notices &amp; Allowed Context
            </label>
            <textarea
              rows={8}
              disabled={isReadOnly}
              value={knowledgeBase}
              onChange={(e) => setKnowledgeBase(e.target.value)}
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] p-3 text-xs font-mono text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[var(--gh-text-muted)]">
              Any query outside KMPS automatically replies:{' '}
              <code>
                I am not allowed to think other than KMPS related topics sorry kindly use other general AI&apos;s/Super AI&apos;s
              </code>
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isReadOnly || busyAction === 'save_config'}
              className="inline-flex items-center space-x-2 rounded-xl bg-[var(--yellow-primary)] px-5 py-2.5 text-xs font-bold text-black hover:bg-[var(--yellow-bright)] transition disabled:opacity-50"
            >
              {busyAction === 'save_config' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              <span>Save KMPS Portal Configuration</span>
            </button>
          </div>
        </div>
      </form>

      {/* Section 4: Recent Student Query Logs */}
      <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-6 space-y-4">
        <div className="flex items-center space-x-2 border-b border-[var(--gh-border)] pb-3">
          <MessageSquare className="h-4 w-4 text-[var(--yellow-bright)]" />
          <h3 className="font-bold text-[var(--gh-text)] text-sm">
            Recent Student Queries ({logs.length})
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--gh-border)] text-[var(--gh-text-muted)] font-mono">
                <th className="py-2 pr-3">Unique ID</th>
                <th className="py-2 pr-3">Question</th>
                <th className="py-2 pr-3">Guardrail</th>
                <th className="py-2 pr-3">Model</th>
                <th className="py-2">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gh-border)]/50">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-5 text-center text-[var(--gh-text-muted)]">
                    No student queries recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 font-mono font-bold text-[var(--gh-text)] whitespace-nowrap">
                      {log.uniqueCode}
                    </td>
                    <td className="py-2 pr-3 text-[var(--gh-text-secondary)] max-w-md truncate">
                      {log.question}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-bold ${
                          log.wasBlocked
                            ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {log.wasBlocked ? 'BLOCKED (OFF-TOPIC)' : 'ALLOWED'}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-[var(--gh-text-muted)] whitespace-nowrap">
                      {log.modelName || log.provider || '—'}
                    </td>
                    <td className="py-2 font-mono text-[11px] text-[var(--gh-text-muted)] whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
