
import React from 'react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { updateFeatureControls, getFeatureControls, AdminFeatureControl } from '@/lib/adminFeatureControls';
import { toast } from 'sonner';

interface FeatureControlsProps {
  featureId: string;
  featureName: string;
  description: string;
}

export const FeatureControls: React.FC<FeatureControlsProps> = ({
  featureId,
  featureName,
  description
}) => {
  const [controls, setControls] = React.useState<AdminFeatureControl | null>(null);
  const [loadError, setLoadError] = React.useState('');
  const displayName = featureName
    .split('_')
    .map(part => part.charAt(0) + part.slice(1).toLowerCase())
    .join(' ');

  React.useEffect(() => {
    let active = true;
    const loadControls = async () => {
      try {
        const fetchedControls = await getFeatureControls(featureId);
        if (active) setControls(fetchedControls);
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : 'Could not load feature settings';
        setLoadError(message);
        console.error(`Failed to load controls for ${featureName}:`, error);
      }
    };
    void loadControls();
    return () => { active = false; };
  }, [featureId, featureName]);

  const handleControlUpdate = async (updates: Partial<AdminFeatureControl>) => {
    if (!controls) return;
    const previousControls = controls;
    setControls({ ...controls, ...updates });
    try {
      await updateFeatureControls(featureId, updates);
      toast.success(`Updated controls for ${featureName}`);
    } catch (error) {
      setControls(previousControls);
      const message = error instanceof Error ? error.message : `Failed to update ${featureName} controls`;
      toast.error(message);
      console.error(`Failed to update controls for ${featureName}:`, error);
    }
  };

  if (loadError) {
    return (
      <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
        <p className="font-semibold">{displayName}</p>
        <p className="mt-1">{loadError}</p>
      </div>
    );
  }
  if (!controls) {
    return (
      <div role="status" aria-label={`Loading ${displayName} setting`} className="flex min-h-[72px] items-center justify-between gap-3 rounded-lg border border-[#E2E8EE] bg-white px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#34475A]">{displayName}</p>
          <p className="mt-1 text-[11px] text-[#8995A2]">Loading setting…</p>
        </div>
        <span aria-hidden="true" className="h-5 w-9 shrink-0 animate-pulse rounded-full bg-[#E8EDF2]" />
      </div>
    );
  }

  return (
    <Card className="h-full shadow-none">
      <div className="flex min-h-[72px] items-center justify-between gap-3 px-3 py-2.5">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-[#34475A]">{displayName}</h3>
          <p className="mt-1 text-xs leading-4 text-[#778596]">{description}</p>
        </div>
        <div className="flex shrink-0 items-center">
          <Switch
            aria-label={`Enable ${displayName}`}
            checked={controls.enabled}
            onCheckedChange={(checked) => handleControlUpdate({ enabled: checked })}
          />
        </div>
      </div>
    </Card>
  );
};
