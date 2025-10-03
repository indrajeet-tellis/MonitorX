import { Server as SocketIOServer, Socket } from 'socket.io';
import { AuthenticatedSocket } from './socket.server';
import { ScreenShareService, ConsentStatus, ScreenShareSession } from '../services/screenshare.service';
import { ConsentService } from '../services/consent.service';
import { AuditService } from '../services/audit.service';

export interface ScreenShareRequestData {
  targetUserId: string;
  reason: string;
  duration?: number;
  scheduledFor?: Date;
  metadata?: any;
}

export interface ScreenShareResponseData {
  requestId: string;
  consent: 'GRANTED' | 'DENIED' | 'CONDITIONAL' | 'DEFERRED';
  conditions?: string[];
  deferUntil?: Date;
  message?: string;
}

export interface ScreenShareStartData {
  sessionId: string;
  quality?: 'LOW' | 'MEDIUM' | 'HIGH';
  frameRate?: number;
  includeAudio?: boolean;
  recording?: boolean;
}

export interface ScreenShareHeartbeatData {
  sessionId: string;
  timestamp: Date;
  metrics?: {
    bandwidth: number;
    latency: number;
    frameRate: number;
    quality: number;
  };
  issues?: string[];
}

export interface ScreenShareBroadcast {
  sessionId: string;
  requesterId: string;
  targetId: string;
  status: 'REQUESTED' | 'ACTIVE' | 'PAUSED' | 'ENDED' | 'EXPIRED';
  startTime?: Date;
  endTime?: Date;
  duration?: number;
  participants: string[];
  isRecording: boolean;
  quality: string;
  metadata: any;
  timestamp: Date;
}

export class ScreenShareEvents {
  private activeSessions = new Map<string, ScreenShareSession>();
  private pendingRequests = new Map<string, {
    requesterId: string;
    targetId: string;
    requestedAt: Date;
    expiresAt: Date;
    timeout?: NodeJS.Timeout;
  }>();

  constructor(private io: SocketIOServer) {
    this.setupCleanupInterval();
  }

  /**
   * Handle screen sharing request
   */
  async handleScreenShareRequest(socket: AuthenticatedSocket, data: ScreenShareRequestData): Promise<void> {
    try {
      const { targetUserId, reason, duration, scheduledFor, metadata } = data;
      const requesterId = socket.data.userId;

      // Validate permissions
      const canRequest = await this.validateScreenShareRequest(requesterId, targetUserId);
      if (!canRequest) {
        socket.emit('screenshare:request_error', {
          message: 'Insufficient permissions for screen sharing request'
        });
        return;
      }

      // Check if target user is available
      const targetSockets = await this.getUserSockets(targetUserId);
      if (targetSockets.length === 0) {
        socket.emit('screenshare:request_error', {
          message: 'Target user is not available'
        });
        return;
      }

      // Create consent request
      const requestId = await ConsentService.createConsentRequest({
        requesterId,
        targetUserId,
        type: 'SCREEN_SHARE',
        reason,
        duration,
        scheduledFor,
        metadata: {
          ...metadata,
          requesterRole: socket.data.role,
          requesterEmail: socket.data.email,
        },
      });

      // Store pending request
      const requestExpiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes
      const timeoutId = setTimeout(() => {
        this.expireRequest(requestId);
      }, 5 * 60 * 1000);

      this.pendingRequests.set(requestId, {
        requesterId,
        targetId: targetUserId,
        requestedAt: new Date(),
        expiresAt: requestExpiresAt,
        timeout: timeoutId,
      });

      // Log audit event
      await AuditService.logEvent({
        userId: requesterId,
        action: 'SCREEN_SHARE_REQUESTED',
        targetUserId,
        details: {
          requestId,
          reason,
          duration,
          scheduledFor,
        },
        ipAddress: socket.handshake.address,
        userAgent: socket.handshake.headers['user-agent'],
      });

      // Send request to target user
      const requestPayload = {
        requestId,
        requester: {
          id: requesterId,
          email: socket.data.email,
          role: socket.data.role,
        },
        reason,
        duration,
        scheduledFor,
        requestedAt: new Date(),
        expiresAt: requestExpiresAt,
      };

      this.io.to(`user:${targetUserId}`).emit('screenshare:consent_request', requestPayload);

      // Send confirmation to requester
      socket.emit('screenshare:request_sent', {
        requestId,
        targetUserId,
        status: 'PENDING',
        expiresAt: requestExpiresAt,
      });

      console.log(`Screen share request ${requestId} sent from ${socket.data.email} to user ${targetUserId}`);
    } catch (error) {
      console.error('Error handling screen share request:', error);
      socket.emit('screenshare:request_error', { message: 'Failed to send screen share request' });
    }
  }

