'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles, Sliders, Loader2, CheckCircle2, AlertCircle, RefreshCw, Cpu } from 'lucide-react';

interface SettingsEditorFormProps {
  initialSettings: Record<string, { value: string; description: string }>;
}

export function SettingsEditorForm({ initialSettings }: SettingsEditorFormProps) {
  const router = useRouter();
  const [settings, setSettings] = useState({
    ai_daily_request_limit: initialSettings.ai_daily_request_limit?.value || '15',
    ai_token_limit: initialSettings.ai_token_limit?.value || '10000',
    ai_max_output_tokens: initialSettings.ai_max_output_tokens?.value || '600',
    passing_threshold_percent: initialSettings.passing_threshold_percent?.value || '100',
    github_app_slug: initialSettings.github_app_slug?.value || 'repohamster-bot',
    execution_timeout_sec: initialSettings.execution_timeout_sec?.value || '30',
    ai_default_provider: initialSettings.ai_default_provider?.value || '',
    ai_default_model: initialSettings.ai_default_model?.value || '',
  });

  const [modelsCatalog, setModelsCatalog] = useState<
    Array<{ id: string; name: string; provider: string; isFree: boolean; isPinnedFromEnv?: boolean; isConfigured: boolean }>
  >([]);
  const [discoveryMeta, setDiscoveryMeta] = useState<{
    liveFreeCount: number;
    envPinnedIds: string[];
    lastSyncedAt?: string;
    source?: string;
  } | null>(null);
  const [refreshingModels, setRefreshingModels] = useState(false);

  const loadModelCatalog = async (forceRefresh = false) => {
    setRefreshingModels(true);
    try {
      const res = await fetch(`/api/ai/models${forceRefresh ? '?refresh=1' : ''}`);
      if (!res.ok) return;
      const data = await res.json();
      setModelsCatalog(Array.isArray(data.allModels) ? data.allModels : []);
      setDiscoveryMeta({
        liveFreeCount: data.liveFreeCount || 0,
        envPinnedIds: Array.isArray(data.envPinnedIds) ? data.envPinnedIds : [],
        lastSyncedAt: data.lastSyncedAt,
        source: data.source,
      });
    } catch {
    } finally {
      setRefreshingModels(false);
    }
  };

  useEffect(() => {
    loadModelCatalog(false);
  }, []);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMessage({ type: 'success', text: 'Settings successfully updated!' });
        router.refresh();
      } else {
        setMessage({ type: 'error', text: data.error || 'Failed to update settings.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Network error updating settings.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* AI Controls */}
      <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-6 space-y-4">
        <div className="flex items-center space-x-2 border-b border-[var(--gh-border)] pb-3">
          <Sparkles className="h-4 w-4 text-[var(--yellow-bright)]" />
          <h3 className="font-bold text-[var(--gh-text)] text-sm">RepoHamster AI Credit &amp; Quota Controls</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono">
          <div>
            <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
              Daily AI Request Limit
            </label>
            <input
              type="number"
              min="1"
              value={settings.ai_daily_request_limit}
              onChange={(e) => setSettings({ ...settings, ai_daily_request_limit: e.target.value })}
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[var(--gh-text-muted)] font-sans">Max queries per candidate / 24hr window</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
              Daily Token Budget
            </label>
            <input
              type="number"
              min="1000"
              step="500"
              value={settings.ai_token_limit}
              onChange={(e) => setSettings({ ...settings, ai_token_limit: e.target.value })}
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[var(--gh-text-muted)] font-sans">Prompt &amp; completion token budget</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
              Max Tokens per Reply
            </label>
            <input
              type="number"
              min="100"
              value={settings.ai_max_output_tokens}
              onChange={(e) => setSettings({ ...settings, ai_max_output_tokens: e.target.value })}
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[var(--gh-text-muted)] font-sans">Limits response length to ensure hints</p>
          </div>
        </div>
      </div>

      {/* Live OpenRouter Free Model Discovery & Default AI Selection */}
      <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--gh-border)] pb-3">
          <div className="flex items-center space-x-2">
            <Cpu className="h-4 w-4 text-[var(--yellow-bright)]" />
            <h3 className="font-bold text-[var(--gh-text)] text-sm">
              Default Hamster AI Model &amp; Live OpenRouter Free Discovery
            </h3>
          </div>
          <button
            type="button"
            onClick={() => loadModelCatalog(true)}
            disabled={refreshingModels}
            className="inline-flex items-center space-x-1.5 rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-1.5 text-xs font-mono text-[var(--gh-text-secondary)] hover:text-[var(--yellow-bright)] hover:border-[var(--yellow-primary)]/60 transition disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingModels ? 'animate-spin' : ''}`} />
            <span>Refresh Free Models</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 font-mono">
          <div>
            <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
              Default Site-Wide AI Model (Hamster AI)
            </label>
            <select
              value={
                settings.ai_default_provider && settings.ai_default_model
                  ? `${settings.ai_default_provider}::${settings.ai_default_model}`
                  : ''
              }
              onChange={(e) => {
                const val = e.target.value;
                if (!val) {
                  setSettings({ ...settings, ai_default_provider: '', ai_default_model: '' });
                  return;
                }
                const [prov, ...rest] = val.split('::');
                setSettings({
                  ...settings,
                  ai_default_provider: prov,
                  ai_default_model: rest.join('::'),
                });
              }}
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            >
              <option value="">Auto-Detect from Environment (Default Priority)</option>
              {modelsCatalog
                .filter((m) => m.isConfigured)
                .map((m) => (
                  <option key={`${m.provider}::${m.id}`} value={`${m.provider}::${m.id}`}>
                    [{m.provider.toUpperCase()}] {m.name} {m.isFree ? '(FREE)' : ''}
                  </option>
                ))}
            </select>
            <p className="mt-1 text-[11px] text-[var(--gh-text-muted)] font-sans">
              Pre-selected in Hamster AI drawer; users can still switch among configured free models.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[var(--gh-text-secondary)] font-semibold">OpenRouter Discovery Status</span>
              <span className="rounded-full border border-[var(--amber-badge-border)] bg-[var(--amber-badge-bg)] px-2 py-0.5 text-[10px] text-[var(--amber-badge-text)]">
                {discoveryMeta ? `${discoveryMeta.liveFreeCount} Live Free` : 'Loading...'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--gh-text-muted)] font-sans">
              Env-pinned (<code>Openrouter-free-models</code>):{' '}
              <strong className="text-[var(--gh-text)]">
                {discoveryMeta?.envPinnedIds?.length ? discoveryMeta.envPinnedIds.join(', ') : 'None configured'}
              </strong>
            </p>
            {discoveryMeta?.lastSyncedAt && (
              <p className="text-[10px] text-[var(--gh-text-muted)]">
                Synced ({discoveryMeta.source}): {new Date(discoveryMeta.lastSyncedAt).toLocaleString()}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Runner & Grading Parameters */}
      <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-6 space-y-4">
        <div className="flex items-center space-x-2 border-b border-[var(--gh-border)] pb-3">
          <Sliders className="h-4 w-4 text-[var(--yellow-bright)]" />
          <h3 className="font-bold text-[var(--gh-text)] text-sm">Evaluation Engine &amp; Grading Thresholds</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono">
          <div>
            <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
              Default Passing Threshold (%)
            </label>
            <input
              type="number"
              min="1"
              max="100"
              value={settings.passing_threshold_percent}
              onChange={(e) => setSettings({ ...settings, passing_threshold_percent: e.target.value })}
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[var(--gh-text-muted)] font-sans">Required test pass % to mark COMPLETED</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
              Runner Timeout (Seconds)
            </label>
            <input
              type="number"
              min="5"
              max="120"
              value={settings.execution_timeout_sec}
              onChange={(e) => setSettings({ ...settings, execution_timeout_sec: e.target.value })}
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[var(--gh-text-muted)] font-sans">Hard timeout killing infinite loops</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--gh-text-secondary)] mb-1">
              GitHub App Identifier
            </label>
            <input
              type="text"
              value={settings.github_app_slug}
              onChange={(e) => setSettings({ ...settings, github_app_slug: e.target.value })}
              className="w-full rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-2 text-xs text-[var(--gh-text)] focus:border-[var(--yellow-primary)] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[var(--gh-text-muted)] font-sans">Bot handle referenced on GitHub</p>
          </div>
        </div>
      </div>

      {message && (
        <div
          className={`rounded-xl border p-3 text-xs flex items-center space-x-2 ${
            message.type === 'success'
              ? 'border-[var(--amber-badge-border)] bg-[var(--amber-badge-bg)] text-[var(--amber-badge-text)]'
              : 'border-[var(--gh-border)] bg-[var(--gh-bg)] text-[var(--gh-text)]'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--yellow-bright)]" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-[var(--yellow-primary)]" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={loading}
          className="flex items-center space-x-2 rounded-xl bg-[var(--yellow-primary)] px-5 py-2.5 text-xs font-bold text-black hover:bg-[var(--yellow-bright)] transition disabled:opacity-50 shadow-[var(--yellow-glow)]"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          <span>Save System Settings</span>
        </button>
      </div>
    </form>
  );
}
