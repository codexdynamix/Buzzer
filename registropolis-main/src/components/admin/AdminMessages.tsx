import React, { useState } from 'react';
import { AlertTriangle, Lock, RefreshCw, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { adminAPI } from '@/services/apiService';
import { AdminMetric, AdminPage, AdminPanel, AdminState } from './AdminPage';
import AdminGroups from './AdminGroups';

interface AdminMessage {
  id: string;
  senderName: string;
  chatId: string;
  content: string;
  timestamp: string;
  status: 'sent' | 'delivered' | 'read';
  flaggedKeywords?: string[];
}

interface MessageStats {
  totalMessages: number;
  sentMessages: number;
  readMessages: number;
}

const AdminMessages: React.FC = () => {
  const [subTab, setSubTab] = useState<'messages' | 'groups'>('messages');
  const [auditReason, setAuditReason] = useState('');
  const [unlockedReason, setUnlockedReason] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [messages, setMessages] = useState<AdminMessage[]>([]);
  const [stats, setStats] = useState<MessageStats | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);

  const loadMessages = async (reason: string) => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await adminAPI.getMessages(reason);
      setMessages((response.messages as AdminMessage[] | undefined) ?? []);
      setStats((response.stats as MessageStats | undefined) ?? null);
      setUnlockedReason(reason);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Messages could not be loaded');
    } finally {
      setLoading(false);
    }
  };

  const handleUnlock = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = auditReason.trim();
    if (trimmed.length < 5) {
      toast.error('Enter an investigation reason of at least 5 characters');
      return;
    }
    void loadMessages(trimmed);
  };

  const handleDeleteMessage = async (messageId: string) => {
    try {
      await adminAPI.deleteMessage(messageId);
      setMessages(prev => prev.filter(m => m.id !== messageId));
      toast.success('Flagged message removed and logged');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete message');
    }
  };

  const query = searchQuery.toLowerCase();
  const flaggedCount = messages.filter(m => (m.flaggedKeywords?.length ?? 0) > 0).length;
  const filteredMessages = messages.filter(message => {
    if (onlyFlagged && !(message.flaggedKeywords?.length)) return false;
    return (
      message.content.toLowerCase().includes(query) ||
      message.senderName.toLowerCase().includes(query) ||
      message.chatId.toLowerCase().includes(query)
    );
  });

  return (
    <AdminPage
      eyebrow="Trust & safety"
      title="Messaging & groups audit"
      description="Investigate reported chats, spot off-platform or scam keywords, and moderate community groups. Every message read is recorded in the audit log."
      actions={
        <div className="flex items-center gap-1 rounded-lg border border-[#E1E7ED] bg-white p-1">
          <Button type="button" size="sm" variant={subTab === 'messages' ? 'default' : 'ghost'} onClick={() => setSubTab('messages')}>
            Direct Messages
          </Button>
          <Button type="button" size="sm" variant={subTab === 'groups' ? 'default' : 'ghost'} onClick={() => setSubTab('groups')}>
            Groups
          </Button>
        </div>
      }
    >
      {subTab === 'groups' ? (
        <AdminGroups embedded />
      ) : !unlockedReason ? (
        <AdminPanel
          title="Audit reason required"
          description="For user privacy, viewing recent messages requires a documented trust & safety reason that is permanently recorded in the staff audit log."
        >
          <form onSubmit={handleUnlock} className="flex max-w-xl flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6D7E]" />
              <Input
                value={auditReason}
                onChange={event => setAuditReason(event.target.value)}
                placeholder="e.g. Ticket #tck_101 scam report review"
                className="pl-9"
              />
            </div>
            <Button type="submit" disabled={loading}>
              {loading ? 'Logging access…' : 'Open audit view'}
            </Button>
          </form>
        </AdminPanel>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <AdminMetric label="Total messages" value={stats?.totalMessages ?? 0} detail="Platform-wide messages" />
            <AdminMetric label="Sent / pending" value={stats?.sentMessages ?? 0} detail="Awaiting read receipt" />
            <AdminMetric label="Read messages" value={stats?.readMessages ?? 0} detail="Confirmed delivered & read" />
            <AdminMetric label="Keyword alerts" value={flaggedCount} detail="Matches active risk rules" />
          </div>

          <AdminPanel
            title="Audited messages"
            description={`Audit log reason: "${unlockedReason}"`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6D7E]" />
                  <Input
                    placeholder="Search content, sender, chat…"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="h-9 pl-9 text-xs"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={onlyFlagged ? 'default' : 'outline'}
                  onClick={() => setOnlyFlagged(v => !v)}
                >
                  <ShieldAlert className="mr-1.5 h-3.5 w-3.5" />
                  Flagged only ({flaggedCount})
                </Button>
                <Button type="button" size="icon" variant="outline" onClick={() => void loadMessages(unlockedReason)} disabled={loading} aria-label="Refresh messages">
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                </Button>
              </div>
            }
          >
            {loadError ? (
              <AdminState kind="error" title="Could not load messages" description={loadError} />
            ) : filteredMessages.length === 0 ? (
              <AdminState title="No messages match" description={onlyFlagged ? 'No messages triggered active keyword alerts.' : 'Try another search query.'} />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Sender</TableHead>
                      <TableHead>Conversation</TableHead>
                      <TableHead>Message</TableHead>
                      <TableHead>Alerts</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredMessages.map(message => (
                      <TableRow key={message.id}>
                        <TableCell className="font-medium">{message.senderName}</TableCell>
                        <TableCell className="max-w-[140px] truncate text-xs text-[#66798D]">{message.chatId}</TableCell>
                        <TableCell className="max-w-xs truncate text-xs">{message.content}</TableCell>
                        <TableCell>
                          {(message.flaggedKeywords?.length ?? 0) > 0 ? (
                            <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">
                              <AlertTriangle className="mr-1 h-3 w-3" />
                              {message.flaggedKeywords!.slice(0, 2).join(', ')}
                            </Badge>
                          ) : (
                            <span className="text-xs text-[#5E6D7E]">Clean</span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-[#66798D]">{new Date(message.timestamp).toLocaleString()}</TableCell>
                        <TableCell>
                          <Badge variant={message.status === 'read' ? 'default' : message.status === 'delivered' ? 'secondary' : 'outline'}>
                            {message.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button type="button" size="icon" variant="ghost" aria-label="Remove message" onClick={() => void handleDeleteMessage(message.id)}>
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
        </>
      )}
    </AdminPage>
  );
};

export default AdminMessages;
