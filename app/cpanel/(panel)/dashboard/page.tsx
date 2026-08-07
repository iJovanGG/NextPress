import AdminPage from "NextPress/cpanel-components/AdminPage";

// Empty on purpose: the layout already denies a user without cpanelAccess.
export default function DashboardPage() {
  return <AdminPage title="Dashboard" />;
}
