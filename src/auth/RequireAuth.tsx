import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { buildAuthUrl } from './authIntent';
import { useAuthStore } from './authStore';

export function RequireAuth({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const location = useLocation();

  if (!user) {
    const requestedPath = location.pathname + location.search;
    return (
      <Navigate
        to={buildAuthUrl('/login', { from: requestedPath })}
        replace
        state={{ from: requestedPath }}
      />
    );
  }

  return <>{children}</>;
}