import React, { useCallback, useEffect, useState } from 'react';
import { FolderTree, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminBackofficeAPI } from '@/services/apiService';
import type { CategoryAttribute, CategoryDefinition } from '@/types/adminTypes';
import { AdminMetric, AdminPage, AdminPanel, AdminState } from './AdminPage';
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

const VERTICALS: CategoryDefinition['vertical'][] = [
  'marketplace',
  'real-estate',
  'job',
  'transport',
  'service',
  'event',
];

export const AdminCatalogManager: React.FC = () => {
  const [categories, setCategories] = useState<CategoryDefinition[]>([]);
  const [verticalFilter, setVerticalFilter] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryDefinition | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CategoryDefinition | null>(null);

  const [formVertical, setFormVertical] = useState<CategoryDefinition['vertical']>('marketplace');
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formEnabled, setFormEnabled] = useState(true);
  const [formThreshold, setFormThreshold] = useState(40);
  const [formKeywords, setFormKeywords] = useState('');
  const [formAttributes, setFormAttributes] = useState<CategoryAttribute[]>([]);

  const loadCategories = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await adminBackofficeAPI.getCategories();
      setCategories(Array.isArray(response.categories) ? response.categories : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load categories');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const openCreate = () => {
    setEditing(null);
    setFormVertical('marketplace');
    setFormName('');
    setFormSlug('');
    setFormDescription('');
    setFormEnabled(true);
    setFormThreshold(40);
    setFormKeywords('');
    setFormAttributes([{ key: 'condition', label: 'Condition', type: 'select', required: false, options: ['New', 'Used'] }]);
    setDialogOpen(true);
  };

  const openEdit = (category: CategoryDefinition) => {
    setEditing(category);
    setFormVertical(category.vertical);
    setFormName(category.name);
    setFormSlug(category.slug);
    setFormDescription(category.description || '');
    setFormEnabled(category.enabled);
    setFormThreshold(category.autoReviewThreshold ?? 40);
    setFormKeywords((category.prohibitedKeywords || []).join(', '));
    setFormAttributes((category.attributes || []).map(a => ({ ...a })));
    setDialogOpen(true);
  };

  const saveCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!formName.trim()) {
      toast.error('Category name is required');
      return;
    }
    const payload = {
      vertical: formVertical,
      slug: formSlug.trim() || formName.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      name: formName.trim(),
      description: formDescription.trim(),
      enabled: formEnabled,
      autoReviewThreshold: Math.max(0, Math.min(100, Number(formThreshold) || 40)),
      prohibitedKeywords: formKeywords.split(',').map(k => k.trim()).filter(Boolean),
      attributes: formAttributes.filter(a => a.key.trim() && a.label.trim()),
    };
    try {
      setIsSaving(true);
      if (editing) {
        await adminBackofficeAPI.updateCategory(editing.id, payload);
        toast.success('Category schema updated');
      } else {
        await adminBackofficeAPI.createCategory(payload);
        toast.success('Category created');
      }
      setDialogOpen(false);
      await loadCategories();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save category');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsSaving(true);
      await adminBackofficeAPI.deleteCategory(deleteTarget.id);
      toast.success('Category deleted');
      setDeleteTarget(null);
      await loadCategories();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete category');
    } finally {
      setIsSaving(false);
    }
  };

  const addAttribute = () => {
    setFormAttributes(prev => [...prev, { key: '', label: '', type: 'text', required: false }]);
  };

  const updateAttribute = (index: number, patch: Partial<CategoryAttribute>) => {
    setFormAttributes(prev => prev.map((attr, idx) => (idx === index ? { ...attr, ...patch } : attr)));
  };

  const removeAttribute = (index: number) => {
    setFormAttributes(prev => prev.filter((_, idx) => idx !== index));
  };

  const filtered = categories.filter(c => verticalFilter === 'all' || c.vertical === verticalFilter);

  return (
    <AdminPage
      eyebrow="Catalog & Content"
      title="Categories & schemas"
      description="Configure category definitions, custom listing attributes, auto-review risk thresholds, and prohibited keywords across all six verticals."
      actions={
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter by vertical"
            value={verticalFilter}
            onChange={event => setVerticalFilter(event.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
          >
            <option value="all">All verticals</option>
            {VERTICALS.map(v => <option key={v} value={v}>{v}</option>)}
          </select>
          <Button type="button" variant="outline" size="icon" aria-label="Refresh categories" onClick={() => void loadCategories()} disabled={isLoading}>
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          </Button>
          <Button type="button" size="sm" onClick={openCreate}>
            <Plus size={14} className="mr-1" /> New category
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminMetric label="Total categories" value={categories.length} detail="Across 6 verticals" />
        <AdminMetric label="Enabled" value={categories.filter(c => c.enabled).length} detail="Available to sellers" />
        <AdminMetric
          label="Custom attributes"
          value={categories.reduce((sum, c) => sum + (c.attributes?.length ?? 0), 0)}
          detail="Structured fields defined"
        />
      </div>

      <AdminPanel title="Category taxonomy" description="Edit attributes and prohibited keywords that automatically score new listings.">
        {isLoading ? (
          <AdminState title="Loading categories" description="Fetching taxonomy and attribute schemas." />
        ) : filtered.length === 0 ? (
          <AdminState
            title="No categories found"
            description="Create a category schema for this vertical."
            action={<Button type="button" size="sm" onClick={openCreate}><FolderTree size={14} className="mr-1.5" /> Add category</Button>}
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {filtered.map(category => (
              <article key={category.id} className="rounded-xl border border-[#E2E8EE] bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[#243447]">{category.name}</h3>
                      <Badge variant="outline" className="text-[10px]">{category.vertical}</Badge>
                      {!category.enabled && <Badge variant="secondary" className="text-[10px]">Disabled</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-[#778596]">{category.description || category.slug}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button type="button" size="sm" variant="outline" onClick={() => openEdit(category)}>Edit</Button>
                    <Button type="button" size="icon" variant="ghost" aria-label={`Delete ${category.name}`} onClick={() => setDeleteTarget(category)}>
                      <Trash2 size={14} className="text-red-600" />
                    </Button>
                  </div>
                </div>
                <div className="mt-3 space-y-2 border-t border-[#EDF1F5] pt-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-[#526273]">Auto-review threshold:</span>
                    <span className="text-[#243447]">{category.autoReviewThreshold ?? 40}/100</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <span className="mr-1 font-semibold text-[#526273]">Attributes:</span>
                    {category.attributes?.length ? category.attributes.map(attr => (
                      <Badge key={attr.key} variant="secondary" className="text-[10px]">
                        {attr.label}{attr.required ? '*' : ''} ({attr.type})
                      </Badge>
                    )) : <span className="text-[#8995A2]">None</span>}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <span className="mr-1 font-semibold text-[#526273]">Prohibited keywords:</span>
                    {category.prohibitedKeywords?.length ? category.prohibitedKeywords.map(kw => (
                      <span key={kw} className="rounded bg-[#FCECE9] px-1.5 py-0.5 text-[10px] font-medium text-[#A14635]">
                        {kw}
                      </span>
                    )) : <span className="text-[#8995A2]">None</span>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </AdminPanel>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit category schema' : 'Create category schema'}</DialogTitle>
            <DialogDescription>Configure metadata, prohibited keywords, and structured listing fields.</DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void saveCategory(event)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Vertical</span>
                <select
                  value={formVertical}
                  disabled={Boolean(editing)}
                  onChange={event => setFormVertical(event.target.value as CategoryDefinition['vertical'])}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  {VERTICALS.map(v => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Name</span>
                <Input value={formName} onChange={event => setFormName(event.target.value)} required placeholder="Electronics" />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Slug</span>
                <Input value={formSlug} onChange={event => setFormSlug(event.target.value)} placeholder="electronics" />
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Auto-review risk threshold (0–100)</span>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={formThreshold}
                  onChange={event => setFormThreshold(Number(event.target.value))}
                />
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Description</span>
              <Input value={formDescription} onChange={event => setFormDescription(event.target.value)} placeholder="Short description of listings in this category" />
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Prohibited keywords (comma separated)</span>
              <Input value={formKeywords} onChange={event => setFormKeywords(event.target.value)} placeholder="counterfeit, stolen, wire transfer" />
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#34475A]">
              <input type="checkbox" checked={formEnabled} onChange={event => setFormEnabled(event.target.checked)} className="accent-[#43877F]" />
              Category enabled for new listings
            </label>

            <div className="space-y-2 rounded-lg border border-[#E2E8EE] bg-[#FAFBFC] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#34475A]">Custom attributes</span>
                <Button type="button" size="sm" variant="outline" onClick={addAttribute}>
                  <Plus size={12} className="mr-1" /> Add field
                </Button>
              </div>
              {formAttributes.length === 0 ? (
                <p className="text-xs text-[#8995A2]">No structured fields configured.</p>
              ) : (
                <div className="space-y-2">
                  {formAttributes.map((attr, idx) => (
                    <div key={idx} className="grid gap-2 rounded-md border border-[#E2E8EE] bg-white p-2 sm:grid-cols-[1fr_1fr_7rem_auto_auto] sm:items-center">
                      <Input
                        placeholder="key"
                        value={attr.key}
                        onChange={event => updateAttribute(idx, { key: event.target.value })}
                        className="h-8 text-xs"
                      />
                      <Input
                        placeholder="Label"
                        value={attr.label}
                        onChange={event => updateAttribute(idx, { label: event.target.value })}
                        className="h-8 text-xs"
                      />
                      <select
                        value={attr.type}
                        onChange={event => updateAttribute(idx, { type: event.target.value as CategoryAttribute['type'] })}
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        <option value="text">text</option>
                        <option value="number">number</option>
                        <option value="select">select</option>
                        <option value="boolean">boolean</option>
                      </select>
                      <label className="inline-flex items-center gap-1 text-[11px] text-[#526273]">
                        <input
                          type="checkbox"
                          checked={attr.required}
                          onChange={event => updateAttribute(idx, { required: event.target.checked })}
                          className="accent-[#43877F]"
                        />
                        Req
                      </label>
                      <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => removeAttribute(idx)}>
                        <Trash2 size={13} className="text-red-600" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={isSaving}>Cancel</Button>
              <Button type="submit" disabled={isSaving}>{isSaving ? 'Saving…' : editing ? 'Save changes' : 'Create category'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete category schema?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteTarget?.name}" ({deleteTarget?.vertical}) will be removed from the taxonomy.
            </AlertDialogDescription>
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
              Delete category
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminPage>
  );
};

export default AdminCatalogManager;
