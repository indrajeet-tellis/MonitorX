import { Server as SocketIOServer, Socket } from 'socket.io';
import { AuthenticatedSocket } from './socket.server';
import { TimerService, TimerState, TimerAlert } from '../services/timer.service';
import { AttendanceService } from '../services/attendance.service';

export interface TimerStartData {
  sessionId: string;
  note?: string;
  deviceInfo?: any;
}

export interface TimerUpdateData {
  sessionId: string;
  state?: TimerState;
  workTime?: number;
  breakTime?: number;
  productivity?: number;
}

export interface TimerSyncRequest {
  sessionId: string;
  lastKnownTime?: number;
}

export interface TimerBroadcast {
  userId: string;
  sessionId: string;
  timerState: TimerState;
  timestamp: Date;
  alerts?: TimerAlert[];
  metadata?: any;
}

export class TimerEvents {
  private activeTimers = new Map<string, {
    userId: string;
    sessionId: string;
    socketId: string;
    startedAt: Date;
    lastUpdate: Date;
    intervalId?: NodeJS.Timeout;
  }>();

  private timerIntervals = new Map<string, NodeJS.Timeout>();
  private broadcastIntervals = new Map<string, NodeJS.Timeout>();

  constructor(private io: SocketIOServer) {
    this.setupCleanupInterval();
  }

  /**
   * Handle timer start event
   */
  async handleTimerStart(socket: AuthenticatedSocket, data: TimerStartData): Promise<void> {
    try {
      const { sessionId, note, deviceInfo } = data;
      const userId = socket.data.userId;

      // Validate user can start timer for this session
      const session = await this.validateTimerAccess(userId, sessionId);
      if (!session) {
        socket.emit('timer:error', { message: 'Invalid session or access denied' });
        return;
      }

      // Start timer tracking
      TimerService.startTimer(sessionId, session);

      // Record timer start
      const timerInfo = {
        userId,
        sessionId,
        socketId: socket.id,
        startedAt: new Date(),
        lastUpdate: new Date(),
      };

      this.activeTimers.set(sessionId, timerInfo);

      // Start periodic updates for this timer
      this.startTimerUpdates(sessionId, userId);

      // Start broadcasting timer state
      this.startTimerBroadcast(sessionId, userId);

      // Send immediate confirmation
      const timerState = TimerService.getTimerState(sessionId);
      socket.emit('timer:started', {
        sessionId,
        timerState,
        timestamp: new Date(),
      });

      // Broadcast to relevant users
      this.broadcastTimerUpdate(userId, {
        type: 'started',
        sessionId,
        timerState,
        metadata: { note, deviceInfo },
      });

      console.log(`Timer started for user ${socket.data.email}, session ${sessionId}`);
    } catch (error) {
      console.error('Error handling timer start:', error);
      socket.emit('timer:error', { message: 'Failed to start timer' });
    }
  }

  /**
   * Handle timer pause event
   */
  async handleTimerPause(socket: AuthenticatedSocket, data: { sessionId: string; reason?: string }): Promise<void> {
    try {
      const { sessionId, reason } = data;
      const userId = socket.data.userId;

      const timerInfo = this.activeTimers.get(sessionId);
      if (!timerInfo || timerInfo.userId !== userId) {
        socket.emit('timer:error', { message: 'Timer not found or access denied' });
        return;
      }

      // Pause timer updates
      this.pauseTimerUpdates(sessionId);

      // Broadcast pause event
      socket.emit('timer:paused', {
        sessionId,
        reason,
        timestamp: new Date(),
      });

      this.broadcastTimerUpdate(userId, {
        type: 'paused',
        sessionId,
        metadata: { reason },
      });

      console.log(`Timer paused for user ${socket.data.email}, session ${sessionId}`);
    } catch (error) {
      console.error('Error handling timer pause:', error);
      socket.emit('timer:error', { message: 'Failed to pause timer' });
    }
  }

