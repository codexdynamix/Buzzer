export interface TicketSlaInfo {
  state: 'ok' | 'at_risk' | 'breached' | 'paused' | 'met';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  ageHours: number;
  firstResponseHoursTarget: number;
  resolutionHoursTarget: number;
  firstResponseDueAt: string;
  resolutionDueAt: string;
  percentElapsed: number;
  label: string;
}

export interface SupportTicket {
  ticketId: string;
  userId?: string;
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'waiting_user' | 'escalated' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  category: 'general' | 'technical' | 'billing' | 'report' | 'complaint' | 'feature_request';
  createdAt: Date;
  updatedAt: Date;
  firstResponseAt?: Date | string;
  assignedTo?: string;
  assignedToOtherStaff?: boolean;
  ownerName?: string;
  ownerRole?: string;
  ownerDepartment?: string;
  ownerAvailability?: 'online' | 'busy' | 'away' | 'off_shift';
  escalatedToDepartment?: string;
  escalatedMinTier?: number;
  escalationReason?: string;
  pendingHandoverId?: string;
  sla?: TicketSlaInfo;
  version?: string;
  resolution?: string;
  userWarned?: boolean;
  csatRating?: number;
  responses?: TicketResponse[];
}

export interface TicketResponse {
  ticketId: string;
  responseId: string;
  responderId?: string;
  responderName?: string;
  responderRole?: string;
  responderDepartment?: string;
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
