import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getDepartmentForRole,
  getEffectiveStaffTier,
  canTakeOverCase,
  canPubliclyActOnOwnedCase,
  hasOptimisticConflict,
  evaluateTicketSla,
  canRequestApprovalAction,
  evaluateApprovalDecision,
  canPublishLegalPolicy,
  extractMentionTokens,
  sanitizeColleagueCard,
  canAccessCaseEntity,
  canViewSubject360,
  canViewGovernanceAudit,
  pickAutoAssignCandidate,
  SUPPORT_CANNED_MACROS,
  buildAuditDiff,
  isStaffOnLeave,
} from '../adminWorkflowPolicy.ts';

test('getDepartmentForRole maps staff roles to their departments', () => {
  assert.equal(getDepartmentForRole('superadmin').id, 'executive');
  assert.equal(getDepartmentForRole('support').id, 'customer_experience');
  assert.equal(getDepartmentForRole('operations').id, 'operations');
  assert.equal(getDepartmentForRole('moderator').id, 'trust_safety');
  assert.equal(getDepartmentForRole('fraud_analyst').id, 'trust_safety');
  assert.equal(getDepartmentForRole('catalog_manager').id, 'catalog');
  assert.equal(getDepartmentForRole('marketing').id, 'marketing');
  assert.equal(getDepartmentForRole('compliance').id, 'compliance');
  assert.equal(getDepartmentForRole('it').id, 'it');
});

test('getEffectiveStaffTier locks superadmin to 3, respects valid explicit tier, and uses role defaults', () => {
  assert.equal(getEffectiveStaffTier('superadmin', 1), 3);
  assert.equal(getEffectiveStaffTier('superadmin'), 3);
  assert.equal(getEffectiveStaffTier('support', 2), 2);
  assert.equal(getEffectiveStaffTier('support', 3), 3);
  assert.equal(getEffectiveStaffTier('support', 9), 1);
  assert.equal(getEffectiveStaffTier('operations'), 2);
  assert.equal(getEffectiveStaffTier('compliance'), 2);
  assert.equal(getEffectiveStaffTier('fraud_analyst'), 2);
  assert.equal(getEffectiveStaffTier('moderator'), 1);
  assert.equal(getEffectiveStaffTier('it'), 1);
});

test('canTakeOverCase enforces authority tier, department scope, and self-takeover prevention', () => {
  // Superadmin can take over anyone else's case
  assert.equal(
    canTakeOverCase({
      actorId: 'sa-1',
      actorRole: 'superadmin',
      actorTier: 3,
      ownerId: 'mod-1',
      ownerRole: 'moderator',
      ownerTier: 1,
    }),
    true
  );

  // Cannot take over own case
  assert.equal(
    canTakeOverCase({
      actorId: 'sa-1',
      actorRole: 'superadmin',
      actorTier: 3,
      ownerId: 'sa-1',
      ownerRole: 'superadmin',
      ownerTier: 3,
    }),
    false
  );

  // Tier 2 lead in same department can take over peer/subordinate
  assert.equal(
    canTakeOverCase({
      actorId: 'fraud-1',
      actorRole: 'fraud_analyst',
      actorTier: 2,
      ownerId: 'mod-1',
      ownerRole: 'moderator',
      ownerTier: 1,
    }),
    true
  );

  // Tier 1 cannot take over even in same department
  assert.equal(
    canTakeOverCase({
      actorId: 'mod-2',
      actorRole: 'moderator',
      actorTier: 1,
      ownerId: 'mod-1',
      ownerRole: 'moderator',
      ownerTier: 1,
    }),
    false
  );

  // Cross-department equal Tier 2 denied
  assert.equal(
    canTakeOverCase({
      actorId: 'ops-1',
      actorRole: 'operations',
      actorTier: 2,
      ownerId: 'comp-1',
      ownerRole: 'compliance',
      ownerTier: 2,
    }),
    false
  );
});

test('canPubliclyActOnOwnedCase blocks non-owners unless unassigned or explicitly bypassed', () => {
  assert.equal(
    canPubliclyActOnOwnedCase({ actorId: 'a', actorRole: 'support' }).allowed,
    true
  );
  assert.equal(
    canPubliclyActOnOwnedCase({ actorId: 'a', actorRole: 'support', ownerId: 'a' }).allowed,
    true
  );
  const blocked = canPubliclyActOnOwnedCase({ actorId: 'b', actorRole: 'support', ownerId: 'a' });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.reason);
  assert.equal(
    canPubliclyActOnOwnedCase({
      actorId: 'sa',
      actorRole: 'superadmin',
      ownerId: 'a',
      allowSuperadminBypass: true,
    }).allowed,
    true
  );
});

