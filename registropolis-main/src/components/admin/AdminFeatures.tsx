import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Download,
  Megaphone,
  RefreshCw,
  Save,
  Send,
  Server,
  Shield,
  Sliders,
} from 'lucide-react';
import { toast } from 'sonner';
import { APP_FEATURES, FEATURE_DESCRIPTIONS } from '@/config/features';
import { STAFF_ROLE_DETAILS, STAFF_ROLES, type StaffRole } from '@/config/adminAccess';
import { useAuth } from '@/context/AuthContext';
import {
  initializeFeatureControls,
  listAllFeatureControls,
  updateFeatureControls,
  type AdminFeatureControl,
} from '@/lib/adminFeatureControls';
import { adminCollabAPI } from '@/services/apiService';
import type { PlatformSystemConfig, SystemRuntimeInfo } from '@/types/adminTypes';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { AdminCardSkeleton, AdminPage, AdminState } from './AdminPage';

type ConfigTab = 'flags' | 'banner' | 'alerting' | 'runtime';

const FEATURE_GROUPS: Array<{ title: string; keys: string[] }> = [
  {
    title: 'Core Social & Messaging',
    keys: [APP_FEATURES.MESSAGING, APP_FEATURES.FILE_SHARING, APP_FEATURES.GROUP_CREATION, APP_FEATURES.STORY_SHARING],
  },
  {
    title: 'Marketplace & Verticals',
    keys: [
      APP_FEATURES.MARKETPLACE,
      APP_FEATURES.REAL_ESTATE,
      APP_FEATURES.TAXI_SERVICE,
      APP_FEATURES.FOOD_DELIVERY,
      APP_FEATURES.JOB_POSTING,
      APP_FEATURES.EVENT_CREATION,
      APP_FEATURES.BUSINESS_FEATURES,
    ],
  },
  {
    title: 'Trust, Operations & Platform',
    keys: [
      APP_FEATURES.USER_VERIFICATION,
      APP_FEATURES.CONTENT_MODERATION,
      APP_FEATURES.ANALYTICS,
      APP_FEATURES.USER_MANAGEMENT,
      APP_FEATURES.SYSTEM_SETTINGS,
    ],
  },
];

