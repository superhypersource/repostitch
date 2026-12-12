import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStitchStore } from './useStitchStore';

describe('useStitchStore multi-turn refinement history & runtime error bridge', () => {
  beforeEach(() => {
    useStitchStore.setState({
      surfaceMode: 'dashboard',
      isGeneratingDesign: false,
      isSynthesizing: false,
      swarmSteps: [],
      consoleLogs: [],
      refinementHistory: {
        landing: [],
        dashboard: [],
        mobile: [],
        onboarding: [],
        pricing: [],
      },
      lastRuntimeError: null,
      runtimeRepairAttempts: {},
      geminiApiKey: null,
      openRouterApiKey: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('retains multi-turn refinement history per surface and passes prior turns to refineStitchHtml', async () => {
    await useStitchStore.getState().ensureWorkspaceInitialized();

    const capturedBodies: Array<{ messages?: Array<{ role: string; content: string }> }> = [];
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      capturedBodies.push(body);
      const validHtml = `<!DOCTYPE html>
<html lang="en"><head><title>Refined</title></head>
<body>
  <main>
    <h1>Refined Dashboard</h1>
    <p>Uses shadcn/ui, vercel/ai-chatbot, and tldraw/tldraw</p>
    <button id="act" type="button">Action</button>
  </main>
  <script>document.getElementById('act').addEventListener('click', function(){});</script>
</body></html>`;
      return new Response(
        JSON.stringify({
          model: 'nvidia/nemotron-3-nano-30b-a3b:free',
          choices: [{ message: { content: validHtml } }],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', mockFetch);

    useStitchStore.setState({
      llmProvider: 'openrouter',
      openRouterApiKey: 'test-key',
      openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
    });

    await useStitchStore.getState().refineDesign('Add compact sidebar filters');
    expect(useStitchStore.getState().refinementHistory.dashboard).toHaveLength(1);
    expect(useStitchStore.getState().refinementHistory.dashboard[0].instruction).toBe(
      'Add compact sidebar filters'
    );

    await useStitchStore.getState().refineDesign('Add dark telemetry badges');
    expect(useStitchStore.getState().refinementHistory.dashboard).toHaveLength(2);

    // Second turn must receive the first turn in its multi-turn messages array
    const secondCallMessages = capturedBodies[capturedBodies.length - 1]?.messages ?? [];
    expect(
      secondCallMessages.some((m) => m.content.includes('Add compact sidebar filters'))
    ).toBe(true);
    expect(
      secondCallMessages.some((m) => m.content.includes('Add dark telemetry badges'))
    ).toBe(true);
  });

  it('captures repostitch:runtime-error, logs it, and invokes bounded auto-repair with retry cap', async () => {
    await useStitchStore.getState().ensureWorkspaceInitialized();
    const initialVersionCount = useStitchStore.getState().htmlVersions.dashboard.length;

    await useStitchStore.getState().handlePreviewRuntimeError({
      message: 'TypeError: Cannot read properties of null (reading addEventListener)',
      stack: 'TypeError: Cannot read properties of null\n    at init (preview.html:42:10)',
      source: 'iframe',
      surface: 'dashboard',
      timestamp: '12:00:00',
    });

    const stateAfterRepair = useStitchStore.getState();
    expect(stateAfterRepair.lastRuntimeError?.message).toContain('Cannot read properties of null');
    expect(
      stateAfterRepair.consoleLogs.some(
        (l) => l.type === 'error' && l.message.includes('runtime-error:iframe')
      )
    ).toBe(true);
    expect(
      stateAfterRepair.swarmSteps.some((s) => s.agentName === 'Runtime Guard')
    ).toBe(true);
    expect(stateAfterRepair.htmlVersions.dashboard.length).toBe(initialVersionCount + 1);
    const repairedVersion =
      stateAfterRepair.htmlVersions.dashboard[stateAfterRepair.htmlVersions.dashboard.length - 1];
    expect(repairedVersion.prompt).toContain('Auto-repair:');

    // Verify retry cap stops runaway loops on the same version key
    const fixedVersionId = repairedVersion.id;
    useStitchStore.setState({
      runtimeRepairAttempts: { [`dashboard:${fixedVersionId}`]: 2 },
    });
    const countBeforeCap = useStitchStore.getState().htmlVersions.dashboard.length;

    await useStitchStore.getState().handlePreviewRuntimeError({
      message: 'Repeated crash',
      source: 'webcontainer',
      componentTitle: 'ChartPanel',
      repoSlug: 'shadcn/ui',
      surface: 'dashboard',
      timestamp: '12:00:05',
    });

    expect(useStitchStore.getState().htmlVersions.dashboard.length).toBe(countBeforeCap);
    expect(
      useStitchStore
        .getState()
        .consoleLogs.some((l) => l.message.includes('Reached auto-repair cap'))
    ).toBe(true);
  });
});