test('hasOptimisticConflict detects stale timestamps accurately', () => {
  assert.equal(
    hasOptimisticConflict('2026-01-01T10:00:00.000Z', '2026-01-01T10:05:00.000Z'),
    true
  );
  assert.equal(
    hasOptimisticConflict('2026-01-01T10:05:00.000Z', '2026-01-01T10:05:00.000Z'),
    false
  );
  assert.equal(
    hasOptimisticConflict('2026-01-01T10:10:00.000Z', '2026-01-01T10:05:00.000Z'),
    false
  );
  assert.equal(hasOptimisticConflict('', '2026-01-01T10:05:00.000Z'), false);
  assert.equal(hasOptimisticConflict(undefined, '2026-01-01T10:05:00.000Z'), false);
});

test('evaluateTicketSla handles urgent/high targets, waiting_user pause, resolved, and resolution phase', () => {
  const baseMs = Date.parse('2026-01-01T00:00:00.000Z');
  const createdAt = new Date(baseMs).toISOString();

  // Urgent: 1h first response, 4h resolution
  const urgentBreach = evaluateTicketSla({
    createdAt,
    priority: 'urgent',
    status: 'open',
    nowMs: baseMs + 1.5 * 3_600_000,
  });
  assert.equal(urgentBreach.firstResponseHoursTarget, 1);
  assert.equal(urgentBreach.resolutionHoursTarget, 4);
  assert.equal(urgentBreach.state, 'breached');

  // After firstResponseAt is recorded, target switches to resolution hours (4h)
  const urgentResolving = evaluateTicketSla({
    createdAt,
    priority: 'urgent',
    status: 'in_progress',
    firstResponseAt: new Date(baseMs + 0.5 * 3_600_000).toISOString(),
    nowMs: baseMs + 1.5 * 3_600_000,
  });
  assert.equal(urgentResolving.state, 'ok');

  // High: 4h first response, 24h resolution -> 3.2h is 80% >= 75% at_risk
  const highAtRisk = evaluateTicketSla({
    createdAt,
    priority: 'high',
    status: 'open',
    nowMs: baseMs + 3.2 * 3_600_000,
  });
  assert.equal(highAtRisk.firstResponseHoursTarget, 4);
  assert.equal(highAtRisk.resolutionHoursTarget, 24);
  assert.equal(highAtRisk.state, 'at_risk');

  // waiting_user pauses SLA
  const paused = evaluateTicketSla({
    createdAt,
    priority: 'urgent',
    status: 'waiting_user',
    nowMs: baseMs + 48 * 3_600_000,
  });
  assert.equal(paused.state, 'paused');

  // resolved returns met
  const met = evaluateTicketSla({
    createdAt,
    priority: 'high',
    status: 'resolved',
    nowMs: baseMs + 48 * 3_600_000,
  });
  assert.equal(met.state, 'met');
});

test('canRequestApprovalAction enforces requester role allowlist', () => {
  assert.equal(canRequestApprovalAction('it', 'permanent_ban'), false);
  assert.equal(canRequestApprovalAction('it', 'gdpr_erasure'), false);
  assert.equal(canRequestApprovalAction('moderator', 'permanent_ban'), true);
  assert.equal(canRequestApprovalAction('compliance', 'gdpr_erasure'), true);
  assert.equal(canRequestApprovalAction('marketing', 'mass_outreach'), true);
  assert.equal(canRequestApprovalAction('support', 'mass_outreach'), false);
});

