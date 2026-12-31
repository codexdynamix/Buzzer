
export interface SupportTicket {
  ticketId: string;
  userId?: string;
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  category: 'general' | 'technical' | 'billing' | 'report' | 'complaint' | 'feature_request';
  createdAt: Date;
  updatedAt: Date;
  assignedTo?: string;
  assignedToOtherStaff?: boolean;
  resolution?: string;
  userWarned?: boolean;
  csatRating?: number;
  responses?: TicketResponse[];
}

export interface TicketResponse {
  ticketId: string;
  responseId: string;
  responderId?: string;
  message: string;
  createdAt: Date;
  isAdminResponse: boolean;
  isInternal?: boolean;
}

export interface UserWarning {
  userId: string;
  ticketId: string;
  reason: string;
  warningLevel: 'low' | 'medium' | 'high';
  createdAt: Date;
  expiresAt?: Date;
  acknowledgedAt?: Date;
}