  /**
   * Handle timer resume event
   */
  async handleTimerResume(socket: AuthenticatedSocket, data: { sessionId: string; reason?: string }): Promise<void> {
    try {
      const { sessionId, reason } = data;
      const userId = socket.data.userId;

      const timerInfo = this.activeTimers.get(sessionId);
      if (!timerInfo || timerInfo.userId !== userId) {
        socket.emit('timer:error', { message: 'Timer not found or access denied' });
        return;
      }

      // Resume timer updates
      this.startTimerUpdates(sessionId, userId);

      // Send confirmation
      const timerState = TimerService.getTimerState(sessionId);
      socket.emit('timer:resumed', {
        sessionId,
        timerState,
        reason,
        timestamp: new Date(),
      });

      this.broadcastTimerUpdate(userId, {
        type: 'resumed',
        sessionId,
        timerState,
        metadata: { reason },
      });

      console.log(`Timer resumed for user ${socket.data.email}, session ${sessionId}`);
    } catch (error) {
      console.error('Error handling timer resume:', error);
      socket.emit('timer:error', { message: 'Failed to resume timer' });
    }
  }

  /**
   * Handle timer sync event
   */
  async handleTimerSync(socket: AuthenticatedSocket, data: TimerSyncRequest): Promise<void> {
    try {
      const { sessionId, lastKnownTime } = data;
      const userId = socket.data.userId;

      const timerInfo = this.activeTimers.get(sessionId);
      if (!timerInfo || timerInfo.userId !== userId) {
        socket.emit('timer:error', { message: 'Timer not found or access denied' });
        return;
      }

      // Get current session and timer state
      const session = await AttendanceService.getCurrentSession(
        userId,
        socket.data.role,
        userId
      );

      if (!session) {
        socket.emit('timer:error', { message: 'No active session found' });
        return;
      }

      const timerState = TimerService.updateTimerState(sessionId, session);

      // Send sync response
      socket.emit('timer:sync', {
        sessionId,
        timerState,
        serverTime: new Date(),
        lastKnownTime,
      });

      // Update timer info
      timerInfo.lastUpdate = new Date();
      this.activeTimers.set(sessionId, timerInfo);
    } catch (error) {
      console.error('Error handling timer sync:', error);
      socket.emit('timer:error', { message: 'Failed to sync timer' });
    }
  }

  /**
   * Handle timer stop event (when session ends)
   */
  async handleTimerStop(sessionId: string, userId: string): Promise<void> {
    try {
      const timerInfo = this.activeTimers.get(sessionId);
      if (!timerInfo) {
        return; // Timer not found or already stopped
      }

      // Stop timer updates and broadcasting
      this.stopTimerUpdates(sessionId);
      this.stopTimerBroadcast(sessionId);

      // Remove from active timers
      this.activeTimers.delete(sessionId);

      // Stop timer tracking
      TimerService.stopTimer(sessionId);

      // Broadcast timer stop event
      this.broadcastTimerUpdate(userId, {
        type: 'stopped',
        sessionId,
        timestamp: new Date(),
      });

      console.log(`Timer stopped for user ${timerInfo.userId}, session ${sessionId}`);
    } catch (error) {
      console.error('Error handling timer stop:', error);
    }
  }

  /**
   * Get timer state for user
   */
  async getTimerState(userId: string, sessionId?: string): Promise<TimerState | null> {
    try {
      if (sessionId) {
        return TimerService.getTimerState(sessionId);
      }

      // Get timer state for user's active session
      const activeSession = await AttendanceService.getCurrentSession(
        userId,
        'ADMIN', // Use admin role for internal calls
        userId
      );

      if (activeSession) {
        return TimerService.updateTimerState(activeSession.id, activeSession);
      }

      return null;
    } catch (error) {
      console.error('Error getting timer state:', error);
      return null;
    }
  }

  /**
   * Get active timers for monitoring
   */
  getActiveTimers(): Array<{
    userId: string;
    sessionId: string;
    socketId: string;
    startedAt: Date;
    lastUpdate: Date;
  }> {
    return Array.from(this.activeTimers.values());
  }

