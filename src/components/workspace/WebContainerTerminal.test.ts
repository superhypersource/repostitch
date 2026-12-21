import { describe, expect, it, vi } from 'vitest';
import type { SpawnedWebContainerProcess } from '../../services/webcontainer';
import { bindTerminalToProcess, type TerminalLike } from './WebContainerTerminal';

function createFakeTerminal(cols = 80, rows = 24) {
  const written: string[] = [];
  const dataListeners = new Set<(data: string) => void>();
  const resizeListeners = new Set<(size: { cols: number; rows: number }) => void>();

  const terminal: TerminalLike = {
    cols,
    rows,
    write: (data: string) => {
      written.push(data);
    },
    onData: (listener) => {
      dataListeners.add(listener);
      return {
        dispose: () => {
          dataListeners.delete(listener);
        },
      };
    },
    onResize: (listener) => {
      resizeListeners.add(listener);
      return {
        dispose: () => {
          resizeListeners.delete(listener);
        },
      };
    },
  };

  return {
    terminal,
    written,
    emitData: (data: string) => {
      for (const listener of dataListeners) {
        listener(data);
      }
    },
    emitResize: (nextCols: number, nextRows: number) => {
      terminal.cols = nextCols;
      terminal.rows = nextRows;
      for (const listener of resizeListeners) {
        listener({ cols: nextCols, rows: nextRows });
      }
    },
    listenerCounts: () => ({ data: dataListeners.size, resize: resizeListeners.size }),
  };
}

function createMockShellProcess() {
  const receivedInput: string[] = [];
  let outputController: ReadableStreamDefaultController<string> | null = null;
  let resolveExit: ((code: number) => void) | null = null;

  const output = new ReadableStream<string>({
    start(controller) {
      outputController = controller;
    },
  });

  const input = new WritableStream<string>({
    write(chunk) {
      receivedInput.push(chunk);
    },
  });

  const kill = vi.fn();
  const resize = vi.fn();
  const exit = new Promise<number>((resolve) => {
    resolveExit = resolve;
  });

  const process: SpawnedWebContainerProcess = {
    output,
    input,
    exit,
    kill,
    resize,
  };

  return {
    process,
    receivedInput,
    kill,
    resize,
    pushOutput: (chunk: string) => outputController?.enqueue(chunk),
    closeOutput: () => outputController?.close(),
    finishExit: (code: number) => resolveExit?.(code),
  };
}

describe('bindTerminalToProcess', () => {
  it('forwards keystrokes (including Ctrl+C) to process.input and streams ANSI output to terminal', async () => {
    const fakeTerm = createFakeTerminal(90, 28);
    const mockProc = createMockShellProcess();

    const session = bindTerminalToProcess(fakeTerm.terminal, mockProc.process);

    fakeTerm.emitData('npm install zod\r');
    fakeTerm.emitData('\x03');

    mockProc.pushOutput('\x1b[32madded 1 package\x1b[0m\r\n');
    await vi.waitFor(() => {
      expect(mockProc.receivedInput).toEqual(['npm install zod\r', '\x03']);
      expect(fakeTerm.written).toEqual(['\x1b[32madded 1 package\x1b[0m\r\n']);
    });

    await session.dispose();
  });

  it('forwards clamped resize dimensions and cleans up streams, listeners, and process on dispose', async () => {
    const fakeTerm = createFakeTerminal(80, 24);
    const mockProc = createMockShellProcess();
    const onExit = vi.fn();

    const session = bindTerminalToProcess(fakeTerm.terminal, mockProc.process, { onExit });

    fakeTerm.emitResize(120, 32);
    fakeTerm.emitResize(0, 1);

    expect(mockProc.resize).toHaveBeenNthCalledWith(1, { cols: 120, rows: 32 });
    expect(mockProc.resize).toHaveBeenNthCalledWith(2, { cols: 2, rows: 2 });
    expect(fakeTerm.listenerCounts()).toEqual({ data: 1, resize: 1 });

    await session.dispose();

    expect(mockProc.kill).toHaveBeenCalledTimes(1);
    expect(fakeTerm.listenerCounts()).toEqual({ data: 0, resize: 0 });
    expect(mockProc.process.input?.locked).toBe(false);
    expect(mockProc.process.output.locked).toBe(false);

    // Late exit after dispose should not invoke onExit
    mockProc.finishExit(0);
    await Promise.resolve();
    expect(onExit).not.toHaveBeenCalled();
  });

  it('invokes onExit when shell exits normally while attached', async () => {
    const fakeTerm = createFakeTerminal();
    const mockProc = createMockShellProcess();
    const onExit = vi.fn();

    const session = bindTerminalToProcess(fakeTerm.terminal, mockProc.process, { onExit });
    mockProc.finishExit(130);

    await vi.waitFor(() => {
      expect(onExit).toHaveBeenCalledWith(130);
    });

    await session.dispose();
  });
});
