import React, { useMemo, useState } from 'react';
import { Building2, Check, Minus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  ADMIN_PERMISSION_GROUPS,
  hasAdminPermission,
  STAFF_ROLE_DETAILS,
  STAFF_ROLES,
  type StaffRole,
} from '@/config/adminAccess';

const SHORT_ROLE_LABELS: Record<StaffRole, string> = {
  superadmin: 'Super Admin',
  operations: 'Ops & CRM',
  moderator: 'Moderator',
  support: 'Support',
  it: 'IT Dept',
  fraud_analyst: 'Fraud',
  catalog_manager: 'Catalog',
  marketing: 'Marketing',
  compliance: 'Compliance',
};

export const AdminPermissionMatrix: React.FC = () => {
  const [query, setQuery] = useState('');
  const [focusRole, setFocusRole] = useState<StaffRole | 'all'>('all');

  const visibleRoles = useMemo(
    () => (focusRole === 'all' ? STAFF_ROLES : [focusRole]),
    [focusRole],
  );

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ADMIN_PERMISSION_GROUPS.map(group => ({
      ...group,
      permissions: q
        ? group.permissions.filter(
            p =>
              p.label.toLowerCase().includes(q) ||
              p.key.toLowerCase().includes(q) ||
              group.label.toLowerCase().includes(q),
          )
        : group.permissions,
    })).filter(group => group.permissions.length > 0);
  }, [query]);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {STAFF_ROLES.map(role => (
          <Card
            key={role}
            className={`cursor-pointer transition ${
              focusRole === role ? 'border-[#2F756D] ring-1 ring-[#2F756D]/30' : 'hover:border-[#99C2BC]'
            }`}
            onClick={() => setFocusRole(prev => (prev === role ? 'all' : role))}
          >
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#2F756D]">
                  <Building2 size={15} aria-hidden="true" />
                  <CardTitle className="text-sm">{STAFF_ROLE_DETAILS[role].department}</CardTitle>
                </div>
                <Badge variant="secondary" className="text-[11px]">{STAFF_ROLE_DETAILS[role].badge}</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-xs leading-relaxed text-[#526273]">{STAFF_ROLE_DETAILS[role].responsibility}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Role × Permission Matrix</CardTitle>
            <p className="mt-1 text-xs text-[#526273]">
              Live view of server-enforced least-privilege access across all {STAFF_ROLES.length} staff roles.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5E6D7E]" />
              <Input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Filter permissions…"
                className="h-9 pl-8 text-xs"
              />
            </div>
            <select
              aria-label="Filter role column"
              value={focusRole}
              onChange={e => setFocusRole(e.target.value as StaffRole | 'all')}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            >
              <option value="all">All roles</option>
              {STAFF_ROLES.map(role => (
                <option key={role} value={role}>{STAFF_ROLE_DETAILS[role].badge}</option>
              ))}
            </select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-y border-[#E2E8EE] bg-[#F8FAFC]">
                  <th className="sticky left-0 z-10 bg-[#F8FAFC] px-4 py-2.5 font-semibold text-[#334155]">Permission</th>
                  {visibleRoles.map(role => (
                    <th key={role} className="px-2 py-2.5 text-center font-semibold text-[#334155]">
                      {SHORT_ROLE_LABELS[role]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredGroups.map(group => (
                  <React.Fragment key={group.label}>
                    <tr className="border-b border-[#E8EDF2] bg-[#F1F5F9]/70">
                      <td
                        colSpan={visibleRoles.length + 1}
                        className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-[#526273]"
                      >
                        {group.label}
                      </td>
                    </tr>
                    {group.permissions.map(perm => (
                      <tr key={perm.key} className="border-b border-[#EDF1F5] hover:bg-[#FAFCFC]">
                        <td className="sticky left-0 bg-white px-4 py-2">
                          <div className="font-medium text-[#1E293B]">{perm.label}</div>
                          <div className="text-[11px] text-[#5E6D7E]">{perm.key}</div>
                        </td>
                        {visibleRoles.map(role => {
                          const granted = hasAdminPermission(role, perm.key);
                          return (
                            <td key={role} className="px-2 py-2 text-center">
                              {granted ? (
                                <span
                                  aria-label={`${SHORT_ROLE_LABELS[role]} has ${perm.label}`}
                                  className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#E3F2EF] text-[#1F5C55]"
                                >
                                  <Check size={12} strokeWidth={2.5} />
                                </span>
                              ) : (
                                <span
                                  aria-label={`${SHORT_ROLE_LABELS[role]} does not have ${perm.label}`}
                                  className="inline-flex h-5 w-5 items-center justify-center text-[#CBD5E1]"
                                >
                                  <Minus size={12} />
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
                {filteredGroups.length === 0 && (
                  <tr>
                    <td colSpan={visibleRoles.length + 1} className="px-4 py-8 text-center text-[#526273]">
                      No permissions match &ldquo;{query}&rdquo;.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminPermissionMatrix;
