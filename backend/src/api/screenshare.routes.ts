import { Router, Request, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { ScreenShareService } from '../services/screenshare.service';
import { ConsentService } from '../services/consent.service';
import { AuditService } from '../services/audit.service';
import { PrivacyService } from '../services/privacy.service';
import { z } from 'zod';

const router = Router();
const screenShareService = ScreenShareService.getInstance();
const consentService = ConsentService.getInstance();
const auditService = AuditService.getInstance();
const privacyService = PrivacyService.getInstance();

// Request schemas
const createSessionSchema = z.object({
  targetUserId: z.string().min(1),
  reason: z.string().min(1),
  duration: z.number().positive().optional(),
  scheduledFor: z.coerce.date().optional(),
  quality: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  frameRate: z.number().positive().max(60).optional(),
  includeAudio: z.boolean().optional(),
  recording: z.boolean().optional(),
  metadata: z.record(z.any()).optional(),
});

const startSessionSchema = z.object({
  quality: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  frameRate: z.number().positive().max(60).optional(),
  includeAudio: z.boolean().optional(),
  recording: z.boolean().optional(),
});

const updateMetricsSchema = z.object({
  bandwidth: z.number().nonnegative(),
  latency: z.number().nonnegative(),
  frameRate: z.number().nonnegative(),
  quality: z.number().min(0).max(100),
  issues: z.array(z.string()).optional(),
});

const responseSchema = z.object({
  consent: z.enum(['GRANTED', 'DENIED', 'CONDITIONAL', 'DEFERRED']),
  conditions: z.array(z.string()).optional(),
  deferUntil: z.coerce.date().optional(),
  message: z.string().optional(),
});

/**
 * POST /screenshare/sessions/request
 * Request a new screen sharing session
 */
router.post('/sessions/request', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { targetUserId, reason, duration, scheduledFor, quality, frameRate, includeAudio, recording, metadata } = createSessionSchema.parse(req.body);
    const requesterId = req.user!.userId;

    // Validate user exists and is active
    if (targetUserId === requesterId) {
      return res.status(400).json({ error: 'Cannot request screen sharing with yourself' });
    }

    // Check privacy compliance
    const privacyCheck = await privacyService.validateDataAccess(
      requesterId,
      targetUserId,
      ['SCREEN_SHARE', 'LIVE_VIDEO', 'AUDIO'],
      req.user!.role
    );

    if (!privacyCheck.allowed) {
      await auditService.logEvent({
        userId: requesterId,
        action: 'SCREEN_SHARE_REQUEST_DENIED',
        targetUserId,
        details: {
          reason: 'Privacy compliance check failed',
          reasons: privacyCheck.reasons,
          requiredConsents: privacyCheck.requiredConsents,
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'PRIVACY',
        severity: 'MEDIUM',
        outcome: 'FAILURE',
      });

      return res.status(403).json({
        error: 'Access denied due to privacy policy',
        details: privacyCheck.reasons,
        requiredConsents: privacyCheck.requiredConsents,
      });
    }

    // Create consent request
    const requestId = await consentService.createConsentRequest({
      requesterId,
      targetUserId,
      type: 'SCREEN_SHARE',
      reason,
      duration: duration ? duration * 60 * 1000 : undefined, // Convert minutes to milliseconds
      scheduledFor,
      metadata: {
        quality,
        frameRate,
        includeAudio,
        recording,
        ...metadata,
      },
    });

    // Create session record
    const session = await screenShareService.createSession({
      requestId,
      requesterId,
      targetUserId,
      status: 'REQUESTED',
      scheduledFor,
      duration: duration ? duration * 60 * 1000 : undefined,
      quality,
      frameRate,
      includeAudio,
      recording,
      metadata,
    });

    // Log audit event
    await auditService.logEvent({
      userId: requesterId,
      action: 'SCREEN_SHARE_REQUESTED',
      targetUserId,
      details: {
        sessionId: session.id,
        requestId,
        reason,
        duration,
        quality,
        frameRate,
        includeAudio,
        recording,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      category: 'SCREEN_SHARE',
      severity: 'MEDIUM',
      outcome: 'SUCCESS',
    });

    res.status(201).json({
      success: true,
      data: {
        sessionId: session.id,
        requestId,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 5 * 60 * 1000), // 5 minutes
      },
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request data', details: error.errors });
    }

    console.error('Error creating screen share request:', error);
    res.status(500).json({ error: 'Failed to create screen share request' });
  }
});

/**
 * POST /screenshare/sessions/:sessionId/start
 * Start a screen sharing session
 */
router.post('/sessions/:sessionId/start', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { sessionId } = req.params;
    const { quality, frameRate, includeAudio, recording } = startSessionSchema.parse(req.body);
    const userId = req.user!.userId;

    // Get session
    const session = await screenShareService.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Check permissions
    const hasAccess = await screenShareService.hasSessionAccess(userId, sessionId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied to this session' });
    }

    // Check if session is approved
    if (session.status !== 'APPROVED') {
      return res.status(400).json({ error: 'Session must be approved before starting' });
    }

    // Start session
    const updatedSession = await screenShareService.startSession(sessionId, {
      quality,
      frameRate,
      includeAudio,
      recording,
      startedBy: userId,
    });

    // Log audit event
    await auditService.logEvent({
      userId,
      action: 'SCREEN_SHARE_STARTED',
      targetUserId: session.requesterId === userId ? session.targetUserId : session.requesterId,
      details: {
        sessionId,
        quality: updatedSession.quality,
        frameRate: updatedSession.frameRate,
        includeAudio: updatedSession.includeAudio,
        recording: updatedSession.recording,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      category: 'SCREEN_SHARE',
      severity: 'HIGH',
      outcome: 'SUCCESS',
    });

    res.json({
      success: true,
      data: {
        session: updatedSession,
      },
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request data', details: error.errors });
    }

    console.error('Error starting screen share session:', error);
    res.status(500).json({ error: 'Failed to start screen share session' });
  }
});

/**
 * POST /screenshare/sessions/:sessionId/stop
 * Stop a screen sharing session
 */
router.post('/sessions/:sessionId/stop', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { sessionId } = req.params;
    const { reason } = req.body;
    const userId = req.user!.userId;

    // Get session
    const session = await screenShareService.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Check permissions
    const hasAccess = await screenShareService.hasSessionAccess(userId, sessionId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied to this session' });
    }

    // Stop session
    const updatedSession = await screenShareService.stopSession(sessionId, {
      stoppedBy: userId,
      reason: reason || 'User stopped',
    });

    // Log audit event
    await auditService.logEvent({
      userId,
      action: 'SCREEN_SHARE_STOPPED',
      targetUserId: session.requesterId === userId ? session.targetUserId : session.requesterId,
      details: {
        sessionId,
        reason: reason || 'User stopped',
        duration: updatedSession.duration,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      category: 'SCREEN_SHARE',
      severity: 'MEDIUM',
      outcome: 'SUCCESS',
    });

    res.json({
      success: true,
      data: {
        session: updatedSession,
      },
    });

  } catch (error) {
    console.error('Error stopping screen share session:', error);
    res.status(500).json({ error: 'Failed to stop screen share session' });
  }
});

