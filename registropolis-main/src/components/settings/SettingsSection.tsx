
import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import PrivacySettings from './PrivacySettings';
import ChatSettings from './ChatSettings';
import { Lock, MessageSquare } from 'lucide-react';
import { Button } from "@/components/ui/button";

type SettingsTab = 'privacy' | 'chat';

const SettingsSection: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const requestedTab = new URLSearchParams(location.search).get('tab');
  const activeTab: SettingsTab = requestedTab === 'chat' ? 'chat' : 'privacy';

  return (
    <div className="h-full w-full p-4 md:p-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage privacy and chat preferences. Profile details are managed separately.
          </p>
        </div>
        <Button variant="outline" onClick={() => navigate('/dashboard/profile')}>
          My Profile
        </Button>
      </div>

      <nav className="mb-6 flex gap-2" aria-label="Settings sections">
        <button
          type="button"
          aria-pressed={activeTab === 'privacy'}
          onClick={() => navigate('/dashboard/settings?tab=privacy')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'privacy'
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground hover:bg-muted/80'
          }`}
        >
          <Lock className="h-4 w-4" />
          Privacy
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'chat'}
          onClick={() => navigate('/dashboard/settings?tab=chat')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'chat'
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground hover:bg-muted/80'
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          Chat
        </button>
      </nav>

      <div className="w-full">
        {activeTab === 'chat' ? <ChatSettings /> : <PrivacySettings />}
      </div>
    </div>
  );
};

export default SettingsSection;