  /**
   * Handle screen sharing consent response
   */
  async handleScreenShareResponse(socket: AuthenticatedSocket, data: ScreenShareResponseData): Promise<void> {
    try {
      const { requestId, consent, conditions, deferUntil, message } = data;
      const userId = socket.data.userId;

      const pendingRequest = this.pendingRequests.get(requestId);
      if (!pendingRequest || pendingRequest.targetId !== userId) {
        socket.emit('screenshare:response_error', {
          message: 'Invalid request ID or permissions'
        });
        return;
      }

      // Clear timeout
      if (pendingRequest.timeout) {
        clearTimeout(pendingRequest.timeout);
      }

      // Process consent response
      await ConsentService.processConsentResponse(requestId, {
        userId,
        consent,
        conditions,
        deferUntil,
        message,
        respondedAt: new Date(),
      });

      // Log audit event
      await AuditService.logEvent({
        userId,
        action: 'SCREEN_SHARE_CONSENT_RESPONSE',
        targetUserId: pendingRequest.requesterId,
        details: {
          requestId,
          consent,
          conditions,
          deferUntil,
          message,
        },
        ipAddress: socket.handshake.address,
        userAgent: socket.handshake.headers['user-agent'],
      });

      // Notify requester
      this.io.to(`user:${pendingRequest.requesterId}`).emit('screenshare:consent_response', {
        requestId,
        consent,
        conditions,
        deferUntil,
        message,
        responder: {
          id: userId,
          email: socket.data.email,
        },
        respondedAt: new Date(),
      });

      // Auto-approve if consent granted
      if (consent === 'GRANTED') {
        await this.autoApproveSession(requestId, pendingRequest);
      }

      // Clean up pending request
      this.pendingRequests.delete(requestId);

      console.log(`Screen share consent response for ${requestId}: ${consent} from ${socket.data.email}`);
    } catch (error) {
      console.error('Error handling screen share response:', error);
      socket.emit('screenshare:response_error', { message: 'Failed to process consent response' });
    }
  }

