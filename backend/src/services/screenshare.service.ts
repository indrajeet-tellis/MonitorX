export interface ScreenShareSession {
  id: string;
  requesterId: string;
  targetUserId: string;
  status: 'REQUESTED' | 'APPROVED' | 'ACTIVE' | 'PAUSED' | 'ENDED' | 'EXPIRED';
  requestId?: string;
  startTime?: Date;
  endTime?: Date;
  scheduledFor?: Date;
  duration?: number;
  quality: 'LOW' | 'MEDIUM' | 'HIGH';
  frameRate: number;
  includeAudio: boolean;
  recording: boolean;
  startedBy?: string;
  stoppedBy?: string;
  stopReason?: string;
  metadata: any;
  createdAt: Date;
  updatedAt: Date;
  lastHeartbeat?: Date;
}

export interface ScreenShareMetrics {
  sessionId: string;
  timestamp: Date;
  bandwidth: number;
  latency: number;
  frameRate: number;
  quality: number;
  userId?: string;
  issues?: string[];
}

export interface CreateSessionData {
  requestId?: string;
  requesterId: string;
  targetUserId: string;
  status?: 'REQUESTED' | 'APPROVED';
  scheduledFor?: Date;
  duration?: number;
  quality?: 'LOW' | 'MEDIUM' | 'HIGH';
  frameRate?: number;
  includeAudio?: boolean;
  recording?: boolean;
  metadata?: any;
}

export interface StartSessionData {
  quality?: 'LOW' | 'MEDIUM' | 'HIGH';
  frameRate?: number;
  includeAudio?: boolean;
  recording?: boolean;
  startedBy: string;
}

export interface StopSessionData {
  stoppedBy: string;
  reason: string;
}

export class ScreenShareService {
  private static instance: ScreenShareService;
  private activeSessions = new Map<string, ScreenShareSession>();
  private sessionMetrics = new Map<string, ScreenShareMetrics[]>();

  private constructor() {}

  public static getInstance(): ScreenShareService {
    if (!ScreenShareService.instance) {
      ScreenShareService.instance = new ScreenShareService();
    }
    return ScreenShareService.instance;
  }

  /**
   * Create a new screen sharing session
   */
  async createSession(data: CreateSessionData): Promise<ScreenShareSession> {
    const session: ScreenShareSession = {
      id: this.generateSessionId(),
      requesterId: data.requesterId,
      targetUserId: data.targetUserId,
      status: data.status || 'REQUESTED',
      requestId: data.requestId,
      scheduledFor: data.scheduledFor,
      duration: data.duration,
      quality: data.quality || 'MEDIUM',
      frameRate: data.frameRate || 30,
      includeAudio: data.includeAudio || false,
      recording: data.recording || false,
      metadata: data.metadata || {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.activeSessions.set(session.id, session);
    this.sessionMetrics.set(session.id, []);

    return session;
  }

  /**
   * Get session by ID
   */
  async getSession(sessionId: string): Promise<ScreenShareSession | null> {
    return this.activeSessions.get(sessionId) || null;
  }

  /**
   * Start a screen sharing session
   */
  async startSession(sessionId: string, data: StartSessionData): Promise<ScreenShareSession> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      throw new Error('Session not found');
    }

    if (session.status !== 'APPROVED') {
      throw new Error('Session must be approved before starting');
    }

    session.status = 'ACTIVE';
    session.startTime = new Date();
    session.quality = data.quality || session.quality;
    session.frameRate = data.frameRate || session.frameRate;
    session.includeAudio = data.includeAudio !== undefined ? data.includeAudio : session.includeAudio;
    session.recording = data.recording !== undefined ? data.recording : session.recording;
    session.startedBy = data.startedBy;
    session.updatedAt = new Date();
    session.lastHeartbeat = new Date();

    this.activeSessions.set(sessionId, session);

    return session;
  }

