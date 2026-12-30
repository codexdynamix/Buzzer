
import React from 'react';
import { APP_FEATURES, FEATURE_DESCRIPTIONS } from '@/config/features';
import { FeatureControls } from './AdminFeatureControls';
import { initializeFeatureControls } from '@/lib/adminFeatureControls';
import { AdminPage, AdminState } from './AdminPage';

const AdminFeatures: React.FC = () => {
  const [isLoading, setIsLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState('');

  React.useEffect(() => {
    let active = true;
    initializeFeatureControls()
      .catch(error => {
        console.error('Failed to initialize feature controls:', error);
        if (active) setLoadError(error instanceof Error ? error.message : 'Could not load feature settings');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, []);

  if (isLoading) return <AdminPage eyebrow="Administration" title="System configuration"><AdminState title="Loading settings" description="Connecting to the feature control service." /></AdminPage>;
  if (loadError) {
    return <AdminPage eyebrow="Administration" title="System configuration"><AdminState kind="error" title="Settings could not be loaded" description={loadError} /></AdminPage>;
  }

  return (
    <AdminPage
      eyebrow="Administration"
      title="System configuration"
      description="Enable or disable platform capabilities and review each feature’s purpose."
    >
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {Object.entries(APP_FEATURES).map(([key, feature]) => (
          <FeatureControls
            key={feature}
            featureId={feature}
            featureName={key}
            description={FEATURE_DESCRIPTIONS[feature]}
          />
        ))}
      </div>
    </AdminPage>
  );
};

export default AdminFeatures;