  /**
   * Handle screen sharing session start
   */
  async handleScreenShareStart(socket: AuthenticatedSocket, data: ScreenShareStartData): Promise<void> {
    try {
      const { sessionId, quality, frameRate, includeAudio, recording } = data;
      const userId = socket.data.userId;

      // Validate session
      const session = await ScreenShareService.getSession(sessionId);
      if (!session) {
        socket.emit('screenshare:start_error', {
          message: 'Invalid session ID'
        });
        return;
      }

      // Check permissions
      const canStart = await this.validateSessionStart(userId, session);
      if (!canStart) {
        socket.emit('screenshare:start_error', {
          message: 'Insufficient permissions to start this session'
        });
        return;
      }

      // Start session
      const updatedSession = await ScreenShareService.startSession(sessionId, {
        quality: quality || 'MEDIUM',
        frameRate: frameRate || 30,
        includeAudio: includeAudio || false,
        recording: recording || false,
        startedBy: userId,
      });

      this.activeSessions.set(sessionId, updatedSession);

      // Log audit event
      await AuditService.logEvent({
        userId,
        action: 'SCREEN_SHARE_STARTED',
        targetUserId: session.requesterId === userId ? session.targetUserId : session.requesterId,
        details: {
          sessionId,
          quality,
          frameRate,
          includeAudio,
          recording,
        },
        ipAddress: socket.handshake.address,
        userAgent: socket.handshake.headers['user-agent'],
      });

      // Create broadcast
      const broadcast: ScreenShareBroadcast = {
        sessionId,
        requesterId: session.requesterId,
        targetId: session.targetUserId,
        status: 'ACTIVE',
        startTime: session.startTime,
        participants: [session.requesterId, session.targetUserId],
        isRecording: session.recording,
        quality: session.quality,
        metadata: session.metadata,
        timestamp: new Date(),
      };

      // Broadcast to participants
      this.broadcastSessionUpdate(broadcast);

      // Send confirmation
      socket.emit('screenshare:started', {
        sessionId,
        session: updatedSession,
        timestamp: new Date(),
      });

      console.log(`Screen share session ${sessionId} started by ${socket.data.email}`);
    } catch (error) {
      console.error('Error handling screen share start:', error);
      socket.emit('screenshare:start_error', { message: 'Failed to start screen sharing' });
    }
  }

  /**
   * Handle screen sharing session stop
   */
  async handleScreenShareStop(socket: AuthenticatedSocket): Promise<void> {
    try {
      const userId = socket.data.userId;

      // Find active session for this user
      const userSession = Array.from(this.activeSessions.values())
        .find(session =>
          session.requesterId === userId || session.targetUserId === userId
        );

      if (!userSession) {
        socket.emit('screenshare:stop_error', {
          message: 'No active screen sharing session found'
        });
        return;
      }

      // Stop session
      await ScreenShareService.stopSession(userSession.id, {
        stoppedBy: userId,
        reason: 'USER_STOPPED',
      });

      this.activeSessions.delete(userSession.id);

      // Log audit event
      await AuditService.logEvent({
        userId,
        action: 'SCREEN_SHARE_STOPPED',
        targetUserId: userSession.requesterId === userId ? userSession.targetUserId : userSession.requesterId,
        details: {
          sessionId: userSession.id,
          duration: Date.now() - userSession.startTime.getTime(),
        },
        ipAddress: socket.handshake.address,
        userAgent: socket.handshake.headers['user-agent'],
      });

      // Create broadcast
      const broadcast: ScreenShareBroadcast = {
        sessionId: userSession.id,
        requesterId: userSession.requesterId,
        targetId: userSession.targetUserId,
        status: 'ENDED',
        startTime: userSession.startTime,
        endTime: new Date(),
        duration: Date.now() - userSession.startTime.getTime(),
        participants: [userSession.requesterId, userSession.targetUserId],
        isRecording: userSession.recording,
        quality: userSession.quality,
        metadata: userSession.metadata,
        timestamp: new Date(),
      };

      // Broadcast to participants
      this.broadcastSessionUpdate(broadcast);

      // Send confirmation
      socket.emit('screenshare:stopped', {
        sessionId: userSession.id,
        timestamp: new Date(),
      });

      console.log(`Screen share session ${userSession.id} stopped by ${socket.data.email}`);
    } catch (error) {
      console.error('Error handling screen share stop:', error);
      socket.emit('screenshare:stop_error', { message: 'Failed to stop screen sharing' });
    }
  }