  /**
   * Get timer statistics
   */
  getTimerStatistics(): {
    totalActiveTimers: number;
    averageSessionDuration: number;
    totalTrackedTime: number;
    alertsByType: Record<string, number>;
  } {
    const activeTimers = Array.from(this.activeTimers.values());
    const now = new Date();

    const totalTrackedTime = activeTimers.reduce((sum, timer) => {
      return sum + (now.getTime() - timer.startedAt.getTime());
    }, 0);

    return {
      totalActiveTimers: activeTimers.length,
      averageSessionDuration: activeTimers.length > 0 ?
        totalTrackedTime / activeTimers.length : 0,
      totalTrackedTime,
      alertsByType: {
        OVERTIME: 0,
        LONG_BREAK: 0,
        LOW_PRODUCTIVITY: 0,
        SCHEDULE_DEVIATION: 0,
      },
    };
  }

  // Private helper methods

  private startTimerUpdates(sessionId: string, userId: string): void {
    // Clear any existing intervals
    this.stopTimerUpdates(sessionId);

    // Set up update interval (every 5 seconds)
    const intervalId = setInterval(async () => {
      try {
        await this.updateTimerState(sessionId, userId);
      } catch (error) {
        console.error(`Error updating timer state for session ${sessionId}:`, error);
      }
    }, 5000);

    this.timerIntervals.set(sessionId, intervalId);
  }

  private pauseTimerUpdates(sessionId: string): void {
    const intervalId = this.timerIntervals.get(sessionId);
    if (intervalId) {
      clearInterval(intervalId);
      this.timerIntervals.delete(sessionId);
    }
  }

  private stopTimerUpdates(sessionId: string): void {
    const intervalId = this.timerIntervals.get(sessionId);
    if (intervalId) {
      clearInterval(intervalId);
      this.timerIntervals.delete(sessionId);
    }
  }

  private startTimerBroadcast(sessionId: string, userId: string): void {
    // Clear any existing broadcast intervals
    this.stopTimerBroadcast(sessionId);

    // Set up broadcast interval (every 30 seconds)
    const intervalId = setInterval(async () => {
      try {
        await this.broadcastTimerState(sessionId, userId);
      } catch (error) {
        console.error(`Error broadcasting timer state for session ${sessionId}:`, error);
      }
    }, 30000);

    this.broadcastIntervals.set(sessionId, intervalId);
  }

  private stopTimerBroadcast(sessionId: string): void {
    const intervalId = this.broadcastIntervals.get(sessionId);
    if (intervalId) {
      clearInterval(intervalId);
      this.broadcastIntervals.delete(sessionId);
    }
  }

  private async updateTimerState(sessionId: string, userId: string): Promise<void> {
    try {
      // Get current session
      const session = await AttendanceService.getCurrentSession(
        userId,
        'ADMIN',
        userId
      );

      if (!session) {
        // Session ended, stop timer
        await this.handleTimerStop(sessionId, userId);
        return;
      }

      // Update timer state
      const timerState = TimerService.updateTimerState(sessionId, session);

      // Check for alerts
      const alerts = await TimerService.getTimerAlerts(session);

      // Update timer info
      const timerInfo = this.activeTimers.get(sessionId);
      if (timerInfo) {
        timerInfo.lastUpdate = new Date();
        this.activeTimers.set(sessionId, timerInfo);
      }

      // Send update to user
      const userSockets = this.getUserSockets(userId);
      userSockets.forEach(socketId => {
        this.io.to(socketId).emit('timer:update', {
          sessionId,
          timerState,
          alerts,
          timestamp: new Date(),
        });
      });

      // Broadcast to relevant rooms if there are alerts
      if (alerts && alerts.length > 0) {
        this.broadcastTimerAlerts(userId, sessionId, alerts);
      }
    } catch (error) {
      console.error(`Error updating timer state for session ${sessionId}:`, error);
    }
  }

