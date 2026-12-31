import React, { useEffect, useState } from 'react';
import { Bookmark, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminCollabAPI } from '@/services/apiService';
import type { SavedFilterView } from '@/types/adminTypes';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface AdminSavedViewsBarProps {
  module: string;
  currentParams: Record<string, string>;
  onApply: (params: Record<string, string>) => void;
}

export const AdminSavedViewsBar: React.FC<AdminSavedViewsBarProps> = ({
  module,
  currentParams,
  onApply,
}) => {
  const [views, setViews] = useState<SavedFilterView[]>([]);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');

  useEffect(() => {
    let active = true;
    adminCollabAPI.getSavedViews(module)
      .then(res => {
        if (active && res.success && Array.isArray(res.views)) setViews(res.views);
      })
      .catch(() => {
        // Non-critical convenience feature
      });
    return () => { active = false; };
  }, [module]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      setSaving(true);
      const res = await adminCollabAPI.saveView(module, name.trim(), currentParams);
      if (res.success && res.view) {
        setViews(prev => [...prev.filter(v => v.name !== res.view!.name), res.view!]);
        setName('');
        setShowForm(false);
        toast.success(`Saved view "${res.view.name}"`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save view');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await adminCollabAPI.deleteSavedView(id);
      setViews(prev => prev.filter(v => v.id !== id));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove view');
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5E6D7E]">
        <Bookmark size={12} /> Views:
      </span>
      {views.map(view => (
        <span key={view.id} className="inline-flex items-center rounded-md border border-[#DCE4EC] bg-white">
          <button
            type="button"
            onClick={() => onApply(view.params)}
            className="px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#EAF4F2] hover:text-[#1F5C55]"
          >
            {view.name}
          </button>
          <button
            type="button"
            aria-label={`Delete saved view ${view.name}`}
            onClick={() => void handleDelete(view.id)}
            className="border-l border-[#E8EDF2] px-1.5 py-1 text-[#5E6D7E] hover:bg-rose-50 hover:text-rose-700"
          >
            <Trash2 size={11} />
          </button>
        </span>
      ))}
      {showForm ? (
        <form onSubmit={e => void handleSave(e)} className="inline-flex items-center gap-1">
          <Input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="View name…"
            className="h-7 w-32 text-[11px]"
            autoFocus
          />
          <Button type="submit" size="sm" className="h-7 px-2 text-[11px]" disabled={saving || !name.trim()}>
            Save
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-1.5 text-[11px]" onClick={() => setShowForm(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setShowForm(true)}
          className="inline-flex items-center gap-1 rounded-md border border-dashed border-[#CBD5E1] px-2 py-1 text-[11px] font-medium text-[#526273] hover:border-[#2F756D] hover:text-[#1F5C55]"
        >
          <Plus size={11} /> Save current
        </button>
      )}
    </div>
  );
};

export default AdminSavedViewsBar;
