import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRESET_REPOS } from './github';
import { synthesizeProductBlueprint } from './productSynthesizer';
import { generateStitchHtml, refineStitchHtml } from './generativeUiEngine';
import { useStitchStore } from '../store/useStitchStore';
import type { SwarmStepEntry } from '../types/repostitch';

afterEach(() => {
  vi.unstubAllGlobals();
  useStitchStore.setState({
    activeAbortController: null,
    isSynthesizing: false,
    isGeneratingDesign: false,
    swarmSteps: [],
    liveStreamPreview: '',
    sessionTokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    geminiApiKey: null,
    openRouterApiKey: null,
  });
});

describe('SwarmStepEntry telemetry and AbortSignal cancellation', () => {
  const sampleRepos = [PRESET_REPOS['shadcn/ui'], PRESET_REPOS['vercel/ai-chatbot']];

  it('emits running events before each stage and updates with duration, model, usage, iteration, and rubricScore', async () => {
    const encoder = new TextEncoder();
    const mockBlueprintJson = JSON.stringify({
      productName: 'StreamCraft',
      tagline: 'Live stitched AI workspace',
      targetAudience: 'Engineers',
      coreProblemSolved: 'Opaque AI synthesis',
      repoRoleMap: [
        { slug: 'shadcn/ui', role: 'UI Primitives', contribution: 'Design system' },
        { slug: 'vercel/ai-chatbot', role: 'AI Engine', contribution: 'Streaming chat' },
      ],
    });

    const mockFetch = vi.fn(async (url: string) => {
      if (String(url).includes('openrouter.ai')) {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                `data: {"model":"nvidia/nemotron-3-nano-30b-a3b:free","choices":[{"delta":{"content":${JSON.stringify(mockBlueprintJson)}}}]}\n\n`
              )
            );
            controller.enqueue(
              encoder.encode(
                'data: {"choices":[{"delta":{}}],"usage":{"prompt_tokens":310,"completion_tokens":140,"total_tokens":450}}\n\n'
              )
            );
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', mockFetch);

    const emitted: SwarmStepEntry[] = [];
    const chunks: string[] = [];

    const blueprint = await synthesizeProductBlueprint({
      projectTitle: 'StreamCraft',
      repos: sampleRepos,
      llmConfig: {
        provider: 'openrouter',
        openRouterApiKey: 'test-key',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
        geminiApiKey: null,
      },
      onChunk: (c) => chunks.push(c),
      onSwarmStep: (entry) => emitted.push({ ...entry }),
    });

    // Every stage must emit a running state before its terminal state
    for (const stage of ['scout', 'architect', 'inventor', 'retaker'] as const) {
      const stageEvents = emitted.filter((e) => e.stage === stage);
      expect(stageEvents.length).toBeGreaterThanOrEqual(2);
      expect(stageEvents[0].status).toBe('running');
      const finalEvent = stageEvents[stageEvents.length - 1];
      expect(['done', 'retake']).toContain(finalEvent.status);
      expect(typeof finalEvent.durationMs).toBe('number');
      expect(typeof finalEvent.iteration).toBe('number');
      expect(typeof finalEvent.rubricScore).toBe('number');
    }

    const inventorFinal = blueprint.swarmLog?.find((s) => s.stage === 'inventor');
    expect(inventorFinal?.model).toBe('nvidia/nemotron-3-nano-30b-a3b:free');
    expect(inventorFinal?.tokenUsage).toEqual({
      promptTokens: 310,
      completionTokens: 140,
      totalTokens: 450,
    });
    expect(chunks.join('')).toContain('StreamCraft');
    expect(blueprint.tokenUsage?.totalTokens).toBe(450);
  });

  it('marks active generateStitchHtml and refineStitchHtml steps cancelled on AbortSignal', async () => {
    const controller = new AbortController();
    const mockFetch = vi.fn((url: string, init?: RequestInit) => {
      if (String(url).includes('openrouter.ai')) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Cancelled by user', 'AbortError'));
          });
        });
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', mockFetch);

    const blueprint = await synthesizeProductBlueprint({
      projectTitle: 'AbortTest',
      repos: sampleRepos,
      llmConfig: {
        provider: 'openrouter',
        openRouterApiKey: null,
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
        geminiApiKey: null,
      },
    });

    const genSteps: SwarmStepEntry[] = [];
    const genPromise = generateStitchHtml({
      blueprint,
      repos: sampleRepos,
      surface: 'dashboard',
      presetId: 'obsidian',
      llmConfig: {
        provider: 'openrouter',
        openRouterApiKey: 'test-key',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
        geminiApiKey: null,
      },
      signal: controller.signal,
      onSwarmStep: (entry) => genSteps.push({ ...entry }),
    });

    controller.abort(new DOMException('Cancelled by user', 'AbortError'));
    await expect(genPromise).rejects.toMatchObject({ name: 'AbortError' });
    expect(genSteps[0].status).toBe('running');
    expect(genSteps[genSteps.length - 1].status).toBe('cancelled');

    // Also verify refineStitchHtml aborts cleanly
    const refineController = new AbortController();
    const refineSteps: SwarmStepEntry[] = [];
    const refinePromise = refineStitchHtml({
      currentHtml: '<!DOCTYPE html><html><body>Hi</body></html>',
      instruction: 'Add pricing table',
      surface: 'dashboard',
      presetId: 'obsidian',
      blueprint,
      repos: sampleRepos,
      llmConfig: {
        provider: 'openrouter',
        openRouterApiKey: 'test-key',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
        geminiApiKey: null,
      },
      signal: refineController.signal,
      onSwarmStep: (entry) => refineSteps.push({ ...entry }),
    });

    refineController.abort(new DOMException('Cancelled by user', 'AbortError'));
    await expect(refinePromise).rejects.toMatchObject({ name: 'AbortError' });
    expect(refineSteps[0].status).toBe('running');
    expect(refineSteps[refineSteps.length - 1].status).toBe('cancelled');
  });

  it('store cancelActiveRun aborts in-flight multi-screen run, preserves prior HTML, and stops loop iterations', async () => {
    let llmCalls = 0;
    const mockFetch = vi.fn((url: string, init?: RequestInit) => {
      if (String(url).includes('openrouter.ai')) {
        llmCalls += 1;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Cancelled by user', 'AbortError'));
          });
        });
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', mockFetch);

    const priorVersion = {
      id: 'v1-prior',
      versionLabel: 'v1',
      html: '<!DOCTYPE html><html><body>Prior Valid State</body></html>',
      prompt: 'Initial',
      presetId: 'obsidian' as const,
      source: 'local' as const,
      timestamp: '00:00:00',
    };

    useStitchStore.setState({
      llmProvider: 'openrouter',
      openRouterApiKey: 'test-key',
      openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
      htmlVersions: {
        landing: [priorVersion],
        dashboard: [priorVersion],
        mobile: [priorVersion],
        onboarding: [],
        pricing: [],
      },
      activeHtmlVersionIndex: { landing: 0, dashboard: 0, mobile: 0, onboarding: 0, pricing: 0 },
    });

    const runPromise = useStitchStore.getState().generateAllSelectedScreens();

    // Wait briefly until the first LLM fetch is in flight
    await vi.waitFor(() => {
      expect(llmCalls).toBe(1);
    });

    // User clicks Stop
    useStitchStore.getState().cancelActiveRun();

    // Action buttons must re-enable immediately
    expect(useStitchStore.getState().isSynthesizing).toBe(false);
    expect(useStitchStore.getState().isGeneratingDesign).toBe(false);

    await runPromise;

    // Loop must have stopped — no subsequent screen LLM calls
    expect(llmCalls).toBe(1);
    // Prior valid HTML must be preserved
    expect(useStitchStore.getState().htmlVersions.dashboard[0].html).toContain('Prior Valid State');
    // Active trace step must be marked cancelled
    expect(useStitchStore.getState().swarmSteps.some((s) => s.status === 'cancelled')).toBe(true);
  });
});