  private async broadcastTimerState(sessionId: string, userId: string): Promise<void> {
    try {
      const timerState = TimerService.getTimerState(sessionId);
      if (!timerState) {
        return;
      }

      const broadcast: TimerBroadcast = {
        userId,
        sessionId,
        timerState,
        timestamp: new Date(),
      };

      // Broadcast to admin room for monitoring
      this.io.to('role:ADMIN').emit('timer:broadcast', broadcast);

      // Broadcast to department/team rooms for visibility
      const userSockets = this.getUserSockets(userId);
      if (userSockets.size > 0) {
        // Get user info for room targeting
        const userSocket = Array.from(userSockets)[0];
        const socket = this.io.sockets.sockets.get(userSocket) as AuthenticatedSocket;

        if (socket) {
          const userData = socket.data;

          if (userData.departmentId) {
            this.io.to(`department:${userData.departmentId}`).emit('timer:broadcast', broadcast);
          }

          if (userData.teamId) {
            this.io.to(`team:${userData.teamId}`).emit('timer:broadcast', broadcast);
          }
        }
      }
    } catch (error) {
      console.error(`Error broadcasting timer state for session ${sessionId}:`, error);
    }
  }

  private broadcastTimerUpdate(userId: string, updateData: {
    type: string;
    sessionId: string;
    timerState?: TimerState;
    metadata?: any;
  }): void {
    const broadcast = {
      userId,
      ...updateData,
      timestamp: new Date(),
    };

    // Broadcast to admin room
    this.io.to('role:ADMIN').emit('timer:update', broadcast);

    // Get user sockets for room targeting
    const userSockets = this.getUserSockets(userId);
    if (userSockets.size > 0) {
      const userSocket = Array.from(userSockets)[0];
      const socket = this.io.sockets.sockets.get(userSocket) as AuthenticatedSocket;

      if (socket) {
        const userData = socket.data;

        // Broadcast to user's rooms (excluding their own sockets)
        if (userData.departmentId) {
          userSockets.forEach(socketId => {
            if (socketId !== userSocket) {
              this.io.to(socketId).emit('timer:update', broadcast);
            }
          });
          this.io.to(`department:${userData.departmentId}`).emit('timer:update', broadcast);
        }

        if (userData.teamId) {
          this.io.to(`team:${userData.teamId}`).emit('timer:update', broadcast);
        }
      }
    }
  }

  private broadcastTimerAlerts(userId: string, sessionId: string, alerts: TimerAlert[]): void {
    const alertBroadcast = {
      userId,
      sessionId,
      alerts,
      timestamp: new Date(),
    };

    // Send high-priority alerts to admins
    const highPriorityAlerts = alerts.filter(alert => alert.severity === 'ERROR');
    if (highPriorityAlerts.length > 0) {
      this.io.to('role:ADMIN').emit('timer:critical_alerts', alertBroadcast);
    }

    // Send all alerts to relevant rooms
    this.io.to('role:ADMIN').emit('timer:alerts', alertBroadcast);
  }

  private async validateTimerAccess(userId: string, sessionId: string): Promise<any> {
    try {
      // Get session and validate user access
      const session = await AttendanceService.getCurrentSession(
        userId,
        'ADMIN',
        userId
      );

      return session;
    } catch (error) {
      console.error('Error validating timer access:', error);
      return null;
    }
  }

  private getUserSockets(userId: string): Set<string> {
    // This would need to be implemented to get all socket IDs for a user
    // For now, return empty set
    return new Set();
  }

  private setupCleanupInterval(): void {
    // Clean up inactive timers every 5 minutes
    setInterval(() => {
      this.cleanupInactiveTimers();
    }, 5 * 60 * 1000);
  }

  private cleanupInactiveTimers(): void {
    const now = new Date();
    const inactiveThreshold = 2 * 60 * 1000; // 2 minutes

    for (const [sessionId, timerInfo] of this.activeTimers.entries()) {
      if (now.getTime() - timerInfo.lastUpdate.getTime() > inactiveThreshold) {
        console.log(`Cleaning up inactive timer: ${sessionId}`);
        this.handleTimerStop(sessionId, timerInfo.userId);
      }
    }
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Timer Events...');

    // Clear all intervals
    for (const intervalId of this.timerIntervals.values()) {
      clearInterval(intervalId);
    }

    for (const intervalId of this.broadcastIntervals.values()) {
      clearInterval(intervalId);
    }

    // Clear active timers
    this.activeTimers.clear();
    this.timerIntervals.clear();
    this.broadcastIntervals.clear();

    console.log('Timer Events shutdown complete');
  }
}