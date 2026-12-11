import { create } from 'zustand';
import type {
  DesignPresetId,
  ExternalContextUrl,
  GitHubUser,
  RepoItem,
} from '../types/repostitch';
import {
  fetchUserPrivateRepos,
  getStoredGitHubToken,
  parseGitHubRepoUrl,
  setStoredGitHubToken,
  validateGitHubToken,
} from '../services/github';
import {
  getStoredGeminiKey,
  getStoredLlmProvider,
  getStoredOpenRouterKey,
  getStoredOpenRouterModel,
  setStoredGeminiKey,
  setStoredLlmProvider,
  setStoredOpenRouterKey,
  setStoredOpenRouterModel,
  type LlmProviderId,
} from '../services/llmProvider';

export interface WorkspaceLaunchOptions {
  projectTitle?: string;
  prompt?: string;
  presetId?: DesignPresetId;
  autoBuild?: boolean;
}

export interface PendingWorkspaceLaunch {
  slugs: string[];
  webUrls?: ExternalContextUrl[];
  options?: WorkspaceLaunchOptions;
}

export interface SessionState {
  landingRepos: string[];
  pendingWorkspaceLaunch: PendingWorkspaceLaunch | null;
  isGitHubModalOpen: boolean;
  isImportSheetModalOpen: boolean;
  isGeminiModalOpen: boolean;
  githubToken: string | null;
  githubUser: GitHubUser | null;
  privateRepos: RepoItem[];
  geminiApiKey: string | null;
  openRouterApiKey: string | null;
  llmProvider: LlmProviderId;
  openRouterModel: string;

  setLandingRepos: (repos: string[]) => void;
  addLandingRepo: (input: string) => void;
  removeLandingRepo: (slug: string) => void;
  queueWorkspaceLaunch: (
    slugs: string[],
    webUrls?: ExternalContextUrl[],
    options?: WorkspaceLaunchOptions
  ) => void;
  consumePendingWorkspaceLaunch: () => PendingWorkspaceLaunch | null;
  openGitHubModal: () => void;
  closeGitHubModal: () => void;
  openImportSheetModal: () => void;
  closeImportSheetModal: () => void;
  openGeminiModal: () => void;
  closeGeminiModal: () => void;
  saveGeminiApiKey: (key: string | null) => void;
  saveLlmSettings: (settings: {
    provider: LlmProviderId;
    geminiApiKey: string | null;
    openRouterApiKey: string | null;
    openRouterModel: string;
  }) => void;
  syncLlmPreferences: (updates: {
    provider?: LlmProviderId;
    openRouterModel?: string;
  }) => void;
  connectGitHubToken: (token: string) => Promise<void>;
  disconnectGitHub: () => void;
  hydrateGitHubSession: () => Promise<void>;
}

let sessionHydrated = false;

export const useSessionStore = create<SessionState>((set, get) => ({
  landingRepos: ['shadcn/ui', 'open-webui', 'excalidraw'],
  pendingWorkspaceLaunch: null,
  isGitHubModalOpen: false,
  isImportSheetModalOpen: false,
  isGeminiModalOpen: false,
  githubToken: getStoredGitHubToken(),
  githubUser: null,
  privateRepos: [],
  geminiApiKey: getStoredGeminiKey(),
  openRouterApiKey: getStoredOpenRouterKey(),
  llmProvider: getStoredLlmProvider(),
  openRouterModel: getStoredOpenRouterModel(),

  setLandingRepos: (repos) => set({ landingRepos: repos }),

  addLandingRepo: (input) => {
    const parsed = parseGitHubRepoUrl(input);
    const cleaned = parsed
      ? parsed.displaySlug
      : input
          .trim()
          .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
          .replace(/\/+$/, '');
    if (!cleaned) return;
    set((state) => {
      if (state.landingRepos.includes(cleaned)) return state;
      return { landingRepos: [...state.landingRepos, cleaned] };
    });
  },

  removeLandingRepo: (slug) =>
    set((state) => ({
      landingRepos: state.landingRepos.filter((item) => item !== slug),
    })),

  queueWorkspaceLaunch: (slugs, webUrls = [], options) =>
    set({
      pendingWorkspaceLaunch: {
        slugs,
        webUrls,
        options,
      },
    }),

  consumePendingWorkspaceLaunch: () => {
    const pending = get().pendingWorkspaceLaunch;
    if (!pending) return null;
    set({ pendingWorkspaceLaunch: null });
    return pending;
  },

  openGitHubModal: () => set({ isGitHubModalOpen: true }),
  closeGitHubModal: () => set({ isGitHubModalOpen: false }),
  openImportSheetModal: () => set({ isImportSheetModalOpen: true }),
  closeImportSheetModal: () => set({ isImportSheetModalOpen: false }),
  openGeminiModal: () => set({ isGeminiModalOpen: true }),
  closeGeminiModal: () => set({ isGeminiModalOpen: false }),

  saveGeminiApiKey: (key) => {
    setStoredGeminiKey(key);
    set({ geminiApiKey: key });
  },

  saveLlmSettings: ({ provider, geminiApiKey, openRouterApiKey, openRouterModel }) => {
    setStoredLlmProvider(provider);
    setStoredGeminiKey(geminiApiKey);
    setStoredOpenRouterKey(openRouterApiKey);
    setStoredOpenRouterModel(openRouterModel);
    set({
      llmProvider: provider,
      geminiApiKey,
      openRouterApiKey,
      openRouterModel,
    });
  },

  syncLlmPreferences: (updates) => {
    const patch: Partial<SessionState> = {};
    if (updates.provider !== undefined) {
      setStoredLlmProvider(updates.provider);
      patch.llmProvider = updates.provider;
    }
    if (updates.openRouterModel !== undefined) {
      setStoredOpenRouterModel(updates.openRouterModel);
      patch.openRouterModel = updates.openRouterModel;
    }
    if (Object.keys(patch).length > 0) {
      set(patch);
    }
  },

  connectGitHubToken: async (token) => {
    const user = await validateGitHubToken(token);
    setStoredGitHubToken(token);
    set({ githubToken: token.trim(), githubUser: user });
    try {
      const privates = await fetchUserPrivateRepos(token.trim());
      set({ privateRepos: privates });
    } catch {
      // Token may only have public_repo scope; keep connected cleanly
    }
  },

  disconnectGitHub: () => {
    setStoredGitHubToken(null);
    set({
      githubToken: null,
      githubUser: null,
      privateRepos: [],
    });
  },

  hydrateGitHubSession: async () => {
    if (sessionHydrated) return;
    sessionHydrated = true;
    const token = get().githubToken;
    if (!token) return;
    try {
      const user = await validateGitHubToken(token);
      set({ githubUser: user });
      const privates = await fetchUserPrivateRepos(token);
      set({ privateRepos: privates });
    } catch {
      // Stale token; clear silently
      setStoredGitHubToken(null);
      set({ githubToken: null, githubUser: null });
    }
  },
}));
