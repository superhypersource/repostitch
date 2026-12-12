export type WebContainerModule = typeof import('./webcontainer');

let webContainerModulePromise: Promise<WebContainerModule> | null = null;

/**
 * Lazily loads the WebContainer runtime module with a single shared promise
 * cache. Resets the cached promise on rejection so subsequent calls can retry.
 */
export function loadWebContainerModule(): Promise<WebContainerModule> {
  if (!webContainerModulePromise) {
    webContainerModulePromise = import('./webcontainer').catch((err) => {
      webContainerModulePromise = null;
      throw err;
    });
  }
  return webContainerModulePromise;
}
