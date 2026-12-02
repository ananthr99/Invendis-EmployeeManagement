import { lazy, Suspense, useState } from 'react';
import ForgotPassword from './pages/auth/ForgotPassword';
import ResetPassword from './pages/auth/ResetPassword';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Layout } from './components/Layout';
import { RequireAccess } from './components/RequireAccess';
import { Loading } from './components/ui';
import Dashboard from './pages/Dashboard';
import NotFound from './pages/NotFound';

// Pages other than the dashboard load on first visit, so employees don't download HR/Admin screens.
const ApplyLeave = lazy(() => import('./pages/ApplyLeave'));
const YearEnd = lazy(() => import('./pages/admin/YearEnd'));
const Approvals = lazy(() => import('./pages/Approvals'));
const Holidays = lazy(() => import('./pages/Holidays'));
const Balances = lazy(() => import('./pages/hr/Balances'));
const Employees = lazy(() => import('./pages/hr/Employees'));
const HolidayAdmin = lazy(() => import('./pages/hr/HolidayAdmin'));
const MyLeaves = lazy(() => import('./pages/MyLeaves'));
const Placeholder = lazy(() => import('./pages/Placeholder'));
const Profile = lazy(() => import('./pages/Profile'));
const TeamCalendar = lazy(() => import('./pages/TeamCalendar'));

// Built on first render (after sign-in), so it starts from the URL the user is on then.
const buildRouter = () =>
  createBrowserRouter([
    // Password links also work while signed in (e.g. opened from email in the same browser).
    { path: '/reset-password', element: <ResetPassword /> },
    { path: '/forgot-password', element: <ForgotPassword /> },
    {
      element: <Layout />,
      children: [
        { path: '/', element: <Dashboard /> },
        { path: '/apply', element: <ApplyLeave /> },
        { path: '/leaves', element: <MyLeaves /> },
        { path: '/profile', element: <Profile /> },
        { path: '/holidays', element: <Holidays /> },
        {
          path: '/approvals',
          element: (
            <RequireAccess permission="approvals:act">
              <Approvals />
            </RequireAccess>
          ),
        },
        {
          path: '/calendar',
          element: (
            <RequireAccess permission="calendar:team">
              <TeamCalendar />
            </RequireAccess>
          ),
        },
        {
          path: '/hr/employees',
          element: (
            <RequireAccess permission="employees:read">
              <Employees />
            </RequireAccess>
          ),
        },
        {
          path: '/hr/holidays',
          element: (
            <RequireAccess permission="holidays:write">
              <HolidayAdmin />
            </RequireAccess>
          ),
        },
        {
          path: '/hr/balances',
          element: (
            <RequireAccess permission="ledger:adjust">
              <Balances />
            </RequireAccess>
          ),
        },
        {
          path: '/hr/reports',
          element: (
            <RequireAccess permission="reports:read">
              <Placeholder title="Reports" />
            </RequireAccess>
          ),
        },
        {
          path: '/admin/year-end',
          element: (
            <RequireAccess permission="year-end:run">
              <YearEnd />
            </RequireAccess>
          ),
        },
        {
          path: '/admin/settings',
          element: (
            <RequireAccess permission="settings:write">
              <Placeholder title="Settings" />
            </RequireAccess>
          ),
        },
        { path: '*', element: <NotFound /> },
      ],
    },
  ]);

export default function App() {
  const [router] = useState(buildRouter);
  return (
    <Suspense fallback={<Loading />}>
      <RouterProvider router={router} />
    </Suspense>
  );
}
