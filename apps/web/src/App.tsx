import { createBrowserRouter, RouterProvider } from 'react-router';
import { Layout } from './components/Layout';
import { RequireAccess } from './components/RequireAccess';
import ApplyLeave from './pages/ApplyLeave';
import Approvals from './pages/Approvals';
import Dashboard from './pages/Dashboard';
import Holidays from './pages/Holidays';
import Employees from './pages/hr/Employees';
import MyLeaves from './pages/MyLeaves';
import NotFound from './pages/NotFound';
import Placeholder from './pages/Placeholder';
import Profile from './pages/Profile';
import TeamCalendar from './pages/TeamCalendar';

const router = createBrowserRouter([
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
            <Placeholder title="Holiday calendar" />
          </RequireAccess>
        ),
      },
      {
        path: '/hr/balances',
        element: (
          <RequireAccess permission="ledger:adjust">
            <Placeholder title="Leave balances" />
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
            <Placeholder title="Year-end" />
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
  return <RouterProvider router={router} />;
}