const AdminFeatures: React.FC = () => {
  const { user } = useAuth();
  const isSuperadmin = user?.staffRole === 'superadmin';
  const [activeTab, setActiveTab] = useState<ConfigTab>('flags');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [flags, setFlags] = useState<Record<string, AdminFeatureControl>>({});
  const [config, setConfig] = useState<PlatformSystemConfig | null>(null);
  const [runtime, setRuntime] = useState<SystemRuntimeInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [snapshotting, setSnapshotting] = useState(false);

  const loadAll = async () => {
    try {
      setIsLoading(true);
      setLoadError('');
      await initializeFeatureControls();
      const [flagMap, cfgRes, rtRes] = await Promise.all([
        listAllFeatureControls(),
        adminCollabAPI.getSystemConfig(),
        adminCollabAPI.getSystemRuntime().catch(() => null),
      ]);
      setFlags(flagMap);
      if (cfgRes.success && cfgRes.config) setConfig(cfgRes.config);
      if (rtRes && rtRes.success && rtRes.runtime) setRuntime(rtRes.runtime);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load system configuration');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const toggleFlag = async (featureId: string, enabled: boolean) => {
    const prev = flags[featureId];
    setFlags(curr => ({ ...curr, [featureId]: { ...(prev ?? { featureId, enabled: true }), enabled, lastModified: new Date().toISOString() } }));
    try {
      await updateFeatureControls(featureId, { enabled });
      toast.success(`${featureId.replace(/_/g, ' ')} ${enabled ? 'enabled' : 'disabled'}`);
    } catch (error) {
      if (prev) setFlags(curr => ({ ...curr, [featureId]: prev }));
      toast.error(error instanceof Error ? error.message : 'Could not update feature');
    }
  };

  const saveConfigSection = async (patch: Record<string, unknown>, label: string) => {
    try {
      setSaving(true);
      const res = await adminCollabAPI.updateSystemConfig(patch);
      if (res.success && res.config) setConfig(res.config);
      toast.success(`${label} saved`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Could not save ${label.toLowerCase()}`);
    } finally {
      setSaving(false);
    }
  };

  const handleTestWebhook = async () => {
    try {
      setTestingWebhook(true);
      const res = await adminCollabAPI.testAlertWebhook();
      toast.success(res.status || 'Webhook check finished');
      if (config && res.status) {
        setConfig({ ...config, alerting: { ...config.alerting, lastTestAt: res.lastTestAt, lastTestStatus: res.status } });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Webhook test failed');
    } finally {
      setTestingWebhook(false);
    }
  };

  const handleSnapshot = async () => {
    try {
      setSnapshotting(true);
      const res = await adminCollabAPI.createSystemSnapshot();
      toast.success(res.message || 'Snapshot recorded');
      if (res.snapshot) {
        const blob = new Blob([JSON.stringify(res.snapshot, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `buzzer-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create snapshot');
    } finally {
      setSnapshotting(false);
    }
  };

  const toggleMfaRole = (role: StaffRole) => {
    if (!config) return;
    const exists = config.security.mfaRequiredRoles.includes(role);
    const nextRoles = exists
      ? config.security.mfaRequiredRoles.filter(r => r !== role)
      : [...config.security.mfaRequiredRoles, role];
    setConfig({ ...config, security: { ...config.security, mfaRequiredRoles: nextRoles } });
  };

  return (
    <AdminPage
      eyebrow="Administration"
      title="System configuration"
      description="Feature flags, scheduled maintenance banners, webhook alerts, MFA security policies, and runtime health."
      actions={(
        <Button type="button" variant="outline" size="sm" onClick={() => void loadAll()} disabled={isLoading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      )}
    >
      <div className="flex flex-wrap gap-1 border-b border-[#DCE4EC]">
        {([
          { id: 'flags', label: 'Feature flags', icon: Sliders },
          { id: 'banner', label: 'Maintenance & banner', icon: Megaphone },
          { id: 'alerting', label: 'Alerts & security', icon: Bell },
          { id: 'runtime', label: 'Runtime & snapshots', icon: Server },
        ] as Array<{ id: ConfigTab; label: string; icon: React.ComponentType<{ size?: number }> }>).map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === tab.id ? 'border-[#2F756D] text-[#1F5C55]' : 'border-transparent text-[#526273] hover:text-[#1E293B]'
            }`}
          >
            <tab.icon size={14} />
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <AdminCardSkeleton count={6} />
      ) : loadError ? (
        <AdminState kind="error" title="Settings could not be loaded" description={loadError} />
      ) : (
        <>
          {activeTab === 'flags' && (
            <div className="space-y-5">
              {FEATURE_GROUPS.map(group => (
                <div key={group.title} className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-[#526273]">{group.title}</h3>
                  <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                    {group.keys.map(featureId => {
                      const control = flags[featureId] ?? { featureId, enabled: true };
                      const label = featureId.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
                      const desc = FEATURE_DESCRIPTIONS[featureId as keyof typeof FEATURE_DESCRIPTIONS] ?? '';
                      return (
                        <Card key={featureId} className="shadow-none">
                          <div className="flex items-start justify-between gap-3 px-3.5 py-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#1E293B]">{label}</p>
                              <p className="mt-0.5 text-xs text-[#526273]">{desc}</p>
                              {control.lastModified && (
                                <p className="mt-1.5 text-[11px] text-[#5E6D7E]">
                                  Updated {new Date(control.lastModified).toLocaleDateString()}
                                </p>
                              )}
                            </div>
                            <Switch
                              aria-label={`Enable ${label}`}
                              checked={control.enabled}
                              onCheckedChange={checked => void toggleFlag(featureId, checked)}
                            />
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'banner' && config && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Platform announcement & maintenance mode</CardTitle>
                <p className="text-xs text-[#526273]">Display a scheduled operational banner separate from marketing CMS placements.</p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8EE] p-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1E293B]">Show banner</p>
                    <p className="text-xs text-[#526273]">Visible immediately within the scheduled window.</p>
                  </div>
                  <Switch
                    checked={config.maintenanceBanner.enabled}
                    onCheckedChange={checked => setConfig({ ...config, maintenanceBanner: { ...config.maintenanceBanner, enabled: checked } })}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1E293B]">Read-only maintenance mode</p>
                    <p className="text-xs text-[#526273]">Flags the platform as read-only during migrations or incident response.</p>
                  </div>
                  <Switch checked={config.readOnlyMode} onCheckedChange={checked => setConfig({ ...config, readOnlyMode: checked })} />
                </div>
                <label className="block space-y-1.5 text-xs font-medium">
                  <span>Banner message</span>
                  <Textarea
                    rows={2}
                    value={config.maintenanceBanner.message}
                    onChange={e => setConfig({ ...config, maintenanceBanner: { ...config.maintenanceBanner, message: e.target.value } })}
                    placeholder="e.g., Scheduled maintenance tonight 02:00–02:30 UTC. Posting may be briefly paused."
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Severity</span>
                    <select value={config.maintenanceBanner.severity} onChange={e => setConfig({ ...config, maintenanceBanner: { ...config.maintenanceBanner, severity: e.target.value as 'info' | 'warning' | 'critical' } })} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                      <option value="info">Info</option>
                      <option value="warning">Warning</option>
                      <option value="critical">Critical</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Audience</span>
                    <select value={config.maintenanceBanner.audience} onChange={e => setConfig({ ...config, maintenanceBanner: { ...config.maintenanceBanner, audience: e.target.value as 'all' | 'sellers' | 'staff' } })} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                      <option value="all">All users</option>
                      <option value="sellers">Sellers only</option>
                      <option value="staff">Staff only</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Starts at (optional)</span>
                    <Input type="date" value={config.maintenanceBanner.startsAt?.slice(0, 10) || ''} onChange={e => setConfig({ ...config, maintenanceBanner: { ...config.maintenanceBanner, startsAt: e.target.value ? new Date(`${e.target.value}T00:00:00Z`).toISOString() : '' } })} />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Ends at (optional)</span>
                    <Input type="date" value={config.maintenanceBanner.endsAt?.slice(0, 10) || ''} onChange={e => setConfig({ ...config, maintenanceBanner: { ...config.maintenanceBanner, endsAt: e.target.value ? new Date(`${e.target.value}T23:59:59Z`).toISOString() : '' } })} />
                  </label>
                </div>
                {config.maintenanceBanner.message && (
                  <div className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                    config.maintenanceBanner.severity === 'critical'
                      ? 'border-rose-200 bg-rose-50 text-rose-800'
                      : config.maintenanceBanner.severity === 'warning'
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-[#CFE5E1] bg-[#EAF4F2] text-[#1F5C55]'
                  }`}>
                    Preview ({config.maintenanceBanner.audience}): {config.maintenanceBanner.message}
                  </div>
                )}
                <Button type="button" disabled={saving} onClick={() => void saveConfigSection({ maintenanceBanner: config.maintenanceBanner, readOnlyMode: config.readOnlyMode }, 'Banner & maintenance')}>
                  <Save className="mr-1.5 h-4 w-4" /> Save banner settings
                </Button>
              </CardContent>
            </Card>
          )}

          {activeTab === 'alerting' && config && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base"><Bell size={16} /> Outbound alert webhook</CardTitle>
                  <p className="text-xs text-[#526273]">Send SLA breaches, break-glass alerts, and approval requests to Slack/PagerDuty/HTTPS webhook.</p>
                </CardHeader>
                <CardContent className="space-y-3">
                  <label className="block space-y-1 text-xs font-medium">
                    <span>HTTPS Webhook URL {isSuperadmin ? '' : '(masked — superadmin only)'}</span>
                    <Input
                      disabled={!isSuperadmin}
                      value={config.alerting.webhookUrl}
                      onChange={e => setConfig({ ...config, alerting: { ...config.alerting, webhookUrl: e.target.value } })}
                      placeholder="https://hooks.example.com/buzzer-ops"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Escalation email address</span>
                    <Input value={config.alerting.alertEmail} onChange={e => setConfig({ ...config, alerting: { ...config.alerting, alertEmail: e.target.value } })} placeholder="ops-alerts@company.com" />
                  </label>
                  <div className="space-y-2 pt-1 text-xs">
                    {[
                      { key: 'notifyOnSlaBreach' as const, label: 'Notify on SLA breaches' },
                      { key: 'notifyOnBreakGlass' as const, label: 'Notify on break-glass overrides' },
                      { key: 'notifyOnApprovalRequest' as const, label: 'Notify on four-eyes approval requests' },
                    ].map(item => (
                      <div key={item.key} className="flex items-center justify-between rounded-md border border-[#E2E8EE] px-3 py-2">
                        <span>{item.label}</span>
                        <Switch checked={config.alerting[item.key]} onCheckedChange={checked => setConfig({ ...config, alerting: { ...config.alerting, [item.key]: checked } })} />
                      </div>
                    ))}
                  </div>
                  {config.alerting.lastTestStatus && (
                    <p className="text-[11px] text-[#526273]">
                      Last test: <strong>{config.alerting.lastTestStatus}</strong>{config.alerting.lastTestAt ? ` · ${new Date(config.alerting.lastTestAt).toLocaleString()}` : ''}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button type="button" disabled={saving} onClick={() => void saveConfigSection({ alerting: config.alerting }, 'Alerting settings')}>
                      <Save className="mr-1.5 h-4 w-4" /> Save alerting
                    </Button>
                    <Button type="button" variant="outline" disabled={testingWebhook} onClick={() => void handleTestWebhook()}>
                      <Send className="mr-1.5 h-4 w-4" /> {testingWebhook ? 'Testing…' : 'Send test alert'}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base"><Shield size={16} /> Staff security policy</CardTitle>
                  <p className="text-xs text-[#526273]">
                    {isSuperadmin ? 'Control MFA requirements, dual-control rules, and invite expiration.' : 'Read-only policy view. Changes require Super Admin.'}
                  </p>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-[#334155]">Roles requiring MFA</p>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {STAFF_ROLES.map(role => {
                        const checked = config.security.mfaRequiredRoles.includes(role);
                        return (
                          <label key={role} className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs ${checked ? 'border-[#2F756D] bg-[#EAF4F2] text-[#1F5C55]' : 'border-[#E2E8EE] text-[#526273]'}`}>
                            <input type="checkbox" disabled={!isSuperadmin} checked={checked} onChange={() => toggleMfaRole(role)} className="accent-[#2F756D]" />
                            <span className="truncate">{STAFF_ROLE_DETAILS[role].badge}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-md border border-[#E2E8EE] px-3 py-2 text-xs">
                    <span>Require dual-control on critical flags</span>
                    <Switch disabled={!isSuperadmin} checked={config.security.dualControlCriticalFlags} onCheckedChange={checked => setConfig({ ...config, security: { ...config.security, dualControlCriticalFlags: checked } })} />
                  </div>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>Pending invite expiry (hours)</span>
                    <Input type="number" min={12} max={336} disabled={!isSuperadmin} value={config.security.inviteExpiryHours} onChange={e => setConfig({ ...config, security: { ...config.security, inviteExpiryHours: Number(e.target.value) || 72 } })} />
                  </label>
                  <label className="block space-y-1 text-xs font-medium">
                    <span>IP allowlist / VPN policy note</span>
                    <Textarea rows={2} disabled={!isSuperadmin} value={config.security.ipAllowlistNote} onChange={e => setConfig({ ...config, security: { ...config.security, ipAllowlistNote: e.target.value } })} placeholder="Document office CIDR ranges or VPN gateway requirements." />
                  </label>
                  {isSuperadmin && (
                    <Button type="button" disabled={saving} onClick={() => void saveConfigSection({ security: config.security }, 'Security policy')}>
                      <Save className="mr-1.5 h-4 w-4" /> Save security policy
                    </Button>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {activeTab === 'runtime' && (
            <div className="space-y-4">
              {runtime ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-[#DCE4EC] bg-white p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5E6D7E]">Database mode</p>
                      <p className="mt-1 text-lg font-bold text-[#1E293B]">{runtime.databaseMode === 'supabase' ? 'Supabase' : 'Local JSON'}</p>
                      <p className="text-[11px] text-[#526273]">Node {runtime.nodeVersion}</p>
                    </div>
                    <div className="rounded-xl border border-[#DCE4EC] bg-white p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5E6D7E]">Memory (RSS / Heap)</p>
                      <p className="mt-1 text-lg font-bold text-[#1E293B] tabular-nums">{runtime.memoryRssMb} MB / {runtime.memoryHeapUsedMb} MB</p>
                      <p className="text-[11px] text-[#526273] tabular-nums">Uptime {Math.floor(runtime.uptimeSeconds / 60)} min</p>
                    </div>
                    <div className="rounded-xl border border-[#DCE4EC] bg-white p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5E6D7E]">Staff MFA & Leave</p>
                      <p className="mt-1 text-lg font-bold text-[#1F5C55] tabular-nums">{runtime.counts.staffMfaEnrolled}/{runtime.counts.staffActive} MFA</p>
                      <p className="text-[11px] text-[#526273]">{runtime.counts.staffOnLeave} on leave</p>
                    </div>
                    <div className="rounded-xl border border-[#DCE4EC] bg-white p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5E6D7E]">Queue volume</p>
                      <p className="mt-1 text-lg font-bold text-[#1E293B] tabular-nums">{runtime.counts.ticketsTotal} tickets</p>
                      <p className="text-[11px] text-[#526273]">{runtime.counts.disputesTotal} disputes · {runtime.counts.reportsTotal} reports</p>
                    </div>
                  </div>
                  <Card>
                    <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-base"><Activity size={16} /> Operational snapshots & jobs</CardTitle>
                        <p className="text-xs text-[#526273]">Download an audited summary snapshot of system configuration and queue counts.</p>
                      </div>
                      <Button type="button" disabled={snapshotting} onClick={() => void handleSnapshot()}>
                        <Download className="mr-1.5 h-4 w-4" /> {snapshotting ? 'Creating…' : 'Record & download snapshot'}
                      </Button>
                    </CardHeader>
                    <CardContent className="grid gap-3 text-xs sm:grid-cols-2">
                      <div className="rounded-lg border p-3">
                        <span className="text-[#5E6D7E]">Last SLA escalation sweep</span>
                        <p className="mt-1 font-semibold text-[#1E293B]">
                          {runtime.lastSlaSweepAt ? new Date(runtime.lastSlaSweepAt).toLocaleString() : 'Not yet recorded'}
                        </p>
                      </div>
                      <div className="rounded-lg border p-3">
                        <span className="text-[#5E6D7E]">Last operational snapshot</span>
                        <p className="mt-1 font-semibold text-[#1E293B]">
                          {runtime.lastSnapshotAt ? new Date(runtime.lastSnapshotAt).toLocaleString() : 'None created'}
                        </p>
                      </div>
                      <div className="sm:col-span-2 flex items-center gap-2">
                        <Badge variant="outline" className="text-[11px]">Listings: {runtime.counts.listingsTotal}</Badge>
                        <Badge variant="outline" className="text-[11px]">Checked: {new Date(runtime.checkedAt).toLocaleTimeString()}</Badge>
                      </div>
                    </CardContent>
                  </Card>
                </>
              ) : (
                <AdminState title="Runtime details unavailable" description="Requires system health permission." />
              )}
            </div>
          )}
        </>
      )}
    </AdminPage>
  );
};

export default AdminFeatures;
