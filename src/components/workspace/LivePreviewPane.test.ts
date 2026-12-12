import { describe, expect, it } from 'vitest';
import {
  createPreviewNavToken,
  validatePreviewMessage,
} from './LivePreviewPane';
import {
  buildLocalStitchHtml,
  injectPreviewRuntimeBridge,
} from '../../services/generativeUiEngine';
import { buildLocalBlueprint } from '../../services/productSynthesizer';

describe('LivePreviewPane postMessage guardrails', () => {
  const stitchWindow = { id: 'stitch-iframe' } as unknown as MessageEventSource;
  const wcWindow = { id: 'wc-iframe' } as unknown as MessageEventSource;
  const unrelatedWindow = { id: 'other-window' } as unknown as MessageEventSource;
  const navToken = createPreviewNavToken();

  const ctx = {
    stitchWindow,
    webContainerWindow: wcWindow,
    webContainerUrl: 'https://sandbox-123.local-corp.webcontainer-api.io',
    expectedNavToken: navToken,
  };

  it('accepts valid repostitch:navigate messages from the active sandboxed srcDoc iframe', () => {
    const result = validatePreviewMessage(
      {
        source: stitchWindow,
        origin: 'null',
        data: {
          type: 'repostitch:navigate',
          surface: 'dashboard',
          token: navToken,
        },
      },
      ctx
    );

    expect(result).toEqual({ kind: 'navigate', surface: 'dashboard' });
  });

  it('drops repostitch:navigate events from an unrelated event.source', () => {
    const result = validatePreviewMessage(
      {
        source: unrelatedWindow,
        origin: 'null',
        data: {
          type: 'repostitch:navigate',
          surface: 'pricing',
          token: navToken,
        },
      },
      ctx
    );

    expect(result).toBeNull();
  });

  it('drops repostitch:navigate events with an unexpected event.origin', () => {
    const fromEvilOrigin = validatePreviewMessage(
      {
        source: stitchWindow,
        origin: 'https://evil.example.com',
        data: {
          type: 'repostitch:navigate',
          surface: 'pricing',
          token: navToken,
        },
      },
      ctx
    );
    expect(fromEvilOrigin).toBeNull();

    const fromWrongWcOrigin = validatePreviewMessage(
      {
        source: wcWindow,
        origin: 'https://other.webcontainer-api.io',
        data: {
          type: 'repostitch:navigate',
          surface: 'mobile',
          token: navToken,
        },
      },
      ctx
    );
    expect(fromWrongWcOrigin).toBeNull();
  });

  it('drops repostitch:navigate events with missing or mismatched per-render token', () => {
    expect(
      validatePreviewMessage(
        {
          source: stitchWindow,
          origin: 'null',
          data: {
            type: 'repostitch:navigate',
            surface: 'onboarding',
          },
        },
        ctx
      )
    ).toBeNull();

    expect(
      validatePreviewMessage(
        {
          source: stitchWindow,
          origin: 'null',
          data: {
            type: 'repostitch:navigate',
            surface: 'onboarding',
            token: 'nav_stale_or_wrong_token',
          },
        },
        ctx
      )
    ).toBeNull();
  });

  it('validates source and origin for repostitch:runtime-error messages', () => {
    const validWcError = validatePreviewMessage(
      {
        source: wcWindow,
        origin: 'https://sandbox-123.local-corp.webcontainer-api.io',
        data: {
          type: 'repostitch:runtime-error',
          message: 'TypeError: boom',
          surface: 'landing',
        },
      },
      ctx
    );
    expect(validWcError).toEqual({
      kind: 'runtime-error',
      from: 'webcontainer',
      data: expect.objectContaining({ message: 'TypeError: boom' }),
    });

    const spoofedError = validatePreviewMessage(
      {
        source: unrelatedWindow,
        origin: 'https://sandbox-123.local-corp.webcontainer-api.io',
        data: {
          type: 'repostitch:runtime-error',
          message: 'Spoofed error',
        },
      },
      ctx
    );
    expect(spoofedError).toBeNull();
  });

  it('injects the per-render token into preview HTML and emits it from generated route scripts', () => {
    const html = buildLocalStitchHtml({
      surface: 'landing',
      presetId: 'framer',
      blueprint: buildLocalBlueprint('Guardrail Demo', []),
      repos: [],
    });

    const bridged = injectPreviewRuntimeBridge(html, 'landing', navToken);
    expect(bridged).toContain(`window.__REPOSTITCH_NAV_TOKEN__ = '${navToken}';`);
    expect(bridged).toContain("type: 'repostitch:navigate'");
    expect(bridged).toContain('token: window.__REPOSTITCH_NAV_TOKEN__');
  });
});
