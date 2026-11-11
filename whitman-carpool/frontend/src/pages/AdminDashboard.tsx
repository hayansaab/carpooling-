import { useSearchParams } from 'react-router-dom';
import AdminAnalytics, { FeedbackInbox, ReportsInbox } from './AdminAnalytics';
import MembersSection from '../components/admin/MembersSection';
import WebsiteSettings from '../components/admin/WebsiteSettings';
import { PageHeader } from '../components/ui';

export default function AdminDashboard() {
  const [params] = useSearchParams();
  switch (params.get('section')) {
    case 'members': return <MembersSection />;
    case 'reports': return <div className="space-y-6"><PageHeader title="Reports and feedback" description="Review concerns, track feedback, and mark resolved items with a check." /><ReportsInbox /><FeedbackInbox /></div>;
    case 'settings': return <WebsiteSettings />;
    default: return <AdminAnalytics />;
  }
}
