import { useEffect, useRef, useState } from 'react';
import type { SpawnedWebContainerProcess, TerminalDimensions } from '../../services/webcontainer';

export type TerminalSessionStatus = 'loading' | 'booting' | 'ready' | 'exited' | 'error';

export interface TerminalLike {
  cols: number;
  rows: number;
  write: (data: string) => void;
  writeln?: (data: string) => void;
  onData: (listener: (data: string) => void) => { dispose: () => void };
  onResize: (listener: (size: { cols: number; rows: number }) => void) => { dispose: () => void };
}

export interface BoundShellSession {
  resize: (dimensions: TerminalDimensions) => void;
  dispose: () => Promise<void>;
}

export interface BindTerminalProcessOptions {
  onExit?: (code: number) => void;
}

function clampDimensions(dimensions: TerminalDimensions): TerminalDimensions {
  return {
    cols: Math.max(2, Math.floor(dimensions.cols)),
    rows: Math.max(2, Math.floor(dimensions.rows)),
  };
}

export function bindTerminalToProcess(
  terminal: TerminalLike,
  process: SpawnedWebContainerProcess,
  options: BindTerminalProcessOptions = {}
): BoundShellSession {
  let disposed = false;

  const writer = process.input ? process.input.getWriter() : null;
  const reader = process.output.getReader();

  const resize = (dimensions: TerminalDimensions) => {
    if (disposed) return;
    try {
      process.resize?.(clampDimensions(dimensions));
    } catch {
      // Ignore resize failures on exited processes
    }
  };

  const dataDisposable = terminal.onData((data) => {
    if (disposed || !writer) return;
    void writer.write(data).catch(() => {
      // Ignore write failures when shell is closing
    });
  });

  const resizeDisposable = terminal.onResize(({ cols, rows }) => {
    resize({ cols, rows });
  });

  const outputPump = (async () => {
    try {
      while (!disposed) {
        const { done, value } = await reader.read();
        if (done || disposed) break;
        if (value) {
          terminal.write(value);
        }
      }
    } catch {
      // Ignore stream cancellation / abort errors during teardown
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // Already released
      }
    }
  })();

  void process.exit
    .then((code) => {
      if (!disposed) {
        options.onExit?.(code);
      }
    })
    .catch(() => {
      if (!disposed) {
        options.onExit?.(1);
      }
    });

  return {
    resize,
    dispose: async () => {
      if (disposed) return;
      disposed = true;

      try {
        dataDisposable.dispose();
      } catch {
        // ignore
      }
      try {
        resizeDisposable.dispose();
      } catch {
        // ignore
      }
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
      await outputPump;
      if (writer) {
        try {
          writer.releaseLock();
        } catch {
          // ignore
        }
      }
      try {
        process.kill();
      } catch {
        // ignore
      }
    },
  };
}