test('evaluateApprovalDecision blocks non-superadmin self-approval and requires break-glass justification for superadmin', () => {
  // Different reviewer is allowed without break-glass
  const peer = evaluateApprovalDecision({
    actionType: 'permanent_ban',
    requestedBy: 'mod-1',
    actorId: 'comp-1',
    actorRole: 'compliance',
  });
  assert.deepEqual(peer, { allowed: true, isBreakGlass: false });

  // Non-superadmin self-approval is 403
  const nonSuper = evaluateApprovalDecision({
    actionType: 'permanent_ban',
    requestedBy: 'comp-1',
    actorId: 'comp-1',
    actorRole: 'compliance',
    breakGlass: true,
    note: 'Trying to approve my own action with a long enough note.',
  });
  assert.equal(nonSuper.allowed, false);
  assert.equal(nonSuper.status, 403);

  // Superadmin silent self-approval is 409
  const silentSuper = evaluateApprovalDecision({
    actionType: 'permanent_ban',
    requestedBy: 'sa-1',
    actorId: 'sa-1',
    actorRole: 'superadmin',
  });
  assert.equal(silentSuper.allowed, false);
  assert.equal(silentSuper.status, 409);

  // Superadmin with short note still 409
  const shortNote = evaluateApprovalDecision({
    actionType: 'permanent_ban',
    requestedBy: 'sa-1',
    actorId: 'sa-1',
    actorRole: 'superadmin',
    breakGlass: true,
    note: 'Too short',
  });
  assert.equal(shortNote.allowed, false);
  assert.equal(shortNote.status, 409);

  // Superadmin with breakGlass + 20+ char justification allowed
  const breakGlass = evaluateApprovalDecision({
    actionType: 'permanent_ban',
    requestedBy: 'sa-1',
    actorId: 'sa-1',
    actorRole: 'superadmin',
    breakGlass: true,
    note: 'Emergency incident response with no secondary reviewer available.',
  });
  assert.deepEqual(breakGlass, { allowed: true, isBreakGlass: true });
});

test('canPublishLegalPolicy only permits superadmin and compliance', () => {
  assert.equal(canPublishLegalPolicy('superadmin'), true);
  assert.equal(canPublishLegalPolicy('compliance'), true);
  assert.equal(canPublishLegalPolicy('catalog_manager'), false);
  assert.equal(canPublishLegalPolicy('marketing'), false);
  assert.equal(canPublishLegalPolicy('operations'), false);
});

test('extractMentionTokens parses, lowercases, and deduplicates @mentions', () => {
  assert.deepEqual(
    extractMentionTokens('Looping in @Alice, @bob.smith and @alice for review.'),
    ['alice', 'bob.smith']
  );
  assert.deepEqual(extractMentionTokens('No mentions here'), []);
});

test('sanitizeColleagueCard strips PII and keeps department, tier, availability, and workload', () => {
  const card = sanitizeColleagueCard(
    {
      id: 'staff-1',
      name: 'Ada Lovelace',
      email: 'ada@private.example',
      phone: '+15550001111',
      passwordHash: 'secret-hash',
      staffRole: 'fraud_analyst',
      staffTier: 2,
      staffTitle: 'Lead Analyst',
      availabilityStatus: 'busy',
    },
    4
  );

  assert.equal('email' in card, false);
  assert.equal('phone' in card, false);
  assert.equal('passwordHash' in card, false);
  assert.deepEqual(card, {
    id: 'staff-1',
    name: 'Ada Lovelace',
    staffRole: 'fraud_analyst',
    staffTier: 2,
    department: 'trust_safety',
    departmentLabel: 'Trust & Safety',
    staffTitle: 'Lead Analyst',
    availability: 'busy',
    openWorkload: 4,
  });
});

test('canAccessCaseEntity enforces per-entity permissions with owner, handover, and escalation exceptions', () => {
  assert.equal(canAccessCaseEntity('it', 'gdpr'), false);
  assert.equal(canAccessCaseEntity('marketing', 'dispute'), false);
  assert.equal(canAccessCaseEntity('marketing', 'listing'), false);
  assert.equal(canAccessCaseEntity('support', 'gdpr'), false);
  assert.equal(canAccessCaseEntity('support', 'ticket'), true);
  assert.equal(canAccessCaseEntity('moderator', 'listing'), true);
  assert.equal(canAccessCaseEntity('moderator', 'report'), true);
  assert.equal(canAccessCaseEntity('moderator', 'verification'), true);
  assert.equal(canAccessCaseEntity('compliance', 'gdpr'), true);
  assert.equal(canAccessCaseEntity('superadmin', 'gdpr'), true);

  // Narrow role can access a cross-dept case when explicitly assigned, targeted by handover, or escalated to scope
  assert.equal(canAccessCaseEntity('it', 'ticket', { isOwner: true }), true);
  assert.equal(canAccessCaseEntity('it', 'ticket', { hasTargetedHandover: true }), true);
  assert.equal(canAccessCaseEntity('it', 'ticket', { isEscalatedToScope: true }), true);
});

