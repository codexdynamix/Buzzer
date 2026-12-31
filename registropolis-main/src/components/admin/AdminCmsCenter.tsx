import React, { useCallback, useEffect, useState } from 'react';
import { Bell, FileText, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminBackofficeAPI } from '@/services/apiService';
import type { CmsItem, NotificationTemplate } from '@/types/adminTypes';
import { AdminMetric, AdminPage, AdminPanel, AdminState, AdminTableSkeleton } from './AdminPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const CMS_TYPES: Array<{ value: CmsItem['type']; label: string }> = [
  { value: 'hero_banner', label: 'Hero banner' },
  { value: 'announcement_bar', label: 'Announcement bar' },
  { value: 'featured_collection', label: 'Featured collection' },
  { value: 'legal_policy', label: 'Legal policy' },
];

export const AdminCmsCenter: React.FC = () => {
  const [subTab, setSubTab] = useState<'cms' | 'templates'>('cms');
  const [items, setItems] = useState<CmsItem[]>([]);
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [cmsDialogOpen, setCmsDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CmsItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CmsItem | null>(null);
  const [cmsForm, setCmsForm] = useState<{
    type: CmsItem['type'];
    slug: string;
    title: string;
    body: string;
    ctaLabel: string;
    ctaUrl: string;
    placement: string;
    active: boolean;
  }>({
    type: 'hero_banner',
    slug: '',
    title: '',
    body: '',
    ctaLabel: '',
    ctaUrl: '',
    placement: 'home_top',
    active: true,
  });

  const [editingTpl, setEditingTpl] = useState<NotificationTemplate | null>(null);
  const [tplChannel, setTplChannel] = useState<NotificationTemplate['channel']>('in_app');
  const [tplSubject, setTplSubject] = useState('');
  const [tplBody, setTplBody] = useState('');

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [cmsRes, tplRes] = await Promise.all([
        adminBackofficeAPI.getCmsItems(),
        adminBackofficeAPI.getNotificationTemplates(),
      ]);
      setItems(Array.isArray(cmsRes.items) ? cmsRes.items : []);
      setTemplates((tplRes.templates as NotificationTemplate[] | undefined) ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load CMS content');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateCms = () => {
    setEditingItem(null);
    setCmsForm({
      type: 'announcement_bar',
      slug: '',
      title: '',
      body: '',
      ctaLabel: '',
      ctaUrl: '',
      placement: 'home_top',
      active: true,
    });
    setCmsDialogOpen(true);
  };

  const openEditCms = (item: CmsItem) => {
    setEditingItem(item);
    setCmsForm({
      type: item.type,
      slug: item.slug,
      title: item.title,
      body: item.body,
      ctaLabel: item.ctaLabel || '',
      ctaUrl: item.ctaUrl || '',
      placement: item.placement,
      active: item.active,
    });
    setCmsDialogOpen(true);
  };

  const saveCmsItem = async (event: React.FormEvent) => {
    event.preventDefault();
    const url = cmsForm.ctaUrl.trim();
    if (url && !/^(\/(?!\/)|https?:\/\/)/i.test(url)) {
      toast.error('CTA URL must start with https://, http://, or a relative / path');
      return;
    }
    try {
      setIsSaving(true);
      const payload = {
        type: cmsForm.type,
        slug: cmsForm.slug.trim() || cmsForm.title.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
        title: cmsForm.title.trim(),
        body: cmsForm.body.trim(),
        ctaLabel: cmsForm.ctaLabel.trim() || undefined,
        ctaUrl: url || undefined,
        placement: cmsForm.placement.trim() || 'home_top',
        active: cmsForm.active,
      };
      if (editingItem) {
        await adminBackofficeAPI.updateCmsItem(editingItem.id, payload);
        toast.success('CMS item updated (new version saved)');
      } else {
        await adminBackofficeAPI.createCmsItem(payload);
        toast.success('CMS item published');
      }
      setCmsDialogOpen(false);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save CMS item');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsSaving(true);
      await adminBackofficeAPI.deleteCmsItem(deleteTarget.id);
      toast.success('CMS item deleted');
      setDeleteTarget(null);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete CMS item');
    } finally {
      setIsSaving(false);
    }
  };

  const openEditTemplate = (tpl: NotificationTemplate) => {
    setEditingTpl(tpl);
    setTplChannel(tpl.channel);
    setTplSubject(tpl.subject);
    setTplBody(tpl.body);
  };

  const saveTemplate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingTpl) return;
    try {
      setIsSaving(true);
      await adminBackofficeAPI.saveNotificationTemplate(editingTpl.key, {
        channel: tplChannel,
        subject: tplSubject.trim(),
        body: tplBody.trim(),
      });
      toast.success('Notification template saved');
      setEditingTpl(null);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save template');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AdminPage
      eyebrow="Catalog & Content"
      title="CMS, banners & templates"
      description="Manage versioned hero banners, announcement bars, non-payment legal policies, and transactional notification templates."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[#E2E8EE] bg-white p-1">
            <button
              type="button"
              onClick={() => setSubTab('cms')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                subTab === 'cms' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
              }`}
            >
              <FileText size={13} /> Banners & Legal ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('templates')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                subTab === 'templates' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
              }`}
            >
              <Bell size={13} /> Templates ({templates.length})
            </button>
          </div>
          <Button type="button" variant="outline" size="icon" aria-label="Refresh CMS" onClick={() => void loadData()} disabled={isLoading}>
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminMetric label="Published blocks" value={items.filter(i => i.active).length} detail={`${items.length} total CMS blocks`} />
        <AdminMetric label="Legal policies" value={items.filter(i => i.type === 'legal_policy').length} detail="Versioned policy copy" />
        <AdminMetric label="Notification templates" value={templates.length} detail="In-app, email, and push" />
      </div>

      {isLoading ? (
        <AdminPanel><AdminTableSkeleton rows={5} cols={5} /></AdminPanel>
      ) : subTab === 'cms' ? (
        <AdminPanel
          title="Banners, collections & legal copy"
          description="Every update increments the item version number and records the editor in the audit log."
          actions={
            <Button type="button" size="sm" onClick={openCreateCms}>
              <Plus size={14} className="mr-1" /> New CMS block
            </Button>
          }
        >
          {items.length === 0 ? (
            <AdminState title="No CMS blocks yet" description="Create a hero banner, announcement bar, or legal policy." />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {items.map(item => (
                <article key={item.id} className="rounded-xl border border-[#E2E8EE] bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-bold text-[#243447]">{item.title}</h3>
                        <Badge variant="outline" className="text-[11px]">v{item.version}</Badge>
                        <Badge
                          variant={item.workflowStatus === 'published' || (item.active && !item.workflowStatus) ? 'default' : 'secondary'}
                          className={`text-[11px] ${item.workflowStatus === 'pending_review' ? 'bg-amber-100 text-amber-800 hover:bg-amber-100' : ''}`}
                        >
                          {item.workflowStatus === 'pending_review'
                            ? 'Pending review'
                            : item.workflowStatus === 'published' || (item.active && !item.workflowStatus)
                              ? 'Published'
                              : 'Draft'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-[#526273]">
                        {CMS_TYPES.find(t => t.value === item.type)?.label ?? item.type} · placement: {item.placement}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button type="button" size="sm" variant="outline" onClick={() => openEditCms(item)}>Edit</Button>
                      <Button type="button" size="icon" variant="ghost" aria-label={`Delete ${item.title}`} onClick={() => setDeleteTarget(item)}>
                        <Trash2 size={14} className="text-red-600" />
                      </Button>
                    </div>
                  </div>
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[#526273]">{item.body}</p>
                  {item.ctaLabel && item.ctaUrl && (
                    <p className="mt-2 text-[11px] text-[#34776F]">
                      CTA: <strong>{item.ctaLabel}</strong> → <span className="font-mono">{item.ctaUrl}</span>
                    </p>
                  )}
                  <p className="mt-2 border-t border-[#EDF1F5] pt-2 text-[11px] text-[#5E6D7E]">
                    Updated {new Date(item.updatedAt).toLocaleString()} {item.updatedBy ? `by ${item.updatedBy}` : ''}
                  </p>
                </article>
              ))}
            </div>
          )}
        </AdminPanel>
      ) : (
        <AdminPanel title="Notification templates" description="Customize copy and placeholders (e.g. {{name}}, {{listingTitle}}) for automated user messages.">
          <div className="grid gap-3 md:grid-cols-2">
            {templates.map(tpl => (
              <article key={tpl.key} className="rounded-xl border border-[#E2E8EE] bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="rounded bg-[#F1F5F8] px-1.5 py-0.5 text-xs font-semibold text-[#243447]">{tpl.key}</code>
                      <Badge variant="outline" className="text-[11px]">{tpl.channel}</Badge>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-[#34475A]">{tpl.subject}</h3>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={() => openEditTemplate(tpl)}>Edit</Button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#526273]">{tpl.body}</p>
                {tpl.variables.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {tpl.variables.map(v => (
                      <span key={v} className="rounded bg-[#EAF4F2] px-1.5 py-0.5 font-mono text-[11px] text-[#246D65]">{`{{${v}}}`}</span>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        </AdminPanel>
      )}

      <Dialog open={cmsDialogOpen} onOpenChange={setCmsDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingItem ? 'Edit CMS block' : 'New CMS block'}</DialogTitle>
            <DialogDescription>Only http(s) URLs or relative / paths are allowed for CTA links.</DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void saveCmsItem(event)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Type</span>
                <select
                  value={cmsForm.type}
                  onChange={event => setCmsForm(p => ({ ...p, type: event.target.value as CmsItem['type'] }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  {CMS_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Placement</span>
                <Input value={cmsForm.placement} onChange={event => setCmsForm(p => ({ ...p, placement: event.target.value }))} placeholder="home_top" />
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Title</span>
              <Input value={cmsForm.title} onChange={event => setCmsForm(p => ({ ...p, title: event.target.value }))} required />
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Body copy</span>
              <textarea
                value={cmsForm.body}
                onChange={event => setCmsForm(p => ({ ...p, body: event.target.value }))}
                rows={4}
                required
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>CTA label (optional)</span>
                <Input value={cmsForm.ctaLabel} onChange={event => setCmsForm(p => ({ ...p, ctaLabel: event.target.value }))} placeholder="Explore" />
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>CTA URL (optional)</span>
                <Input value={cmsForm.ctaUrl} onChange={event => setCmsForm(p => ({ ...p, ctaUrl: event.target.value }))} placeholder="/dashboard/marketplace" />
              </label>
            </div>
            {cmsForm.type === 'legal_policy' && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                Legal policy updates require Compliance or Super Admin sign-off before going live. Non-compliance editors will automatically submit a review request.
              </p>
            )}
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#34475A]">
              <input type="checkbox" checked={cmsForm.active} onChange={event => setCmsForm(p => ({ ...p, active: event.target.checked }))} className="accent-[#43877F]" />
              Active (visible)
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCmsDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isSaving}>{isSaving ? 'Saving…' : 'Save block'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingTpl} onOpenChange={open => { if (!open) setEditingTpl(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit template: {editingTpl?.key}</DialogTitle>
            <DialogDescription>Preserve placeholder tokens like {'{{name}}'} where needed.</DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void saveTemplate(event)} className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Channel</span>
              <select
                value={tplChannel}
                onChange={event => setTplChannel(event.target.value as NotificationTemplate['channel'])}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="in_app">In-app</option>
                <option value="email">Email</option>
                <option value="push">Push</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Subject</span>
              <Input value={tplSubject} onChange={event => setTplSubject(event.target.value)} required />
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Body</span>
              <textarea
                value={tplBody}
                onChange={event => setTplBody(event.target.value)}
                rows={4}
                required
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingTpl(null)}>Cancel</Button>
              <Button type="submit" disabled={isSaving}>Save template</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete CMS block?</AlertDialogTitle>
            <AlertDialogDescription>"{deleteTarget?.title}" will be permanently removed.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isSaving}
              onClick={event => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              Delete block
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminPage>
  );
};

export default AdminCmsCenter;
