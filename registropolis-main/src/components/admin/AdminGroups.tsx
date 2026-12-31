import React, { useEffect, useState } from 'react';
import { RefreshCw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { adminAPI } from '@/services/apiService';
import { AdminMetric, AdminPage, AdminPanel, AdminState, AdminTableSkeleton } from './AdminPage';

interface AdminGroup {
  id: string;
  name: string;
  memberCount: number;
  createdBy: string;
  createdAt: string;
}

const AdminGroups: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [groups, setGroups] = useState<AdminGroup[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadGroups = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const { groups: records } = await adminAPI.getGroups();
      setGroups((records as AdminGroup[] | undefined) ?? []);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadGroups();
  }, []);

  const handleDeleteGroup = async (groupId: string) => {
    try {
      await adminAPI.deleteGroup(groupId);
      setGroups(prev => prev.filter(g => g.id !== groupId));
      toast.success('Group removed and logged');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete group');
    }
  };

  const query = searchQuery.toLowerCase();
  const filteredGroups = groups.filter(group =>
    group.name.toLowerCase().includes(query) ||
    group.createdBy.toLowerCase().includes(query)
  );
  const totalMembers = groups.reduce((count, group) => count + group.memberCount, 0);

  const content = (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <AdminMetric label="Total groups" value={loading || loadError ? '—' : groups.length} detail="Active community groups" />
        <AdminMetric label="Total memberships" value={loading || loadError ? '—' : totalMembers} detail="Sum of members across groups" />
      </div>

      <AdminPanel
        title="Group directory"
        description="Review group ownership and remove abusive or spam communities."
        actions={
          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6D7E]" />
              <Input
                placeholder="Search groups…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="h-9 pl-9 text-xs"
              />
            </div>
            <Button type="button" size="icon" variant="outline" onClick={() => void loadGroups()} disabled={loading} aria-label="Refresh groups">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        }
      >
        {loadError ? (
          <AdminState kind="error" title="Groups could not be loaded" description="Please try refreshing the list." />
        ) : filteredGroups.length === 0 ? (
          loading ? (
            <AdminTableSkeleton rows={5} cols={4} />
          ) : (
            <AdminState title="No groups found" description="No groups match your search." />
          )
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Group Name</TableHead>
                  <TableHead>Created By</TableHead>
                  <TableHead>Members</TableHead>
                  <TableHead>Created At</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredGroups.map(group => (
                  <TableRow key={group.id}>
                    <TableCell className="font-medium">{group.name}</TableCell>
                    <TableCell>{group.createdBy}</TableCell>
                    <TableCell>{group.memberCount}</TableCell>
                    <TableCell className="text-xs text-[#66798D]">{new Date(group.createdAt).toLocaleDateString()}</TableCell>
                    <TableCell className="text-right">
                      <Button type="button" size="icon" variant="ghost" aria-label={`Delete group ${group.name}`} onClick={() => void handleDeleteGroup(group.id)}>
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </AdminPanel>
    </div>
  );

  if (embedded) return content;

  return (
    <AdminPage eyebrow="Trust & safety" title="Community groups" description="Monitor and moderate community chat groups.">
      {content}
    </AdminPage>
  );
};

export default AdminGroups;
