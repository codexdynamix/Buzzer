import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Film, MessageSquare, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminBackofficeAPI } from '@/services/apiService';
import { AdminMetric, AdminPage, AdminPanel, AdminState } from './AdminPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

interface UgcReel {
  id: string;
  ownerId?: string;
  ownerName?: string;
  caption?: string;
  createdAt?: string;
  likes?: number;
  views?: number;
}

interface UgcComment {
  id: string;
  reelId: string;
  userId: string;
  authorName?: string;
  text: string;
  createdAt?: string;
}

interface UgcStory {
  id: string;
  userId: string;
  authorName?: string;
  content?: string;
  timestamp?: string;
  isExpired?: boolean;
}

type DeleteTarget =
  | { kind: 'reel'; id: string; label: string }
  | { kind: 'comment'; id: string; label: string }
  | { kind: 'story'; id: string; label: string };

export const AdminUgcModeration: React.FC = () => {
  const [subTab, setSubTab] = useState<'reels' | 'comments' | 'stories'>('reels');
  const [reels, setReels] = useState<UgcReel[]>([]);
  const [comments, setComments] = useState<UgcComment[]>([]);
  const [stories, setStories] = useState<UgcStory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [reelsRes, commentsRes, storiesRes] = await Promise.all([
        adminBackofficeAPI.getUgcReels(),
        adminBackofficeAPI.getUgcReelComments(),
        adminBackofficeAPI.getUgcStories(),
      ]);
      setReels((reelsRes.reels as UgcReel[] | undefined) ?? []);
      setComments((commentsRes.comments as UgcComment[] | undefined) ?? []);
      setStories((storiesRes.stories as UgcStory[] | undefined) ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load UGC queues');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const expireStory = async (story: UgcStory) => {
    setBusyId(story.id);
    try {
      await adminBackofficeAPI.expireUgcStory(story.id);
      toast.success('Story expired immediately');
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not expire story');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      if (deleteTarget.kind === 'reel') await adminBackofficeAPI.deleteUgcReel(deleteTarget.id);
      if (deleteTarget.kind === 'comment') await adminBackofficeAPI.deleteUgcReelComment(deleteTarget.id);
      if (deleteTarget.kind === 'story') await adminBackofficeAPI.deleteUgcStory(deleteTarget.id);
      toast.success(`${deleteTarget.kind} removed`);
      setDeleteTarget(null);
      await loadAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove content');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminPage
      eyebrow="Catalog & Content"
      title="UGC moderation"
      description="Moderate community reels, reel comments, and ephemeral stories. Removals are written to the administrator audit log."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[#E2E8EE] bg-white p-1">
            <button
              type="button"
              onClick={() => setSubTab('reels')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                subTab === 'reels' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
              }`}
            >
              <Film size={13} /> Reels ({reels.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('comments')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                subTab === 'comments' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
              }`}
            >
              <MessageSquare size={13} /> Comments ({comments.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('stories')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                subTab === 'stories' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
              }`}
            >
              <Clock size={13} /> Stories ({stories.length})
            </button>
          </div>
          <Button type="button" variant="outline" size="icon" aria-label="Refresh UGC" onClick={() => void loadAll()} disabled={isLoading}>
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminMetric label="Published reels" value={reels.length} detail="Short-form video posts" />
        <AdminMetric label="Reel comments" value={comments.length} detail="Recent community replies" />
        <AdminMetric label="Active stories" value={stories.filter(s => !s.isExpired).length} detail={`${stories.length} total stored`} />
      </div>

      {isLoading ? (
        <AdminPanel><AdminState title="Loading UGC" description="Fetching reels, comments, and stories." /></AdminPanel>
      ) : subTab === 'reels' ? (
        <AdminPanel title="Reels" description="Remove policy-violating video posts.">
          {reels.length === 0 ? (
            <AdminState title="No reels found" description="Published community reels will appear here." kind="success" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[10px] uppercase tracking-wide text-[#778596]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Reel</th>
                    <th className="px-3 py-2.5 font-semibold">Author</th>
                    <th className="px-3 py-2.5 font-semibold">Engagement</th>
                    <th className="px-3 py-2.5 font-semibold">Created</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {reels.map(reel => (
                    <tr key={reel.id} className="hover:bg-[#FAFCFC]">
                      <td className="px-3 py-3">
                        <div className="max-w-md truncate font-medium text-[#243447]">{reel.caption || 'Untitled reel'}</div>
                        <div className="mt-0.5 font-mono text-[10px] text-[#8995A2]">{reel.id}</div>
                      </td>
                      <td className="px-3 py-3 text-[#526273]">{reel.ownerName || reel.ownerId || 'Member'}</td>
                      <td className="px-3 py-3 text-[#66798D]">{reel.views ?? 0} views · {reel.likes ?? 0} likes</td>
                      <td className="px-3 py-3 text-[#66798D]">{reel.createdAt ? new Date(reel.createdAt).toLocaleDateString() : '—'}</td>
                      <td className="px-3 py-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busyId === reel.id}
                          onClick={() => setDeleteTarget({ kind: 'reel', id: reel.id, label: reel.caption || reel.id })}
                        >
                          <Trash2 size={14} className="mr-1 text-red-600" /> Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminPanel>
      ) : subTab === 'comments' ? (
        <AdminPanel title="Reel comments" description="Delete abusive, spam, or off-platform scam comments.">
          {comments.length === 0 ? (
            <AdminState title="No comments found" description="Reel comments will appear here." kind="success" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[10px] uppercase tracking-wide text-[#778596]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Comment</th>
                    <th className="px-3 py-2.5 font-semibold">Author</th>
                    <th className="px-3 py-2.5 font-semibold">Reel ID</th>
                    <th className="px-3 py-2.5 font-semibold">Posted</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {comments.map(comment => (
                    <tr key={comment.id} className="hover:bg-[#FAFCFC]">
                      <td className="px-3 py-3 max-w-md text-[#243447]">{comment.text}</td>
                      <td className="px-3 py-3 text-[#526273]">{comment.authorName || comment.userId}</td>
                      <td className="px-3 py-3 font-mono text-[10px] text-[#8995A2]">{comment.reelId}</td>
                      <td className="px-3 py-3 text-[#66798D]">{comment.createdAt ? new Date(comment.createdAt).toLocaleString() : '—'}</td>
                      <td className="px-3 py-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busyId === comment.id}
                          onClick={() => setDeleteTarget({ kind: 'comment', id: comment.id, label: comment.text.slice(0, 60) })}
                        >
                          <Trash2 size={14} className="mr-1 text-red-600" /> Delete
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminPanel>
      ) : (
        <AdminPanel title="Stories" description="Expire stories immediately or delete them permanently.">
          {stories.length === 0 ? (
            <AdminState title="No stories found" description="Active and recent stories will appear here." kind="success" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[10px] uppercase tracking-wide text-[#778596]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Story</th>
                    <th className="px-3 py-2.5 font-semibold">Author</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 font-semibold">Posted</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {stories.map(story => (
                    <tr key={story.id} className="hover:bg-[#FAFCFC]">
                      <td className="px-3 py-3">
                        <div className="max-w-md truncate font-medium text-[#243447]">{story.content || 'Media story'}</div>
                        <div className="mt-0.5 font-mono text-[10px] text-[#8995A2]">{story.id}</div>
                      </td>
                      <td className="px-3 py-3 text-[#526273]">{story.authorName || story.userId}</td>
                      <td className="px-3 py-3">
                        <Badge variant={story.isExpired ? 'secondary' : 'outline'} className="text-[10px]">
                          {story.isExpired ? 'Expired' : 'Live'}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-[#66798D]">{story.timestamp ? new Date(story.timestamp).toLocaleString() : '—'}</td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {!story.isExpired && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === story.id}
                              onClick={() => void expireStory(story)}
                            >
                              Expire now
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={busyId === story.id}
                            aria-label={`Delete story ${story.id}`}
                            onClick={() => setDeleteTarget({ kind: 'story', id: story.id, label: story.content || story.id })}
                          >
                            <Trash2 size={14} className="text-red-600" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminPanel>
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {deleteTarget?.kind}?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteTarget?.label}" will be deleted permanently and recorded in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId !== null}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busyId !== null}
              onClick={event => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              Confirm removal
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminPage>
  );
};

export default AdminUgcModeration;