/**
 * POST /screenshare/sessions/:sessionId/metrics
 * Update session metrics
 */
router.post('/sessions/:sessionId/metrics', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { sessionId } = req.params;
    const { bandwidth, latency, frameRate, quality, issues } = updateMetricsSchema.parse(req.body);
    const userId = req.user!.userId;

    // Get session
    const session = await screenShareService.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Check permissions
    const hasAccess = await screenShareService.hasSessionAccess(userId, sessionId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Access denied to this session' });
    }

    // Update metrics
    await screenShareService.updateSessionMetrics(sessionId, {
      timestamp: new Date(),
      metrics: { bandwidth, latency, frameRate, quality },
      issues,
      userId,
    });

    res.json({
      success: true,
      message: 'Metrics updated successfully',
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request data', details: error.errors });
    }

    console.error('Error updating session metrics:', error);
    res.status(500).json({ error: 'Failed to update session metrics' });
  }
});

/**
 * GET /screenshare/sessions/:sessionId
 * Get session details
 */
router.get('/sessions/:sessionId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user!.userId;

    // Get session
    const session = await screenShareService.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Check permissions
    const hasAccess = await screenShareService.hasSessionAccess(userId, sessionId);
    if (!hasAccess && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Access denied to this session' });
    }

    // Get session metrics
    const metrics = await screenShareService.getSessionMetrics(sessionId);

    res.json({
      success: true,
      data: {
        session,
        metrics,
      },
    });

  } catch (error) {
    console.error('Error getting session details:', error);
    res.status(500).json({ error: 'Failed to get session details' });
  }
});