  /**
   * Handle screen sharing heartbeat
   */
  async handleScreenShareHeartbeat(socket: AuthenticatedSocket, data: ScreenShareHeartbeatData): Promise<void> {
    try {
      const { sessionId, timestamp, metrics, issues } = data;
      const userId = socket.data.userId;

      const session = this.activeSessions.get(sessionId);
      if (!session) {
        return; // Session not found, ignore heartbeat
      }

      // Validate user is part of session
      if (session.requesterId !== userId && session.targetUserId !== userId) {
        return; // User not part of session
      }

      // Update session metrics
      await ScreenShareService.updateSessionMetrics(sessionId, {
        timestamp,
        metrics,
        issues,
        userId,
      });

      // Broadcast metrics to other participant
      const otherUserId = session.requesterId === userId ? session.targetUserId : session.requesterId;
      this.io.to(`user:${otherUserId}`).emit('screenshare:heartbeat', {
        sessionId,
        timestamp,
        metrics,
        issues,
        from: userId,
      });

      // Update session in active sessions
      const updatedSession = await ScreenShareService.getSession(sessionId);
      if (updatedSession) {
        this.activeSessions.set(sessionId, updatedSession);
      }
    } catch (error) {
      console.error('Error handling screen share heartbeat:', error);
    }
  }

  /**
   * Get active sessions for monitoring
   */
  getActiveSessions(): ScreenShareBroadcast[] {
    const broadcasts: ScreenShareBroadcast[] = [];

    for (const session of this.activeSessions.values()) {
      broadcasts.push({
        sessionId: session.id,
        requesterId: session.requesterId,
        targetId: session.targetUserId,
        status: 'ACTIVE',
        startTime: session.startTime,
        participants: [session.requesterId, session.targetUserId],
        isRecording: session.recording,
        quality: session.quality,
        metadata: session.metadata,
        timestamp: new Date(),
      });
    }

    return broadcasts;
  }

  /**
   * Get pending requests for user
   */
  getPendingRequests(userId: string): any[] {
    const requests: any[] = [];

    for (const [requestId, request] of this.pendingRequests.entries()) {
      if (request.targetId === userId) {
        requests.push({
          requestId,
          requesterId: request.requesterId,
          requestedAt: request.requestedAt,
          expiresAt: request.expiresAt,
        });
      }
    }

    return requests;
  }

  // Private helper methods

  private async validateScreenShareRequest(requesterId: string, targetUserId: string): Promise<boolean> {
    // Implement business logic for request validation
    // Check roles, relationships, company policies, etc.
    return true; // Placeholder
  }

  private async validateSessionStart(userId: string, session: ScreenShareSession): Promise<boolean> {
    // Validate that user can start this session
    return session.requesterId === userId || session.targetUserId === userId;
  }

  private async autoApproveSession(requestId: string, pendingRequest: any): Promise<void> {
    try {
      // Create screen share session
      const session = await ScreenShareService.createSession({
        requestId,
        requesterId: pendingRequest.requesterId,
        targetUserId: pendingRequest.targetId,
        status: 'APPROVED',
        metadata: {
          autoApproved: true,
          approvedAt: new Date(),
        },
      });

      // Store session
      this.activeSessions.set(session.id, session);

      // Notify both parties
      this.io.to(`user:${pendingRequest.requesterId}`).emit('screenshare:session_approved', {
        requestId,
        sessionId: session.id,
        session,
      });

      this.io.to(`user:${pendingRequest.targetId}`).emit('screenshare:session_approved', {
        requestId,
        sessionId: session.id,
        session,
      });
    } catch (error) {
      console.error('Error auto-approving session:', error);
    }
  }

  private broadcastSessionUpdate(broadcast: ScreenShareBroadcast): void {
    // Broadcast to participants
    this.io.to(`user:${broadcast.requesterId}`).emit('screenshare:session_update', broadcast);
    this.io.to(`user:${broadcast.targetId}`).emit('screenshare:session_update', broadcast);

    // Broadcast to admin room for monitoring
    this.io.to('role:ADMIN').emit('screenshare:session_update', broadcast);

    // Broadcast to relevant rooms
    const requesterSockets = this.getUserSocketsSync(broadcast.requesterId);
    if (requesterSockets.size > 0) {
      const requesterSocket = Array.from(requesterSockets)[0];
      const socket = this.io.sockets.sockets.get(requesterSocket) as AuthenticatedSocket;

      if (socket?.data.departmentId) {
        this.io.to(`department:${socket.data.departmentId}`).emit('screenshare:session_update', broadcast);
      }

      if (socket?.data.teamId) {
        this.io.to(`team:${socket.data.teamId}`).emit('screenshare:session_update', broadcast);
      }
    }
  }