export interface WebContainerTerminalProps {
  isVisible: boolean;
  restartNonce: number;
  onStatusChange?: (status: TerminalSessionStatus) => void;
  onLog?: (level: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

export default function WebContainerTerminal({
  isVisible,
  restartNonce,
  onStatusChange,
  onLog,
}: WebContainerTerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<import('@xterm/xterm').Terminal | null>(null);
  const fitAddonRef = useRef<import('@xterm/addon-fit').FitAddon | null>(null);
  const sessionRef = useRef<BoundShellSession | null>(null);
  const isVisibleRef = useRef(isVisible);
  isVisibleRef.current = isVisible;

  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;
  const onLogRef = useRef(onLog);
  onLogRef.current = onLog;

  const [terminalReady, setTerminalReady] = useState(false);
  const [status, setStatus] = useState<TerminalSessionStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const updateStatus = (next: TerminalSessionStatus) => {
    setStatus(next);
    onStatusChangeRef.current?.(next);
  };

  const fitTerminal = () => {
    const el = containerRef.current;
    const fitAddon = fitAddonRef.current;
    const terminal = terminalRef.current;
    if (!el || !fitAddon || !terminal) return;
    if (el.clientWidth <= 0 || el.clientHeight <= 0) return;
    try {
      fitAddon.fit();
      sessionRef.current?.resize({ cols: terminal.cols, rows: terminal.rows });
    } catch {
      // Ignore transient layout measurements while hidden or transitioning
    }
  };

  useEffect(() => {
    let disposed = false;
    let rafId = 0;
    let resizeObserver: ResizeObserver | null = null;

    const initTerminal = async () => {
      try {
        const [{ Terminal }, { FitAddon }] = await Promise.all([
          import('@xterm/xterm'),
          import('@xterm/addon-fit'),
          import('@xterm/xterm/css/xterm.css'),
        ]);

        if (disposed || !containerRef.current) return;

        const terminal = new Terminal({
          cursorBlink: true,
          convertEol: true,
          scrollback: 2000,
          fontSize: 12,
          lineHeight: 1.35,
          fontFamily:
            "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
          theme: {
            background: '#0d0d12',
            foreground: '#e4e4ec',
            cursor: '#8b5cf6',
            cursorAccent: '#0d0d12',
            selectionBackground: 'rgba(139, 92, 246, 0.35)',
            black: '#18181f',
            red: '#f87171',
            green: '#34d399',
            yellow: '#fbbf24',
            blue: '#60a5fa',
            magenta: '#c084fc',
            cyan: '#22d3ee',
            white: '#e4e4ec',
            brightBlack: '#71718a',
            brightRed: '#fca5a5',
            brightGreen: '#6ee7b7',
            brightYellow: '#fde68a',
            brightBlue: '#93c5fd',
            brightMagenta: '#d8b4fe',
            brightCyan: '#67e8f9',
            brightWhite: '#ffffff',
          },
        });

        const fitAddon = new FitAddon();
        terminal.loadAddon(fitAddon);
        terminal.open(containerRef.current);

        terminalRef.current = terminal;
        fitAddonRef.current = fitAddon;

        fitTerminal();

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            if (rafId) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
              fitTerminal();
            });
          });
          resizeObserver.observe(containerRef.current);
        }

        setTerminalReady(true);
      } catch (err) {
        if (disposed) return;
        const msg = err instanceof Error ? err.message : 'Failed to load terminal emulator';
        setErrorMessage(msg);
        updateStatus('error');
      }
    };

    void initTerminal();

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      const activeSession = sessionRef.current;
      sessionRef.current = null;
      if (activeSession) {
        void activeSession.dispose();
      }
      terminalRef.current?.dispose();
      terminalRef.current = null;
      fitAddonRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!terminalReady) return;
    const terminal = terminalRef.current;
    if (!terminal) return;

    let cancelled = false;

    const startShell = async () => {
      const previous = sessionRef.current;
      sessionRef.current = null;
      if (previous) {
        await previous.dispose();
      }
      if (cancelled) return;

      setErrorMessage(null);
      updateStatus('booting');

      if (restartNonce > 0) {
        terminal.writeln('\r\n\x1b[2m[terminal] Restarting /bin/jsh shell...\x1b[0m');
      }

      try {
        const { spawnWebContainerShell } = await import('../../services/webcontainer');
        if (cancelled) return;

        const proc = await spawnWebContainerShell({
          dimensions: { cols: terminal.cols, rows: terminal.rows },
          onLog: (level, message) => onLogRef.current?.(level, message),
        });

        if (cancelled) {
          try {
            proc.kill();
          } catch {
            // ignore
          }
          return;
        }

        const bound = bindTerminalToProcess(terminal, proc, {
          onExit: (code) => {
            terminal.writeln(`\r\n\x1b[33m[shell exited with code ${code}]\x1b[0m`);
            updateStatus('exited');
          },
        });

        sessionRef.current = bound;
        updateStatus('ready');
        fitTerminal();
        if (isVisibleRef.current) {
          terminal.focus();
        }
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Failed to start WebContainer shell';
        setErrorMessage(msg);
        terminal.writeln(`\r\n\x1b[31m[terminal] ${msg}\x1b[0m`);
        updateStatus('error');
      }
    };

    void startShell();

    return () => {
      cancelled = true;
      const active = sessionRef.current;
      sessionRef.current = null;
      if (active) {
        void active.dispose();
      }
    };
  }, [terminalReady, restartNonce]);

  useEffect(() => {
    if (!isVisible || !terminalReady) return;
    const rafId = requestAnimationFrame(() => {
      fitTerminal();
      terminalRef.current?.focus();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isVisible, terminalReady]);

  return (
    <div className="relative h-full w-full bg-[#0d0d12]">
      {(status === 'loading' || status === 'booting') && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-[#0d0d12]/85 font-mono text-mono-sm text-on-surface-muted pointer-events-none"
        >
          <span className="w-2 h-2 rounded-full bg-warning animate-pulse" aria-hidden="true" />
          <span>
            {status === 'loading' ? 'Loading xterm.js terminal...' : 'Booting WebContainer shell (/bin/jsh)...'}
          </span>
        </div>
      )}
      {status === 'error' && errorMessage && (
        <div
          role="alert"
          className="absolute top-2 right-2 left-2 z-10 rounded border border-error/40 bg-error/10 px-2.5 py-1.5 font-mono text-[11px] text-error"
        >
          {errorMessage}
        </div>
      )}
      <div
        ref={containerRef}
        data-testid="webcontainer-xterm-host"
        className="h-full w-full px-2 py-1.5"
      />
    </div>
  );
}
