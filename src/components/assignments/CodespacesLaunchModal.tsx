'use client';

import { useState, useEffect } from 'react';
import { signIn } from 'next-auth/react';
import {
  ExternalLink,
  Terminal,
  Copy,
  Check,
  GitFork,
  ArrowUpRight,
  X,
  Code2,
  Monitor,
  Zap,
  Loader2,
  Sparkles,
  AlertTriangle,
  ShieldAlert,
  Play,
  RotateCw,
  RefreshCw,
  Trash2,
  Clock,
  Layers,
} from 'lucide-react';
import { HamsterMascot } from '@/components/brand/HamsterMascot';

interface CodespacesLaunchModalProps {
  repoUrl: string;
  assignmentTitle: string;
  assignmentId?: string;
  candidateGithubUsername?: string;
  language?: string;
  framework?: string;
}

interface ExistingCodespace {
  name: string;
  displayName?: string;
  state: string;
  webUrl: string;
  createdAt: string;
  lastUsedAt?: string;
}

export function CodespacesLaunchModal({
  repoUrl,
  assignmentTitle,
  assignmentId,
  candidateGithubUsername,
  language,
  framework,
}: CodespacesLaunchModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [vsCodeLaunched, setVsCodeLaunched] = useState(false);

  // Inspection & Existing Codespace State
  const [isInspecting, setIsInspecting] = useState(false);
  const [existingCodespaces, setExistingCodespaces] = useState<ExistingCodespace[]>([]);
  const [hasCheckedExisting, setHasCheckedExisting] = useState(false);
  const [forkSync, setForkSync] = useState<{
    isFork: boolean;
    status: 'identical' | 'behind' | 'ahead' | 'diverged' | 'unknown';
    aheadBy: number;
    behindBy: number;
  } | null>(null);
  const [isSyncingFork, setIsSyncingFork] = useState(false);
  const [forkSyncMessage, setForkSyncMessage] = useState<string | null>(null);

  // Execution States
  const [executingAction, setExecutingAction] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [missingScope, setMissingScope] = useState<boolean>(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    message: string;
    webUrl: string;
    action: string;
  } | null>(null);

  const cleanUrl = repoUrl.replace(/\/$/, '').replace(/\?.*$/, '');
  const match = cleanUrl.match(/^https:\/\/github\.com\/([^\/]+)\/([^\/]+)(?:\/tree\/([^\/]+)\/(.+))?$/);
  const owner = match ? match[1] : 'repohamster';
  const repo = match ? match[2] : 'assignment';
  const branch = match && match[3] ? match[3] : 'main';
  const subFolder = match && match[4] ? match[4] : '';

  const baseRepoUrl = `https://github.com/${owner}/${repo}`;
  const cloneUrl = `${baseRepoUrl}.git`;
  const defaultCodespacesUrl = `https://codespaces.new/${owner}/${repo}?ref=${branch}`;
  const vscodeUrl = `vscode://vscode.git/clone?url=${encodeURIComponent(cloneUrl)}`;

  const langLower = (language || '').toLowerCase();
  const fwLower = (framework || '').toLowerCase();
  const isPython = langLower.includes('python') || fwLower.includes('fastapi') || fwLower.includes('django') || fwLower.includes('flask');
  const isNode = langLower.includes('javascript') || langLower.includes('typescript') || fwLower.includes('react') || fwLower.includes('express') || fwLower.includes('angular');
  const isJava = (langLower.includes('java') && !langLower.includes('javascript')) || fwLower.includes('spring') || fwLower.includes('maven') || fwLower.includes('gradle');
  const isGo = langLower.includes('go') || fwLower.includes('gin') || fwLower.includes('fiber');
  const isCpp = langLower.includes('c++') || langLower.includes('cpp') || fwLower.includes('cmake');
  const isRust = langLower.includes('rust') || fwLower.includes('cargo');
  const isFullStack = ((isPython || isJava || isGo) && isNode) || langLower.includes('full-stack');

  const gitCommands: string[] = [
    `git clone ${cloneUrl}`,
    subFolder ? `cd ${repo}/${subFolder}` : `cd ${repo}`,
    `git checkout -b fix/solution`,
  ];

  if (isPython) {
    gitCommands.push(
      `# 1. Create and activate Python virtual environment`,
      `python -m venv .venv`,
      `source .venv/bin/activate  # (On Windows: .venv\\Scripts\\activate)`,
      `# 2. Upgrade pip and install all required packages`,
      `pip install --upgrade pip`,
      `pip install -r requirements.txt  # (or backend/requirements.txt if present)`,
      `# 3. Verify public test suite`,
      `pytest`
    );
    if (isFullStack) {
      gitCommands.push(
        `# 4. Frontend dependencies (if React/Node component present)`,
        `npm install  # (or cd frontend && npm install)`
      );
    }
  } else if (isJava) {
    gitCommands.push(
      `# 1. Resolve dependencies and compile`,
      `./mvnw clean test-compile  # (or mvn clean test-compile, or ./gradlew testClasses)`,
      `# 2. Run JUnit test suite`,
      `./mvnw test  # (or mvn test, or ./gradlew test)`
    );
    if (isFullStack) {
      gitCommands.push(
        `# 3. Frontend dependencies (if React/Node component present)`,
        `npm install  # (or cd frontend && npm install)`
      );
    }
  } else if (isGo) {
    gitCommands.push(
      `# 1. Download and verify Go modules`,
      `go mod download`,
      `# 2. Run Go test suite`,
      `go test -v ./...`
    );
    if (isFullStack) {
      gitCommands.push(
        `# 3. Frontend dependencies (if React/Node component present)`,
        `npm install  # (or cd frontend && npm install)`
      );
    }
  } else if (isCpp) {
    gitCommands.push(
      `# 1. Configure and build CMake project`,
      `cmake -B build -S . && cmake --build build`,
      `# 2. Run CTest test suite`,
      `ctest --test-dir build --output-on-failure`
    );
  } else if (isRust) {
    gitCommands.push(
      `# 1. Fetch crates and build`,
      `cargo build`,
      `# 2. Run Cargo test suite`,
      `cargo test`
    );
  } else if (isNode) {
    gitCommands.push(
      `# 1. Install Node dependencies`,
      `npm install`,
      `# 2. Run public test suite`,
      `npm test`
    );
  } else {
    gitCommands.push(
      `# Install dependencies and run tests`,
      `# Fix the bug, run tests locally`
    );
  }

  gitCommands.push(
    `git commit -am "fix: resolve bug and satisfy acceptance criteria"`,
    `git push origin fix/solution`
  );

  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  // Check for existing codespaces when modal opens
  const inspectExistingCodespaces = async () => {
    if (isInspecting) return;
    setIsInspecting(true);
    setGeneralError(null);
    setQuotaError(null);
    setMissingScope(false);

    try {
      const params = new URLSearchParams();
      if (repoUrl) params.set('repoUrl', repoUrl);
      if (assignmentId) params.set('assignmentId', assignmentId);

      const res = await fetch(`/api/candidate/codespace?${params.toString()}`);
      const data = await res.json();

      if (res.ok && data.success) {
        setExistingCodespaces(data.codespaces || []);
        if (data.forkSync) {
          setForkSync(data.forkSync);
        }
        if (data.isMissingScope) {
          setMissingScope(true);
        }
      } else {
        if (data.isMissingScope) {
          setMissingScope(true);
        }
      }
    } catch (err: any) {
      console.warn('[CODESPACE INSPECTOR] Inspection error:', err);
    } finally {
      setIsInspecting(false);
      setHasCheckedExisting(true);
    }
  };

  const handleSyncFork = async (mode: 'sync' | 'reset' = 'sync') => {
    setIsSyncingFork(true);
    setForkSyncMessage(null);
    setGeneralError(null);
    try {
      const res = await fetch('/api/candidate/fork', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl, assignmentId, action: mode }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setForkSyncMessage(
          data.message ||
            (mode === 'reset'
              ? 'Fork successfully reset to upstream challenge template!'
              : 'Fork synced successfully with upstream!')
        );
        inspectExistingCodespaces();
      } else {
        setGeneralError(data.message || 'Failed to sync fork with upstream.');
      }
    } catch (err: any) {
      setGeneralError(err?.message || 'Network error syncing fork with upstream.');
    } finally {
      setIsSyncingFork(false);
    }
  };

  const handleOpenModal = () => {
    setIsOpen(true);
    if (!hasCheckedExisting && !isInspecting) {
      inspectExistingCodespaces();
    }
  };

  /**
   * Execute one of the 3 actions (or fresh creation)
   */
  const handleExecuteCodespaceAction = async (
    action: 'continue' | 'create_keep' | 'create_delete' | 'create',
    targetCodespace?: ExistingCodespace
  ) => {
    if (executingAction !== null) return;
    setExecutingAction(action);
    setGeneralError(null);
    setQuotaError(null);
    setSuccessInfo(null);

    try {
      // 1. Direct optimization for 'continue' if webUrl is already present
      if (action === 'continue' && targetCodespace?.webUrl) {
        window.open(targetCodespace.webUrl, '_blank');
        setSuccessInfo({
          message: `Opening existing Codespace (${targetCodespace.name})...`,
          webUrl: targetCodespace.webUrl,
          action: 'continue',
        });
        setExecutingAction(null);
        return;
      }

      const res = await fetch('/api/candidate/codespace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl,
          assignmentId,
          language,
          framework,
          action,
          existingCodespaceName: targetCodespace?.name || existingCodespaces[0]?.name,
          existingCodespaceUrl: targetCodespace?.webUrl || existingCodespaces[0]?.webUrl,
        }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setSuccessInfo({
          message: data.message || 'Codespace environment ready!',
          webUrl: data.webUrl,
          action,
        });

        if (data.webUrl) {
          window.open(data.webUrl, '_blank');
        }

        // Refresh list
        inspectExistingCodespaces();
      } else {
        if (data.isQuotaExceeded) {
          setQuotaError(
            data.error ||
              'GitHub Codespaces Free Quota Limit Reached. Your account has exhausted its included monthly free hours (120 core hours) or spending limit.'
          );
        } else if (
          data.isMissingScope ||
          data.error?.toLowerCase().includes('codespace') ||
          data.error?.toLowerCase().includes('permission')
        ) {
          setMissingScope(true);
        } else if (data.isLocked) {
          setGeneralError(data.error || 'A Codespace operation is already in progress. Please wait a moment.');
        } else {
          setGeneralError(data.error || data.message || 'Failed to manage Codespace environment.');
        }
      }
    } catch (err: any) {
      setGeneralError(err?.message || 'Network error executing Codespace operation.');
    } finally {
      setExecutingAction(null);
    }
  };

  const primaryExistingCodespace = existingCodespaces[0];

  return (
    <>
      <button
        onClick={handleOpenModal}
        className="flex items-center space-x-2 rounded-lg bg-[var(--yellow-button-bg)] hover:bg-[var(--yellow-button-hover)] text-[var(--yellow-button-text)] px-3.5 py-1.5 text-xs font-extrabold transition shadow-[var(--yellow-glow)] active:scale-95"
      >
        <Terminal className="h-3.5 w-3.5 stroke-[2.5]" />
        <span>&lt;&gt; Code</span>
        <ArrowUpRight className="h-3 w-3" />
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--gh-border)] bg-[var(--gh-bg)] p-6 shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--gh-border)] pb-4">
              <div className="flex items-center space-x-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--gh-bg-secondary)] border border-[var(--yellow-primary)]/50 p-1">
                  <HamsterMascot variant="normal" size={32} />
                </div>
                <div>
                  <h3 className="font-bold text-[var(--gh-text)] text-base">Launch Assessment Workspace</h3>
                  <p className="text-xs text-[var(--gh-text-muted)] font-mono">{cleanUrl}</p>
                </div>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                className="rounded-lg p-1 text-[var(--gh-text-muted)] hover:text-[var(--gh-text)] hover:bg-[var(--gh-bg-tertiary)] transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* AI Integrity & Guardrails Notice (Yellow + Dark) */}
            <div className="mt-4 rounded-xl border border-[var(--amber-badge-border)] bg-[var(--amber-badge-bg)] p-3 flex items-start space-x-3 text-xs">
              <ShieldAlert className="h-4 w-4 text-[var(--yellow-bright)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-semibold text-[var(--amber-badge-text)]">Assessment AI Integrity Guardrails:</span>
                <p className="text-[var(--amber-badge-text)] text-[11px] leading-relaxed">
                  Inline code autocompletion (Copilot Ghost Text) is disabled in this environment for assessment integrity. You can ask for conceptual debugging help using the <strong className="text-[var(--yellow-bright)]">RepoHamster AI Mentor</strong>. All questions asked to the AI are recorded in your assessment audit log for reviewer evaluation.
                </p>
              </div>
            </div>

            {/* Missing Codespace Permission Callout */}
            {missingScope && (
              <div className="mt-4 rounded-xl border border-[var(--amber-badge-border)] bg-[var(--amber-badge-bg)] p-3.5 space-y-2 text-xs">
                <div className="flex items-center space-x-2 text-[var(--amber-badge-text)] font-bold font-mono">
                  <AlertTriangle className="h-4 w-4 text-[var(--yellow-bright)]" />
                  <span>Codespace Permission Required</span>
                </div>
                <p className="text-[var(--amber-badge-text)] text-[11px]">
                  Your GitHub session needs authorization to manage Codespaces. Click below to grant Codespace permissions.
                </p>
                <button
                  onClick={() => signIn('github', { callbackUrl: window.location.href })}
                  className="rounded-lg bg-[var(--yellow-button-bg)] px-3 py-1.5 text-xs font-bold text-[var(--yellow-button-text)] hover:bg-[var(--yellow-button-hover)] transition"
                >
                  Authorize GitHub Codespaces Permission
                </button>
              </div>
            )}

            {/* Quota Exceeded High-Visibility Alert */}
            {quotaError && (
              <div className="mt-4 rounded-xl border border-rose-500/60 bg-rose-500/10 p-4 space-y-3 animate-in fade-in">
                <div className="flex items-center space-x-2 text-rose-500 font-bold text-xs uppercase font-mono">
                  <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0" />
                  <span>GitHub Codespaces Free Quota Limit Reached</span>
                </div>
                <p className="text-xs text-[var(--gh-text-secondary)] leading-relaxed font-sans">
                  GitHub rejected environment creation because your GitHub account has exhausted its included monthly free quota (120 core hours) or spending limit.
                </p>
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-[11px] font-mono text-[var(--gh-text)] space-y-1.5">
                  <div className="font-bold flex items-center space-x-1.5 text-rose-500">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--yellow-bright)]" />
                    <span>Future Solutions &amp; Alternatives (Planned):</span>
                  </div>
                  <p className="text-[var(--gh-text-secondary)] text-[11px]">
                    We are engineering automated local devcontainer orchestration and sponsored cloud runners so candidates never get blocked by GitHub quota exhaustion.
                  </p>
                  <p className="text-[var(--yellow-bright)] font-bold text-[11px] pt-1">
                    👉 Immediate Fix: Clone the repository locally using Option 3 below to complete and submit your bugfix without using any Codespaces quota!
                  </p>
                </div>
              </div>
            )}

            {generalError && (
              <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-500 font-mono animate-in fade-in space-y-2">
                <div className="flex items-center space-x-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0" />
                  <span>{generalError}</span>
                </div>
                {generalError.includes('404') && (
                  <div className="text-[11px] text-[var(--gh-text-secondary)] font-sans pt-1">
                    💡 <strong>Why this happens:</strong> GitHub returns 404 when your current session token lacks the <code>codespace</code> permission, or if the repository fork is still propagating on GitHub.
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        onClick={() => signIn('github', { callbackUrl: window.location.href })}
                        className="rounded-lg bg-[var(--yellow-button-bg)] px-3 py-1.5 text-xs font-bold text-[var(--yellow-button-text)] hover:bg-[var(--yellow-button-hover)] transition"
                      >
                        Re-Authenticate with GitHub (Authorize Codespaces)
                      </button>
                      <a
                        href={defaultCodespacesUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3 py-1.5 text-xs text-[var(--gh-text-secondary)] hover:text-[var(--gh-text)] transition"
                      >
                        Launch Fallback Wizard (codespaces.new)
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}

            {successInfo && (
              <div className="mt-4 rounded-lg border border-[var(--yellow-primary)]/40 bg-[var(--amber-badge-bg)] p-3 text-xs text-[var(--amber-badge-text)] font-mono animate-in fade-in flex items-center justify-between">
                <span>✅ {successInfo.message}</span>
                <a
                  href={successInfo.webUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded bg-[var(--yellow-button-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--yellow-button-text)] hover:bg-[var(--yellow-button-hover)]"
                >
                  Open Codespace
                </a>
              </div>
            )}

            {/* Launch Instructions & Workspace Actions */}
            <div className="mt-5 space-y-4">
              {/* Intelligent Codespaces Section */}
              <div className="rounded-xl border border-[var(--yellow-primary)]/40 bg-[var(--amber-badge-bg)]/30 p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--yellow-bright)] font-mono flex items-center space-x-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--yellow-bright)]" />
                    <span>Option 1: Direct Cloud Codespace (Zero Setup)</span>
                  </h4>
                  <span className="text-[10px] font-mono text-[var(--amber-badge-text)] bg-[var(--amber-badge-bg)] border border-[var(--amber-badge-border)] px-2 py-0.5 rounded-full font-bold">
                    Recommended
                  </span>
                </div>

                {/* Pre-configured Language Environment Notice */}
                <div className="flex items-center space-x-2 text-[11px] font-mono text-[var(--yellow-bright)] bg-[var(--yellow-primary)]/10 px-3 py-1.5 rounded-lg border border-[var(--yellow-primary)]/20">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--yellow-bright)]" />
                  <span>
                    {isPython
                      ? 'Pre-configured Python 3.12 workspace: pip packages and requirements.txt install automatically on start.'
                      : isJava
                      ? 'Pre-configured Java 21 workspace: Maven/Gradle dependencies, OpenJDK, and JUnit test harness ready on start.'
                      : isGo
                      ? 'Pre-configured Go 1.22 workspace: Go toolchain, modules downloaded, and go test ready on start.'
                      : isCpp
                      ? 'Pre-configured C++ workspace: CMake, GCC/Clang compilers, and ctest harness ready on start.'
                      : isRust
                      ? 'Pre-configured Rust workspace: Cargo toolchain, crates, and cargo test ready on start.'
                      : `Pre-configured ${language || 'multi-language'} workspace: runtimes and test suites ready immediately.`}
                  </span>
                </div>

                {/* Loading inspection */}
                {isInspecting && (
                  <div className="flex items-center space-x-2 text-xs text-[var(--gh-text-muted)] py-2">
                    <Loader2 className="h-4 w-4 animate-spin text-[var(--yellow-bright)]" />
                    <span>Checking existing active Codespaces for {repo}...</span>
                  </div>
                )}

                {/* Fork Sync Alert Banner */}
                {!isInspecting && forkSync?.behindBy && forkSync.behindBy > 0 && (
                  <div className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <div className="flex items-center space-x-2.5">
                      <RefreshCw
                        className="h-4 w-4 text-[var(--yellow-bright)] shrink-0 animate-spin"
                        style={{ animationDuration: '4s' }}
                      />
                      <div>
                        <div className="font-bold text-[var(--gh-text)]">Challenge Updates Available</div>
                        <div className="text-[11px] text-[var(--gh-text-secondary)]">
                          Your fork is{' '}
                          <span className="text-[var(--yellow-bright)] font-mono font-bold">
                            {forkSync.behindBy} commit(s)
                          </span>{' '}
                          behind upstream. Syncing or starting fresh will apply the latest runtime and AI guardrails.
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => handleSyncFork('sync')}
                      disabled={isSyncingFork}
                      className="ml-3 shrink-0 rounded-lg bg-[var(--yellow-button-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--yellow-button-text)] hover:bg-[var(--yellow-button-hover)] transition disabled:opacity-50"
                    >
                      {isSyncingFork ? 'Syncing...' : 'Sync Fork'}
                    </button>
                  </div>
                )}

                {/* Fork Sync Success Message */}
                {forkSyncMessage && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-300 flex items-center space-x-2">
                    <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{forkSyncMessage}</span>
                  </div>
                )}

                {/* 3 Choices when existing codespaces exist */}
                {!isInspecting && hasCheckedExisting && existingCodespaces.length > 0 && primaryExistingCodespace && (
                  <div className="space-y-3 pt-1">
                    <div className="rounded-lg border border-[var(--amber-badge-border)] bg-[var(--amber-badge-bg)] p-3 text-xs text-[var(--amber-badge-text)]">
                      <div className="flex items-center space-x-2 font-bold mb-1">
                        <Clock className="h-3.5 w-3.5 text-[var(--yellow-bright)]" />
                        <span>Previous Codespace Detected:</span>
                        <code className="text-[var(--gh-text)] font-mono">{primaryExistingCodespace.name}</code>
                      </div>
                      <p className="text-[11px] text-[var(--gh-text-secondary)]">
                        Status: <span className="font-mono text-[var(--yellow-bright)]">{primaryExistingCodespace.state}</span>
                        {primaryExistingCodespace.lastUsedAt && (
                          <span className="text-[var(--gh-text-muted)] ml-2">
                            • Last active {new Date(primaryExistingCodespace.lastUsedAt).toLocaleString()}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="text-xs font-semibold text-[var(--gh-text)]">
                      Choose how you want to proceed with this challenge environment:
                    </div>

                    <div className="grid grid-cols-1 gap-2.5">
                      {/* Choice 1: Continue to Old Codespace */}
                      <button
                        onClick={() => handleExecuteCodespaceAction('continue', primaryExistingCodespace)}
                        disabled={!!executingAction}
                        className="flex items-center justify-between rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-3 text-left hover:border-[var(--yellow-primary)] hover:bg-[var(--gh-bg-tertiary)] transition group disabled:opacity-50"
                      >
                        <div className="flex items-center space-x-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--amber-badge-bg)] border border-[var(--amber-badge-border)] text-[var(--yellow-bright)] group-hover:scale-105 transition">
                            <Play className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[var(--gh-text)] group-hover:text-[var(--yellow-bright)] transition">
                              1. Continue to old Codespace for {repo}
                            </div>
                            <div className="text-[11px] text-[var(--gh-text-muted)]">
                              Resume your previous environment with all unstaged progress and files intact.
                            </div>
                          </div>
                        </div>
                        <ArrowUpRight className="h-4 w-4 text-[var(--gh-text-muted)] group-hover:text-[var(--yellow-bright)] transition" />
                      </button>

                      {/* Choice 2: Create new codespace and keep the old one */}
                      <button
                        onClick={() => handleExecuteCodespaceAction('create_keep', primaryExistingCodespace)}
                        disabled={!!executingAction}
                        className="flex items-center justify-between rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-3 text-left hover:border-[var(--yellow-primary)] hover:bg-[var(--gh-bg-tertiary)] transition group disabled:opacity-50"
                      >
                        <div className="flex items-center space-x-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--amber-badge-bg)] border border-[var(--amber-badge-border)] text-[var(--yellow-bright)] group-hover:scale-105 transition">
                            {executingAction === 'create_keep' ? (
                              <Loader2 className="h-4 w-4 animate-spin text-[var(--yellow-bright)]" />
                            ) : (
                              <Layers className="h-4 w-4" />
                            )}
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[var(--gh-text)] group-hover:text-[var(--yellow-bright)] transition">
                              2. Create new Codespace and keep the old one
                            </div>
                            <div className="text-[11px] text-[var(--gh-text-muted)]">
                              Spin up a fresh isolated cloud workspace while keeping your previous Codespace active.
                            </div>
                          </div>
                        </div>
                        <Zap className="h-4 w-4 text-[var(--gh-text-muted)] group-hover:text-[var(--yellow-bright)] transition" />
                      </button>

                      {/* Choice 3: Create new codespace and delete previous codespace */}
                      <button
                        onClick={() => handleExecuteCodespaceAction('create_delete', primaryExistingCodespace)}
                        disabled={!!executingAction}
                        className="flex items-center justify-between rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-3 text-left hover:border-rose-500 hover:bg-[var(--gh-bg-tertiary)] transition group disabled:opacity-50"
                      >
                        <div className="flex items-center space-x-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-500 group-hover:scale-105 transition">
                            {executingAction === 'create_delete' ? (
                              <Loader2 className="h-4 w-4 animate-spin text-rose-500" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[var(--gh-text)] group-hover:text-rose-500 transition">
                              3. Start Fresh: Reset fork to upstream & delete previous Codespace
                            </div>
                            <div className="text-[11px] text-[var(--gh-text-muted)]">
                              Hard-resets your GitHub fork to the latest challenge code, devcontainer & AI guardrails, and cleans up old instance to preserve quota.
                            </div>
                          </div>
                        </div>
                        <RotateCw className="h-4 w-4 text-[var(--gh-text-muted)] group-hover:text-rose-500 transition" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Fresh creation when NO existing codespace exists */}
                {!isInspecting && hasCheckedExisting && existingCodespaces.length === 0 && (
                  <div className="space-y-3">
                    <p className="text-xs text-[var(--gh-text-secondary)]">
                      Creates a dedicated GitHub Codespace directly for{' '}
                      <code className="text-[var(--yellow-bright)] font-mono">{candidateGithubUsername || owner}/{repo}</code> and redirects directly to your active browser IDE.
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        onClick={() => handleExecuteCodespaceAction('create')}
                        disabled={!!executingAction}
                        className="flex items-center space-x-2 rounded-xl bg-[var(--yellow-button-bg)] px-4 py-2.5 text-xs font-bold text-[var(--yellow-button-text)] hover:bg-[var(--yellow-button-hover)] transition shadow-[var(--yellow-glow)] active:scale-95 disabled:opacity-50"
                      >
                        {executingAction === 'create' ? (
                          <Loader2 className="h-4 w-4 animate-spin text-current" />
                        ) : (
                          <Zap className="h-4 w-4 text-current" />
                        )}
                        <span>
                          {executingAction === 'create'
                            ? 'Creating & Booting Codespace...'
                            : `⚡ Create & Launch Codespace directly`}
                        </span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>

                      <a
                        href={defaultCodespacesUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center space-x-1.5 rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] px-3.5 py-2 text-xs font-semibold text-[var(--gh-text-secondary)] hover:text-[var(--gh-text)] transition active:scale-95"
                        title="Fallback: Open codespaces.new creation screen on GitHub"
                      >
                        <Terminal className="h-3.5 w-3.5 text-[var(--yellow-bright)]" />
                        <span>Fallback Wizard</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                )}
              </div>

              {/* Option 2: VS Code Desktop & Direct Upstream */}
              <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--yellow-bright)] font-mono flex items-center space-x-1.5">
                    <Monitor className="h-3.5 w-3.5" />
                    <span>Option 2: Local VS Code Desktop</span>
                  </h4>
                </div>
                <p className="text-xs text-[var(--gh-text-secondary)]">
                  Open the repository in your local VS Code editor via desktop protocol.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href={vscodeUrl}
                    onClick={() => {
                      setVsCodeLaunched(true);
                      setTimeout(() => setVsCodeLaunched(false), 6000);
                    }}
                    className="flex items-center space-x-2 rounded-xl bg-[var(--yellow-button-bg)] px-4 py-2 text-xs font-bold text-[var(--yellow-button-text)] hover:bg-[var(--yellow-button-hover)] transition shadow-[var(--yellow-glow)] active:scale-95"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    <span>Open in VS Code (Desktop)</span>
                  </a>

                  <a
                    href={cleanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center space-x-1.5 rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--gh-text-secondary)] hover:text-[var(--gh-text)] transition active:scale-95"
                  >
                    <GitFork className="h-3.5 w-3.5 text-[var(--yellow-bright)]" />
                    <span>View Upstream on GitHub</span>
                  </a>
                </div>

                {vsCodeLaunched && (
                  <div className="rounded-lg border border-[var(--yellow-primary)]/40 bg-[var(--amber-badge-bg)] p-2.5 text-xs text-[var(--amber-badge-text)] font-mono animate-in fade-in duration-150">
                    Launching VS Code Desktop protocol... If your browser prompted for permission, click &ldquo;Open Visual Studio Code&rdquo;. Alternatively, copy the Git Clone command below.
                  </div>
                )}
              </div>

              {/* Option 3: Local CLI */}
              <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-4">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--gh-text-muted)] font-mono">
                    Option 3: Terminal / Manual Git Workflow (Zero Quota Used)
                  </h4>
                  <button
                    onClick={() => handleCopy(gitCommands.join('\n'), 99)}
                    className="flex items-center space-x-1 text-[11px] font-mono text-[var(--yellow-bright)] hover:underline"
                  >
                    {copiedIndex === 99 ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedIndex === 99 ? 'Copied' : 'Copy Commands'}</span>
                  </button>
                </div>

                <div className="rounded-lg bg-[var(--gh-bg-code)] p-3 font-mono text-xs text-[var(--gh-text)] space-y-1 overflow-x-auto border border-[var(--gh-border)]">
                  {gitCommands.map((cmd, i) => (
                    <div key={i} className="flex items-center justify-between group">
                      <span className={cmd.startsWith('#') ? 'text-[var(--gh-text-muted)]' : 'text-[var(--yellow-bright)] font-semibold'}>{cmd}</span>
                      {!cmd.startsWith('#') && (
                        <button
                          onClick={() => handleCopy(cmd, i)}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--gh-text-muted)] hover:text-[var(--gh-text)] transition"
                        >
                          {copiedIndex === i ? <Check className="h-3 w-3 text-[var(--yellow-bright)]" /> : <Copy className="h-3 w-3" />}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* PR Submission Instructions */}
              <div className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg-secondary)] p-3 text-xs text-[var(--gh-text-secondary)] font-mono">
                <span className="font-semibold text-[var(--gh-text)]">How Evaluation Works:</span> Open a Pull Request targeting <code className="text-[var(--yellow-bright)] font-mono">{branch}</code>. RepoHamster automatically runs the repository test suite via GitHub CI to evaluate your code.
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setIsOpen(false)}
                className="rounded-xl border border-[var(--gh-border)] bg-[var(--gh-bg)] px-4 py-2 text-xs font-semibold text-[var(--gh-text-secondary)] hover:text-[var(--gh-text)] hover:bg-[var(--gh-bg-secondary)] transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