  /**
   * Stop a screen sharing session
   */
  async stopSession(sessionId: string, data: StopSessionData): Promise<ScreenShareSession> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      throw new Error('Session not found');
    }

    session.status = 'ENDED';
    session.endTime = new Date();
    session.stoppedBy = data.stoppedBy;
    session.stopReason = data.reason;
    session.updatedAt = new Date();

    // Calculate duration if not set
    if (!session.duration && session.startTime) {
      session.duration = session.endTime.getTime() - session.startTime.getTime();
    }

    this.activeSessions.set(sessionId, session);

    // Clean up metrics after some time
    setTimeout(() => {
      this.sessionMetrics.delete(sessionId);
    }, 24 * 60 * 60 * 1000); // 24 hours

    return session;
  }

  /**
   * Pause a screen sharing session
   */
  async pauseSession(sessionId: string, userId: string): Promise<ScreenShareSession> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      throw new Error('Session not found');
    }

    if (session.status !== 'ACTIVE') {
      throw new Error('Only active sessions can be paused');
    }

    session.status = 'PAUSED';
    session.updatedAt = new Date();

    this.activeSessions.set(sessionId, session);

    return session;
  }

  /**
   * Resume a paused screen sharing session
   */
  async resumeSession(sessionId: string, userId: string): Promise<ScreenShareSession> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      throw new Error('Session not found');
    }

    if (session.status !== 'PAUSED') {
      throw new Error('Only paused sessions can be resumed');
    }

    session.status = 'ACTIVE';
    session.updatedAt = new Date();
    session.lastHeartbeat = new Date();

    this.activeSessions.set(sessionId, session);

    return session;
  }

  /**
   * Update session metrics
   */
  async updateSessionMetrics(sessionId: string, data: {
    timestamp: Date;
    metrics?: {
      bandwidth: number;
      latency: number;
      frameRate: number;
      quality: number;
    };
    issues?: string[];
    userId?: string;
  }): Promise<void> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      return;
    }

    // Update last heartbeat
    session.lastHeartbeat = data.timestamp;
    session.updatedAt = new Date();

    const metrics: ScreenShareMetrics = {
      sessionId,
      timestamp: data.timestamp,
      bandwidth: data.metrics?.bandwidth || 0,
      latency: data.metrics?.latency || 0,
      frameRate: data.metrics?.frameRate || 0,
      quality: data.metrics?.quality || 0,
      userId: data.userId,
      issues: data.issues || [],
    };

    const sessionMetricsList = this.sessionMetrics.get(sessionId) || [];
    sessionMetricsList.push(metrics);

    // Keep only last 100 metrics entries
    if (sessionMetricsList.length > 100) {
      sessionMetricsList.shift();
    }

    this.sessionMetrics.set(sessionId, sessionMetricsList);
    this.activeSessions.set(sessionId, session);
  }

  /**
   * Get session metrics
   */
  async getSessionMetrics(sessionId: string): Promise<ScreenShareMetrics[]> {
    return this.sessionMetrics.get(sessionId) || [];
  }

  /**
   * Get active sessions for a user
   */
  async getActiveSessions(userId: string): Promise<ScreenShareSession[]> {
    const sessions: ScreenShareSession[] = [];

    for (const session of this.activeSessions.values()) {
      if ((session.requesterId === userId || session.targetUserId === userId) &&
          (session.status === 'ACTIVE' || session.status === 'PAUSED')) {
        sessions.push(session);
      }
    }

    return sessions;
  }

  /**
   * Get sessions by status
   */
  async getSessionsByStatus(status: ScreenShareSession['status']): Promise<ScreenShareSession[]> {
    const sessions: ScreenShareSession[] = [];

    for (const session of this.activeSessions.values()) {
      if (session.status === status) {
        sessions.push(session);
      }
    }

    return sessions;
  }

  /**
   * Get session statistics
   */
  async getSessionStatistics(userId?: string): Promise<{
    total: number;
    active: number;
    completed: number;
    averageDuration: number;
    totalRecordingTime: number;
    qualityDistribution: Record<string, number>;
  }> {
    let total = 0;
    let active = 0;
    let completed = 0;
    let totalDuration = 0;
    let totalRecordingTime = 0;
    const qualityDistribution: Record<string, number> = {};

    for (const session of this.activeSessions.values()) {
      // Filter by user if specified
      if (userId && session.requesterId !== userId && session.targetUserId !== userId) {
        continue;
      }

      total++;

      if (session.status === 'ACTIVE' || session.status === 'PAUSED') {
        active++;
      } else if (session.status === 'ENDED') {
        completed++;
        if (session.duration) {
          totalDuration += session.duration;
        }
      }

      if (session.recording && session.duration) {
        totalRecordingTime += session.duration;
      }

      qualityDistribution[session.quality] = (qualityDistribution[session.quality] || 0) + 1;
    }

    return {
      total,
      active,
      completed,
      averageDuration: completed > 0 ? totalDuration / completed : 0,
      totalRecordingTime,
      qualityDistribution,
    };
  }

  /**
   * Expire old sessions
   */
  async expireOldSessions(): Promise<void> {
    const now = Date.now();
    const expireThreshold = 24 * 60 * 60 * 1000; // 24 hours

    for (const [sessionId, session] of this.activeSessions.entries()) {
      const sessionAge = now - session.createdAt.getTime();

      // Expire sessions older than threshold
      if (sessionAge > expireThreshold && session.status !== 'ENDED') {
        session.status = 'EXPIRED';
        session.endTime = new Date();
        session.stopReason = 'AUTO_EXPIRED';
        session.updatedAt = new Date();

        this.activeSessions.set(sessionId, session);
      }
    }
  }

  /**
   * Clean up inactive sessions
   */
  async cleanupInactiveSessions(): Promise<void> {
    const now = Date.now();
    const inactiveThreshold = 5 * 60 * 1000; // 5 minutes

    for (const [sessionId, session] of this.activeSessions.entries()) {
      if (session.status === 'ACTIVE' && session.lastHeartbeat) {
        const timeSinceHeartbeat = now - session.lastHeartbeat.getTime();

        if (timeSinceHeartbeat > inactiveThreshold) {
          session.status = 'ENDED';
          session.endTime = new Date();
          session.stopReason = 'INACTIVE_TIMEOUT';
          session.updatedAt = new Date();

          this.activeSessions.set(sessionId, session);
        }
      }
    }
  }

  /**
   * Get all active sessions for monitoring
   */
  getMonitoringData(): Array<{
    sessionId: string;
    requesterId: string;
    targetUserId: string;
    status: string;
    startTime?: Date;
    duration?: number;
    quality: string;
    isRecording: boolean;
    lastHeartbeat?: Date;
  }> {
    const sessions: any[] = [];

    for (const session of this.activeSessions.values()) {
      if (session.status === 'ACTIVE' || session.status === 'PAUSED') {
        let duration = 0;
        if (session.startTime) {
          if (session.endTime) {
            duration = session.endTime.getTime() - session.startTime.getTime();
          } else {
            duration = Date.now() - session.startTime.getTime();
          }
        }

        sessions.push({
          sessionId: session.id,
          requesterId: session.requesterId,
          targetUserId: session.targetUserId,
          status: session.status,
          startTime: session.startTime,
          duration,
          quality: session.quality,
          isRecording: session.recording,
          lastHeartbeat: session.lastHeartbeat,
        });
      }
    }

    return sessions;
  }

  /**
   * Check if user has permission to access session
   */
  async hasSessionAccess(userId: string, sessionId: string): Promise<boolean> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      return false;
    }

    return session.requesterId === userId || session.targetUserId === userId;
  }

  /**
   * Get session participants
   */
  async getSessionParticipants(sessionId: string): Promise<string[]> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      return [];
    }

    return [session.requesterId, session.targetUserId];
  }

  /**
   * Check if user is in active session
   */
  async isUserInActiveSession(userId: string): Promise<boolean> {
    for (const session of this.activeSessions.values()) {
      if ((session.requesterId === userId || session.targetUserId === userId) &&
          (session.status === 'ACTIVE' || session.status === 'PAUSED')) {
        return true;
      }
    }

    return false;
  }

  private generateSessionId(): string {
    return `ss_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Screen Share Service...');

    // End all active sessions
    const now = new Date();
    for (const [sessionId, session] of this.activeSessions.entries()) {
      if (session.status === 'ACTIVE' || session.status === 'PAUSED') {
        session.status = 'ENDED';
        session.endTime = now;
        session.stopReason = 'SYSTEM_SHUTDOWN';
        session.updatedAt = now;

        this.activeSessions.set(sessionId, session);
      }
    }

    console.log('Screen Share Service shutdown complete');
  }
}