test('canViewSubject360 and canViewGovernanceAudit enforce role boundaries', () => {
  assert.equal(canViewSubject360('it'), false);
  assert.equal(canViewSubject360('marketing'), false);
  assert.equal(canViewSubject360('support'), true);
  assert.equal(canViewSubject360('compliance'), true);
  assert.equal(canViewSubject360('superadmin'), true);

  assert.equal(canViewGovernanceAudit('superadmin'), true);
  assert.equal(canViewGovernanceAudit('compliance'), true);
  assert.equal(canViewGovernanceAudit('it'), true);
  assert.equal(canViewGovernanceAudit('fraud_analyst'), true);
  assert.equal(canViewGovernanceAudit('support'), false);
  assert.equal(canViewGovernanceAudit('marketing'), false);
  assert.equal(canViewGovernanceAudit('moderator'), false);
});

test('pickAutoAssignCandidate skips non-online staff and chooses least-loaded match', () => {
  const candidates = [
    { id: 's1', name: 'Ava', staffRole: 'support', staffTier: 1, department: 'customer_experience', availability: 'busy' },
    { id: 's2', name: 'Ben', staffRole: 'support', staffTier: 1, department: 'customer_experience', availability: 'online' },
    { id: 's3', name: 'Cam', staffRole: 'support', staffTier: 1, department: 'customer_experience', availability: 'online' },
    { id: 'it1', name: 'Dev', staffRole: 'it', staffTier: 1, department: 'it', availability: 'off_shift' },
  ];
  const load = new Map([['s1', 0], ['s2', 5], ['s3', 2], ['it1', 0]]);

  // Prefers least-loaded online candidate in matching dept (skips busy Ava even with load 0)
  assert.equal(pickAutoAssignCandidate(candidates, load, 'customer_experience')?.id, 's3');

  // Returns null when no one online in preferred dept and fallback disabled
  assert.equal(pickAutoAssignCandidate(candidates, load, 'it'), null);

  // Uses fallback pool when allowed
  assert.equal(
    pickAutoAssignCandidate(candidates, load, 'it', { allowFallbackDepartment: true, fallbackRole: 'support' })?.id,
    's3'
  );
});

test('SUPPORT_CANNED_MACROS defines unique valid reply templates', () => {
  assert.ok(SUPPORT_CANNED_MACROS.length >= 4);
  const ids = new Set(SUPPORT_CANNED_MACROS.map(m => m.id));
  assert.equal(ids.size, SUPPORT_CANNED_MACROS.length);
  for (const macro of SUPPORT_CANNED_MACROS) {
    assert.ok(macro.title.trim().length > 0);
    assert.ok(macro.body.trim().length > 10);
    if (macro.nextStatus) {
      assert.ok(['in_progress', 'waiting_user', 'resolved'].includes(macro.nextStatus));
    }
  }
});

test('canTakeOverCase blocks cross-department Tier-2 leads from taking over Tier-1 cases', () => {
  assert.equal(
    canTakeOverCase({
      actorId: 'ops-1',
      actorRole: 'operations',
      actorTier: 2,
      ownerId: 'mod-1',
      ownerRole: 'moderator',
      ownerTier: 1,
    }),
    false
  );
  // Tier-3 director retains cross-department authority over lower tiers
  assert.equal(
    canTakeOverCase({
      actorId: 'dir-1',
      actorRole: 'operations',
      actorTier: 3,
      ownerId: 'mod-1',
      ownerRole: 'moderator',
      ownerTier: 1,
    }),
    true
  );
});

test('buildAuditDiff reports changed fields with before and after values', () => {
  const diff = buildAuditDiff(
    { role: 'support', tier: 1, mfa: false, same: 'ok' },
    { role: 'operations', tier: 2, mfa: true, same: 'ok' }
  );
  assert.deepEqual(diff, [
    { field: 'role', before: 'support', after: 'operations' },
    { field: 'tier', before: 1, after: 2 },
    { field: 'mfa', before: false, after: true },
  ]);
});

test('isStaffOnLeave evaluates scheduled leave windows accurately', () => {
  const now = new Date('2026-06-15T12:00:00.000Z');
  assert.equal(isStaffOnLeave({}, now), false);
  assert.equal(isStaffOnLeave({ leaveStart: '2026-06-10T00:00:00.000Z', leaveEnd: '2026-06-20T00:00:00.000Z' }, now), true);
  assert.equal(isStaffOnLeave({ leaveStart: '2026-06-16T00:00:00.000Z', leaveEnd: '2026-06-20T00:00:00.000Z' }, now), false);
  assert.equal(isStaffOnLeave({ leaveStart: '2026-06-01T00:00:00.000Z', leaveEnd: '2026-06-14T23:59:59.000Z' }, now), false);
});

