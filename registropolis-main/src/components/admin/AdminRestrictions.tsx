
import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { userManagementService } from '@/services/admin';
import { toast } from 'sonner';
import { UserRestriction } from '@/types/adminTypes';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { RefreshCw, Search, Ban, UserX, Clock, Check, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';

import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { AdminLoading, AdminPage } from './AdminPage';

const restrictionSchema = z.object({
  userId: z.string().min(1, { message: "User ID is required" }),
  type: z.enum(["ban", "suspend", "restrict"], {
    message: "Type of restriction is required"
  }),
  reason: z.string().min(10, { message: "Reason must be at least 10 characters" }),
  endDate: z.string().optional(),
}).superRefine((values, context) => {
  if (values.type === 'ban') return;
  if (!values.endDate) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endDate'],
      message: 'An end date is required for temporary restrictions',
    });
    return;
  }
  const endDate = new Date(values.endDate);
  if (Number.isNaN(endDate.getTime()) || endDate <= new Date()) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endDate'],
      message: 'End date must be in the future',
    });
  }
});

type RestrictionFormValues = z.infer<typeof restrictionSchema>;

const AdminRestrictions: React.FC = () => {
  const [restrictions, setRestrictions] = useState<UserRestriction[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dialogOpen, setDialogOpen] = useState<boolean>(false);
  const [appealNotes, setAppealNotes] = useState<Record<string, string>>({});
  const [liftTarget, setLiftTarget] = useState<UserRestriction | null>(null);
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const form = useForm<RestrictionFormValues>({
    resolver: zodResolver(restrictionSchema),
    defaultValues: {
      userId: '',
      type: 'suspend',
      reason: '',
      endDate: undefined,
    },
  });

  const fetchRestrictions = async () => {
    try {
      setIsLoading(true);
      const userRestrictions = await userManagementService.getUserRestrictions();
      setRestrictions(userRestrictions);
    } catch (error) {
      toast.error('Failed to fetch user restrictions');
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRestrictions();
  }, []);

  useEffect(() => {
    const userId = searchParams.get('user');
    if (!userId) return;
    form.setValue('userId', userId);
    setDialogOpen(true);
  }, [form, searchParams]);

  const handleDialogOpenChange = (open: boolean) => {
    setDialogOpen(open);
    if (!open && searchParams.has('user')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('user');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const confirmLiftRestriction = async () => {
    if (!liftTarget) return;
    try {
      await userManagementService.liftRestriction(liftTarget.id);
      toast.success('Restriction lifted');
      setLiftTarget(null);
      await fetchRestrictions();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to lift restriction');
      console.error(error);
    }
  };

  const reviewAppeal = async (restriction: UserRestriction, decision: 'granted' | 'denied') => {
    const decisionNote = appealNotes[restriction.id]?.trim() ?? '';
    if (decisionNote.length < 10) {
      toast.error('Add a review note of at least 10 characters');
      return;
    }
    try {
      await userManagementService.reviewRestrictionAppeal(restriction.id, decision, decisionNote);
      toast.success(decision === 'granted' ? 'Appeal granted; restriction lifted' : 'Appeal denied');
      setAppealNotes(current => {
        const next = { ...current };
        delete next[restriction.id];
        return next;
      });
      await fetchRestrictions();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not record the appeal decision');
    }
  };

  const onSubmit = async (values: RestrictionFormValues) => {
    try {
      const restriction = {
        type: values.type,
        reason: values.reason,
        startDate: new Date(),
        ...(values.endDate ? { endDate: new Date(values.endDate) } : {}),
        createdBy: user?.id || 'admin',
      };

      await userManagementService.restrictUser(values.userId, restriction);
      toast.success('User restricted successfully');
      setDialogOpen(false);
      form.reset();
      await fetchRestrictions();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to restrict user');
      console.error(error);
    }
  };

  const getRestrictionColor = (type: string) => {
    switch (type) {
      case 'ban': return 'border-red-200 bg-red-50 text-red-700';
      case 'suspend': return 'border-amber-200 bg-amber-50 text-amber-800';
      case 'restrict': return 'border-[#DCE9E6] bg-[#EFF6F4] text-[#34776F]';
      default: return 'border-[#E1E7ED] bg-[#F1F3F6] text-[#66798D]';
    }
  };

  const getRestrictionIcon = (type: string) => {
    switch (type) {
      case 'ban': return <Ban className="h-3 w-3 mr-1" />;
      case 'suspend': return <Clock className="h-3 w-3 mr-1" />;
      case 'restrict': return <UserX className="h-3 w-3 mr-1" />;
      default: return null;
    }
  };

  const filteredRestrictions = restrictions.filter(restriction =>
    restriction.userId.toLowerCase().includes(searchQuery.toLowerCase()) ||
    restriction.type.toLowerCase().includes(searchQuery.toLowerCase()) ||
    restriction.reason.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const pendingAppeals = filteredRestrictions.filter(restriction => restriction.appeal?.status === 'pending');

  if (isLoading) {
    return <AdminPage eyebrow="Trust & safety" title="Account restrictions"><AdminLoading label="Loading restrictions" /></AdminPage>;
  }

  return (
    <AdminPage
      eyebrow="Trust & safety"
      title="Account restrictions"
      description="Review and manage current bans, suspensions, and feature restrictions."
    >
      <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8EE] bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search restrictions..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-full pl-8 text-xs sm:w-64"
            />
          </div>
          
          <Button onClick={fetchRestrictions} variant="outline" size="icon" title="Refresh">
            <RefreshCw className="h-4 w-4" />
          </Button>
          
          <Dialog open={dialogOpen} onOpenChange={handleDialogOpenChange}>
            <DialogTrigger asChild>
              <Button>
                <Ban className="h-4 w-4 mr-2" />
                <span>New Restriction</span>
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Restrict User</DialogTitle>
                <DialogDescription>
                  Apply restrictions to a user. Fill in the details below.
                </DialogDescription>
              </DialogHeader>
              
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-4">
                  <FormField
                    control={form.control}
                    name="userId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>User ID</FormLabel>
                        <FormControl>
                          <Input placeholder="Enter user ID" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={form.control}
                    name="type"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Restriction Type</FormLabel>
                        <Select 
                          onValueChange={field.onChange} 
                          defaultValue={field.value}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select type of restriction" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="ban">Ban (Permanent)</SelectItem>
                            <SelectItem value="suspend">Suspend (Temporary)</SelectItem>
                            <SelectItem value="restrict">Restrict Features</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={form.control}
                    name="reason"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Reason</FormLabel>
                        <FormControl>
                          <Textarea 
                            placeholder="Provide a reason for this restriction" 
                            className="min-h-[100px]"
                            {...field} 
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  {form.watch('type') !== 'ban' && (
                    <FormField
                      control={form.control}
                      name="endDate"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>End Date</FormLabel>
                          <FormControl>
                            <Input 
                              type="datetime-local" 
                              {...field} 
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                  
                  <DialogFooter className="mt-6">
                    <Button variant="outline" type="button" onClick={() => setDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button type="submit">Apply Restriction</Button>
                  </DialogFooter>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {pendingAppeals.length > 0 && (
        <Card className="overflow-hidden border-[#E8D9B6]">
          <CardHeader className="border-b border-[#F0E7D5] pb-3">
            <CardTitle>Appeals awaiting review ({pendingAppeals.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-4">
            {pendingAppeals.map(restriction => (
              <article key={restriction.id} className="space-y-3 rounded-lg border border-[#E8EDF2] p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#34475A]">{restriction.userName || restriction.userId} · {restriction.type}</p>
                  <span className="text-[11px] text-[#778596]">
                    Submitted {new Date(restriction.appeal!.submittedAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-xs text-[#66798D]">Original decision: {restriction.reason}</p>
                <div className="rounded-md bg-[#F8FAFB] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#778596]">User explanation</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-[#34475A]">{restriction.appeal!.reason}</p>
                </div>
                <label className="block space-y-1 text-xs font-medium text-[#526273]">
                  Decision note (required)
                  <Textarea
                    value={appealNotes[restriction.id] ?? ''}
                    onChange={event => setAppealNotes(current => ({ ...current, [restriction.id]: event.target.value }))}
                    maxLength={1000}
                    rows={2}
                    placeholder="Explain the outcome and any next steps"
                  />
                </label>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" disabled={(appealNotes[restriction.id]?.trim().length ?? 0) < 10} onClick={() => void reviewAppeal(restriction, 'denied')}>
                    <X className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Deny appeal
                  </Button>
                  <Button type="button" disabled={(appealNotes[restriction.id]?.trim().length ?? 0) < 10} onClick={() => void reviewAppeal(restriction, 'granted')}>
                    <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Grant and lift restriction
                  </Button>
                </div>
              </article>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[#E8EDF2] pb-3">
          <CardTitle>Active Restrictions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User ID</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Start Date</TableHead>
                  <TableHead>End Date</TableHead>
                  <TableHead>Created By</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRestrictions.length > 0 ? (
                  filteredRestrictions.map((restriction) => (
                    <TableRow key={restriction.id}>
                      <TableCell className="font-medium">
                        {restriction.userId}
                      </TableCell>
                      <TableCell>{restriction.userName || 'Deleted user'}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={getRestrictionColor(restriction.type)}>
                          {getRestrictionIcon(restriction.type)}
                          {restriction.type.charAt(0).toUpperCase() + restriction.type.slice(1)}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate">
                        {restriction.reason}
                      </TableCell>
                      <TableCell>
                        {new Date(restriction.startDate).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        {restriction.endDate 
                          ? new Date(restriction.endDate).toLocaleDateString()
                          : <Badge variant="outline">Permanent</Badge>
                        }
                      </TableCell>
                      <TableCell>
                        {restriction.createdBy}
                      </TableCell>
                      <TableCell>
                        <Button variant="outline" size="sm" onClick={() => setLiftTarget(restriction)}>
                          Lift
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8">
                      {searchQuery ? 'No matching restrictions found' : 'No active restrictions'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={Boolean(liftTarget)} onOpenChange={open => !open && setLiftTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Lift account restriction?</AlertDialogTitle>
            <AlertDialogDescription>
              This will immediately lift the <strong>{liftTarget?.type}</strong> for <strong>{liftTarget?.userName || liftTarget?.userId}</strong> and restore their access.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmLiftRestriction()}>Lift restriction</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminPage>
  );
};

export default AdminRestrictions;
