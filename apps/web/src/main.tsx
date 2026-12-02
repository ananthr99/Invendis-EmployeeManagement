import { StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { SESSION_EXPIRED_EVENT, startAuth } from './auth/session';
import { Loading } from './components/ui';
import ForgotPassword from './pages/auth/ForgotPassword';
import ResetPassword from './pages/auth/ResetPassword';
import SignIn from './pages/auth/SignIn';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

/** Pages for people who are not signed in. Any other URL shows the sign-in page. */
function PublicApp({ onSignedIn }: { onSignedIn: () => void }) {
  const [router] = useState(() =>
    createBrowserRouter([
      { path: '/forgot-password', element: <ForgotPassword /> },
      { path: '/reset-password', element: <ResetPassword /> },
      { path: '*', element: <SignIn onSignedIn={onSignedIn} /> },
    ]),
  );
  return <RouterProvider router={router} />;
}

function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'in' | 'out'>('loading');

  useEffect(() => {
    startAuth()
      .then((ok) => setState(ok ? 'in' : 'out'))
      .catch(() => setState('out'));
    const expired = () => {
      queryClient.clear();
      setState('out');
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, []);

  if (state === 'loading')
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loading />
      </div>
    );
  if (state === 'out')
    return (
      <PublicApp
        onSignedIn={() => {
          // Reset/forgot pages have no meaning once signed in: land on the dashboard.
          if (/^\/(reset|forgot)-password/.test(window.location.pathname))
            window.history.replaceState(null, '', '/');
          setState('in');
        }}
      />
    );
  return children;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthGate>
        <App />
      </AuthGate>
    </QueryClientProvider>
  </StrictMode>,
);