/**
 * GET /screenshare/sessions
 * Get user's sessions
 */
router.get('/sessions', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { status, limit = 50, offset = 0 } = req.query;
    const userId = req.user!.userId;

    let sessions;

    if (status === 'active') {
      sessions = await screenShareService.getActiveSessions(userId);
    } else {
      // Get all sessions for the user (would need to implement this method)
      sessions = await screenShareService.getActiveSessions(userId);
    }

    // Apply pagination
    const total = sessions.length;
    const paginatedSessions = sessions.slice(Number(offset), Number(offset) + Number(limit));

    res.json({
      success: true,
      data: {
        sessions: paginatedSessions,
        pagination: {
          total,
          limit: Number(limit),
          offset: Number(offset),
          hasMore: Number(offset) + Number(limit) < total,
        },
      },
    });

  } catch (error) {
    console.error('Error getting user sessions:', error);
    res.status(500).json({ error: 'Failed to get user sessions' });
  }
});

/**
 * POST /screenshare/consent/:requestId/response
 * Respond to a consent request
 */
router.post('/consent/:requestId/response', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { requestId } = req.params;
    const { consent, conditions, deferUntil, message } = responseSchema.parse(req.body);
    const userId = req.user!.userId;

    // Get consent request
    const consentRequest = await consentService.getConsentRequest(requestId);
    if (!consentRequest) {
      return res.status(404).json({ error: 'Consent request not found' });
    }

    // Check if user is the target
    if (consentRequest.targetUserId !== userId) {
      return res.status(403).json({ error: 'Only the target user can respond to this request' });
    }

    // Process consent response
    await consentService.processConsentResponse(requestId, {
      userId,
      consent,
      conditions,
      deferUntil,
      message,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    // Log audit event
    await auditService.logEvent({
      userId,
      action: 'SCREEN_SHARE_CONSENT_RESPONSE',
      targetUserId: consentRequest.requesterId,
      details: {
        requestId,
        consent,
        conditions,
        deferUntil,
        message,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      category: 'PRIVACY',
      severity: consent === 'DENIED' ? 'MEDIUM' : 'LOW',
      outcome: 'SUCCESS',
    });

    res.json({
      success: true,
      message: 'Consent response recorded successfully',
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request data', details: error.errors });
    }

    console.error('Error processing consent response:', error);
    res.status(500).json({ error: 'Failed to process consent response' });
  }
});

/**
 * GET /screenshare/consent/requests
 * Get pending consent requests for user
 */
router.get('/consent/requests', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.userId;

    // Get pending requests
    const pendingRequests = await consentService.getPendingRequests(userId);

    res.json({
      success: true,
      data: {
        requests: pendingRequests,
      },
    });

  } catch (error) {
    console.error('Error getting consent requests:', error);
    res.status(500).json({ error: 'Failed to get consent requests' });
  }
});

/**
 * GET /screenshare/statistics
 * Get screen sharing statistics (admin only)
 */
router.get('/statistics', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const { userId } = req.query;
    const statistics = await screenShareService.getSessionStatistics(userId as string);

    res.json({
      success: true,
      data: statistics,
    });

  } catch (error) {
    console.error('Error getting screen share statistics:', error);
    res.status(500).json({ error: 'Failed to get statistics' });
  }
});

/**
 * GET /screenshare/monitoring
 * Get active sessions for monitoring (admin only)
 */
router.get('/monitoring', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const monitoringData = screenShareService.getMonitoringData();

    res.json({
      success: true,
      data: monitoringData,
    });

  } catch (error) {
    console.error('Error getting monitoring data:', error);
    res.status(500).json({ error: 'Failed to get monitoring data' });
  }
});

export default router;