  private async expireRequest(requestId: string): Promise<void> {
    try {
      const pendingRequest = this.pendingRequests.get(requestId);
      if (!pendingRequest) {
        return;
      }

      // Mark request as expired
      await ConsentService.expireRequest(requestId);

      // Notify requester
      this.io.to(`user:${pendingRequest.requesterId}`).emit('screenshare:request_expired', {
        requestId,
        targetUserId: pendingRequest.targetId,
        expiredAt: new Date(),
      });

      // Clean up
      this.pendingRequests.delete(requestId);

      console.log(`Screen share request ${requestId} expired`);
    } catch (error) {
      console.error('Error expiring request:', error);
    }
  }

  private async getUserSockets(userId: string): Promise<AuthenticatedSocket[]> {
    const sockets = await this.io.fetchSockets();
    return sockets.filter((socket: AuthenticatedSocket) => socket.data.userId === userId);
  }

  private getUserSocketsSync(userId: string): Set<string> {
    // This would ideally use cached data
    return new Set(); // Placeholder
  }

  private setupCleanupInterval(): void {
    // Clean up expired requests every minute
    setInterval(() => {
      this.cleanupExpiredRequests();
    }, 60 * 1000);

    // Clean up inactive sessions every 5 minutes
    setInterval(() => {
      this.cleanupInactiveSessions();
    }, 5 * 60 * 1000);
  }

  private cleanupExpiredRequests(): void {
    const now = new Date();

    for (const [requestId, request] of this.pendingRequests.entries()) {
      if (now > request.expiresAt) {
        this.expireRequest(requestId);
      }
    }
  }

  private cleanupInactiveSessions(): void {
    const now = Date.now();
    const inactiveThreshold = 2 * 60 * 1000; // 2 minutes

    for (const [sessionId, session] of this.activeSessions.entries()) {
      const lastActivity = session.lastHeartbeat?.getTime() || session.startTime.getTime();

      if (now - lastActivity > inactiveThreshold) {
        console.log(`Cleaning up inactive screen share session: ${sessionId}`);

        // End session
        ScreenShareService.stopSession(sessionId, {
          stoppedBy: 'SYSTEM',
          reason: 'INACTIVE_TIMEOUT',
        }).catch(console.error);

        // Remove from active sessions
        this.activeSessions.delete(sessionId);

        // Broadcast session end
        const broadcast: ScreenShareBroadcast = {
          sessionId,
          requesterId: session.requesterId,
          targetId: session.targetUserId,
          status: 'ENDED',
          startTime: session.startTime,
          endTime: new Date(),
          participants: [session.requesterId, session.targetUserId],
          isRecording: session.recording,
          quality: session.quality,
          metadata: {
            ...session.metadata,
            endedBy: 'SYSTEM',
            reason: 'INACTIVE_TIMEOUT',
          },
          timestamp: new Date(),
        };

        this.broadcastSessionUpdate(broadcast);
      }
    }
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Screen Share Events...');

    // Clear all timeouts
    for (const request of this.pendingRequests.values()) {
      if (request.timeout) {
        clearTimeout(request.timeout);
      }
    }

    // End all active sessions
    for (const [sessionId, session] of this.activeSessions.entries()) {
      ScreenShareService.stopSession(sessionId, {
        stoppedBy: 'SYSTEM',
        reason: 'SYSTEM_SHUTDOWN',
      }).catch(console.error);
    }

    // Clean up
    this.pendingRequests.clear();
    this.activeSessions.clear();

    console.log('Screen Share Events shutdown complete');
  }
}