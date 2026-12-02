import { useState } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Layout } from './components/Layout';
import { RequireAccess } from './components/RequireAccess';
import ApplyLeave from './pages/ApplyLeave';
import YearEnd from './pages/admin/YearEnd';
import Approvals from './pages/Approvals';
import Dashboard from './pages/Dashboard';
import Holidays from './pages/Holidays';
import Balances from './pages/hr/Balances';
import Employees from './pages/hr/Employees';
import HolidayAdmin from './pages/hr/HolidayAdmin';
import MyLeaves from './pages/MyLeaves';
import NotFound from './pages/NotFound';
import Placeholder from './pages/Placeholder';
import Profile from './pages/Profile';
import ForgotPassword from './pages/auth/ForgotPassword';
import ResetPassword from './pages/auth/ResetPassword';
import TeamCalendar from './pages/TeamCalendar';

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
  return <RouterProvider router={router} />;
}
