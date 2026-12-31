import React, { useState, useEffect } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Eye, RefreshCw, Search, Star } from 'lucide-react';
import { toast } from 'sonner';
import { adminAnalyticsService, type AnalyticsData } from '@/services/adminAnalyticsService';
import { adminBackofficeAPI } from '@/services/apiService';
import { downloadCsv } from '@/lib/csvExport';
import type { BiAnalyticsResponse, UserActivity } from '@/types/adminTypes';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AdminCardSkeleton, AdminMetric, AdminPage, AdminPanel, AdminState, AdminTableSkeleton } from './AdminPage';

const CHART_COLORS = ['#43877F', '#243447', '#D99B26', '#C95A49', '#6488A5', '#7B9E89'];

const AdminUserActivity: React.FC = () => {
  const [activities, setActivities] = useState<UserActivity[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData[]>([]);
  const [bi, setBi] = useState<BiAnalyticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedActivity, setSelectedActivity] = useState<UserActivity | null>(null);
  const [filterType, setFilterType] = useState<string>('all');
  const [actorFilter, setActorFilter] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  const fetchActivities = async () => {
    try {
      setIsLoading(true);
      const [logsResponse, analyticsRecords, biResponse] = await Promise.all([
        adminBackofficeAPI.getAuditLogs({
          actor: actorFilter.trim() || undefined,
          action: filterType !== 'all' ? filterType : undefined,
          from: dateFrom || undefined,
          to: dateTo || undefined,
          page: 1,
          limit: 200,
        }),
        adminAnalyticsService.getAnalytics(),
        adminBackofficeAPI.getBiAnalytics().catch(() => null),
      ]);
      const rawLogs = Array.isArray((logsResponse as { logs?: unknown }).logs)
        ? ((logsResponse as { logs: Array<Record<string, unknown>> }).logs)
        : [];
      setActivities(
        rawLogs.map(log => ({
          id: String(log.id ?? ''),
          userId: String(log.performedBy ?? log.userId ?? 'system'),
          action: String(log.action ?? 'unknown'),
          timestamp: new Date(
            typeof log.timestamp === 'string' || typeof log.timestamp === 'number' || log.timestamp instanceof Date
              ? log.timestamp
              : Date.now(),
          ),
          ip: typeof log.ip === 'string' ? log.ip : undefined,
          details: (log.details as Record<string, unknown>) ?? {},
        })),
      );
      setAnalytics(analyticsRecords);
      setBi(biResponse?.bi ?? null);
    } catch (error) {
      toast.error('Failed to fetch user activities');
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchActivities();
  }, [actorFilter, filterType, dateFrom, dateTo]);

  const handleExportActivities = () => {
    try {
      const jsonString = JSON.stringify(activities, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = url;
      a.download = `user-activities-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success('User activities exported successfully');
    } catch (error) {
      toast.error('Failed to export user activities');
      console.error(error);
    }
  };

  const handleExportActivitiesCsv = () => {
    downloadCsv(
      `buzzer-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Timestamp', 'Actor', 'Action', 'Details'],
      filteredActivities.map(a => [
        new Date(a.timestamp).toISOString(),
        a.userId,
        a.action,
        JSON.stringify(a.details ?? {}),
      ]),
    );
    toast.success(`Exported ${filteredActivities.length} audit entries to CSV`);
  };

  const filteredActivities = activities.filter(activity => {
    const matchesSearch =
      activity.userId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      activity.action.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (activity.ip && activity.ip.includes(searchQuery));

    if (filterType === 'all') return matchesSearch;
    return matchesSearch && activity.action.includes(filterType);
  });

  const actionTypes = Array.from(new Set(activities.map(a => a.action)));
  const latestMetrics = analytics[0]?.metrics;
  const totals = analytics.reduce((result, record) => ({
    newUsers: result.newUsers + record.metrics.newUsers,
    messagesSent: result.messagesSent + record.metrics.messagesSent,
    pageViews: result.pageViews + Object.values(record.pageViews || {}).reduce((sum, count) => sum + count, 0),
  }), { newUsers: 0, messagesSent: 0, pageViews: 0 });

  const funnelMax = Math.max(1, ...(bi?.funnel.map(stage => stage.count) ?? [1]));

  if (isLoading) {
    return (
      <AdminPage eyebrow="Administration" title="Audit & BI analytics">
        <div className="space-y-4">
          <AdminCardSkeleton count={4} />
          <AdminTableSkeleton rows={6} cols={5} />
        </div>
      </AdminPage>
    );
  }

  return (
    <AdminPage
      eyebrow="Administration"
      title="Audit & BI analytics"
      description="Interactive platform insights, listing funnel, ticket SLA buckets, and exportable staff audit logs."
      actions={
        <div className="flex items-center gap-2">
          <Button onClick={() => void fetchActivities()} variant="outline" size="icon" title="Refresh analytics">
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button onClick={handleExportActivitiesCsv} variant="outline" size="sm" title="Export audit CSV" disabled={filteredActivities.length === 0}>
            <Download className="mr-1.5 h-4 w-4" />
            Export CSV
          </Button>
          <Button onClick={handleExportActivities} variant="outline" size="sm" title="Export audit JSON">
            <Download className="mr-1.5 h-4 w-4" />
            Export JSON
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminMetric label="Active users (latest)" value={latestMetrics?.activeUsers ?? 0} />
        <AdminMetric label="New users (recorded)" value={totals.newUsers} />
        <AdminMetric label="Messages (recorded)" value={totals.messagesSent} />
        <AdminMetric label="Page views (recorded)" value={totals.pageViews} />
      </div>

      {bi && (
        <div className="grid gap-4 xl:grid-cols-2">
          <AdminPanel title="Daily platform usage" description="Recorded page views and user actions over the last 14 days.">
            {bi.dailyUsage.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={bi.dailyUsage} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8EDF2" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#66798D' }} tickFormatter={d => String(d).slice(5)} />
                    <YAxis tick={{ fontSize: 11, fill: '#66798D' }} allowDecimals={false} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area type="monotone" dataKey="pageViews" name="Page views" stroke="#43877F" fill="#43877F" fillOpacity={0.18} />
                    <Area type="monotone" dataKey="actions" name="Actions" stroke="#243447" fill="#243447" fillOpacity={0.12} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <AdminState title="No daily telemetry yet" description="Daily usage trends appear once events are recorded." />
            )}
          </AdminPanel>

          <AdminPanel title="Listings by vertical" description="Active, pending review, and flagged listings across all 6 verticals.">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bi.byVertical} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8EDF2" />
                  <XAxis dataKey="vertical" tick={{ fontSize: 11, fill: '#66798D' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#66798D' }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="active" name="Active" stackId="a" fill="#43877F" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="pending" name="Pending" stackId="a" fill="#D99B26" />
                  <Bar dataKey="flagged" name="Flagged" stackId="a" fill="#C95A49" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </AdminPanel>

          <AdminPanel title="Listing status distribution" description="Current state breakdown across the catalog.">
            {bi.byListingStatus.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={bi.byListingStatus} dataKey="count" nameKey="status" cx="50%" cy="50%" outerRadius={86} label>
                      {bi.byListingStatus.map((entry, idx) => (
                        <Cell key={entry.status} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <AdminState title="No listings recorded" description="Catalog status distribution will display once listings exist." />
            )}
          </AdminPanel>

          <AdminPanel title="Order lifecycle distribution" description="Non-payment order statuses recorded between buyers and sellers.">
            {bi.byOrderStatus.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={bi.byOrderStatus} dataKey="count" nameKey="status" cx="50%" cy="50%" innerRadius={48} outerRadius={86} label>
                      {bi.byOrderStatus.map((entry, idx) => (
                        <Cell key={entry.status} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <AdminState title="No orders yet" description="Order lifecycle metrics will populate as buyers place inquiries." />
            )}
          </AdminPanel>

          <AdminPanel title="Inquiry-to-order funnel" description="Platform engagement progression from views through placed orders.">
            <div className="space-y-3 py-2">
              {bi.funnel.map((stage, index) => {
                const widthPct = Math.max(stage.count > 0 ? 4 : 0, Math.round((stage.count / funnelMax) * 100));
                const prevCount = index > 0 ? bi.funnel[index - 1].count : null;
                const conv = prevCount && prevCount > 0 ? `${((stage.count / prevCount) * 100).toFixed(1)}%` : null;
                return (
                  <div key={stage.stage} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#34475A]">{stage.stage}</span>
                      <span className="text-[#66798D]">
                        {stage.count.toLocaleString()}
                        {conv ? ` · ${conv} of previous` : ''}
                      </span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-[#EDF1F4]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${widthPct}%`, backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </AdminPanel>

          <AdminPanel title="Support SLA & verifications" description="Open ticket aging buckets and verification review totals.">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="h-52 w-full">
                <p className="mb-1 text-xs font-semibold text-[#526273]">Open ticket SLA</p>
                <ResponsiveContainer width="100%" height="90%">
                  <BarChart data={bi.ticketSla} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8EDF2" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#66798D' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#66798D' }} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" name="Tickets">
                      {bi.ticketSla.map((entry, idx) => (
                        <Cell key={entry.bucket} fill={idx === 0 ? '#43877F' : idx === 1 ? '#D99B26' : '#C95A49'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="h-52 w-full">
                <p className="mb-1 text-xs font-semibold text-[#526273]">Verification desk</p>
                <ResponsiveContainer width="100%" height="90%">
                  <BarChart data={bi.verifications} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8EDF2" />
                    <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#66798D' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#66798D' }} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" name="Requests">
                      {bi.verifications.map((entry, idx) => (
                        <Cell key={entry.status} fill={idx === 0 ? '#D99B26' : idx === 1 ? '#43877F' : '#C95A49'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </AdminPanel>

          {bi.csat && (
            <AdminPanel
              title="Customer satisfaction (CSAT)"
              description="Post-resolution ratings submitted by users on closed or resolved support tickets."
              className="xl:col-span-2"
            >
              {bi.csat.count === 0 ? (
                <AdminState title="No CSAT ratings yet" description="Ratings appear here once users rate resolved support tickets (1–5 stars)." />
              ) : (
                <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)] md:items-center">
                  <div className="rounded-lg border border-[#E2E8EE] bg-[#FAFBFC] p-4 text-center">
                    <div className="inline-flex items-center gap-1.5 text-3xl font-black text-[#243447]">
                      <Star className="h-6 w-6 fill-amber-400 text-amber-400" />
                      {bi.csat.average.toFixed(1)}
                    </div>
                    <p className="mt-1 text-xs text-[#66798D]">out of 5.0 · {bi.csat.count} ratings</p>
                  </div>
                  <div className="space-y-2">
                    {[5, 4, 3, 2, 1].map(star => {
                      const entry = bi.csat?.distribution.find(d => d.rating === star);
                      const count = entry?.count ?? 0;
                      const pct = bi.csat && bi.csat.count > 0 ? Math.round((count / bi.csat.count) * 100) : 0;
                      return (
                        <div key={star} className="grid grid-cols-[2.5rem_minmax(0,1fr)_4.5rem] items-center gap-3 text-xs">
                          <span className="font-semibold text-[#526273]">{star} ★</span>
                          <div className="h-2.5 overflow-hidden rounded-full bg-[#EDF1F4]">
                            <div
                              className="h-full rounded-full bg-[#43877F]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-right text-[#66798D]">{count} ({pct}%)</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </AdminPanel>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8EE] bg-white p-3 shadow-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="h-9 w-full text-xs sm:w-44">
              <SelectValue placeholder="Filter by action" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Actions</SelectItem>
              {actionTypes.map(type => (
                <SelectItem key={type} value={type}>{type}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            placeholder="Filter by actor ID…"
            aria-label="Filter audit logs by actor"
            value={actorFilter}
            onChange={e => setActorFilter(e.target.value)}
            className="h-9 w-full text-xs sm:w-44"
          />

          <Input
            type="date"
            aria-label="Audit logs from date"
            value={dateFrom}
            onChange={e => setDateFrom(e.target.value)}
            className="h-9 w-full text-xs sm:w-36"
          />

          <Input
            type="date"
            aria-label="Audit logs to date"
            value={dateTo}
            onChange={e => setDateTo(e.target.value)}
            className="h-9 w-full text-xs sm:w-36"
          />

          <div className="relative">
            <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 transform text-muted-foreground" />
            <Input
              placeholder="Quick search..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="h-9 w-full pl-8 text-xs sm:w-48"
            />
          </div>

          {(actorFilter || filterType !== 'all' || dateFrom || dateTo || searchQuery) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setActorFilter('');
                setFilterType('all');
                setDateFrom('');
                setDateTo('');
                setSearchQuery('');
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[#E8EDF2] pb-3">
          <CardTitle>Recent Staff Audit Activity</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Actor or Target</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredActivities.length > 0 ? (
                  filteredActivities.map((activity, idx) => (
                    <TableRow key={`${activity.userId}-${activity.timestamp.toString()}-${idx}`}>
                      <TableCell className="font-mono text-xs">
                        {new Date(activity.timestamp).toLocaleString()}
                      </TableCell>
                      <TableCell className="max-w-[180px] truncate font-medium">
                        {activity.userId}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{activity.action}</Badge>
                      </TableCell>
                      <TableCell>
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedActivity(activity)}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </DialogTrigger>
                          <DialogContent>
                            <DialogHeader>
                              <DialogTitle>Staff Audit Details</DialogTitle>
                              <DialogDescription>
                                Details recorded for this administrative action
                              </DialogDescription>
                            </DialogHeader>
                            <div className="mt-4 space-y-4">
                              <div>
                                <h4 className="mb-1 font-medium">User ID</h4>
                                <code className="block rounded bg-muted p-2">{selectedActivity?.userId}</code>
                              </div>
                              <div>
                                <h4 className="mb-1 font-medium">Action</h4>
                                <Badge>{selectedActivity?.action}</Badge>
                              </div>
                              <div>
                                <h4 className="mb-1 font-medium">Timestamp</h4>
                                <p>{selectedActivity?.timestamp && new Date(selectedActivity?.timestamp).toLocaleString()}</p>
                              </div>
                              <div>
                                <h4 className="mb-1 font-medium">Details</h4>
                                <ScrollArea className="h-[200px] rounded-md border p-4">
                                  <pre className="whitespace-pre-wrap text-xs">
                                    {JSON.stringify(selectedActivity?.details, null, 2)}
                                  </pre>
                                </ScrollArea>
                              </div>
                            </div>
                          </DialogContent>
                        </Dialog>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={4} className="py-8 text-center">
                      {searchQuery ? 'No matching audit entries found' : 'No staff actions recorded yet'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </AdminPage>
  );
};

export default AdminUserActivity;
