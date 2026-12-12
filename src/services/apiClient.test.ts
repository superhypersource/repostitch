import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkBackendHealth,
  createBackendProject,
  fetchBackendProject,
  submitContactToBackend,
  updateBackendProject,
} from './apiClient';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiClient graceful fallback and requests', () => {
  it('returns null when the backend is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect(await checkBackendHealth()).toBeNull();
    expect(await createBackendProject({ name: 'Test', description: '' })).toBeNull();
    expect(await fetchBackendProject('proj_1')).toBeNull();
    expect(await updateBackendProject('proj_1', { name: 'Updated' })).toBeNull();
  });

  it('returns parsed response when the backend responds 200/201', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ reference: 'RS-TEST01', status: 'received' }),
      })
    );
    const res = await submitContactToBackend({
      name: 'Ada',
      email: 'ada@acme.dev',
      message: 'Hello',
    });
    expect(res).toEqual({ reference: 'RS-TEST01', status: 'received' });
  });

  it('fetches and patches a single project via GET and PATCH /api/v1/projects/:id', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { id: 'proj_42', name: 'Fetched Project', repoSlugs: ['shadcn/ui'] },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { id: 'proj_42', name: 'Renamed Project', repoSlugs: ['shadcn/ui', 'open-webui'] },
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const fetched = await fetchBackendProject<{ id: string; name: string }>('proj_42');
    expect(fetched).toEqual({ id: 'proj_42', name: 'Fetched Project', repoSlugs: ['shadcn/ui'] });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/projects/proj_42',
      expect.objectContaining({ headers: expect.any(Object) })
    );

    const updated = await updateBackendProject<{ id: string; name: string }>('proj_42', {
      name: 'Renamed Project',
      repoSlugs: ['shadcn/ui', 'open-webui'],
    });
    expect(updated).toEqual({
      id: 'proj_42',
      name: 'Renamed Project',
      repoSlugs: ['shadcn/ui', 'open-webui'],
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/v1/projects/proj_42',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({
          name: 'Renamed Project',
          repoSlugs: ['shadcn/ui', 'open-webui'],
        }),
      })
    );
  });
});
