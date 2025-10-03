import { Server as SocketIOServer, Socket } from 'socket.io';
import { AuthenticatedSocket } from './socket.server';
import { ConnectionHandler } from './connection.handler';
import { TimerEvents } from './timer.events';
import { StatusEvents } from './status.events';
import { TaskEvents } from './task.events';
import { EmployeeModel } from '../models/employee.model';
import { AttendanceService } from '../services/attendance.service';

export interface ReconnectionData {
  userId: string;
  originalSocketId: string;
  reconnectAttempts: number;
  lastConnected: Date;
  sessionData?: any;
}

export interface ReconnectionAttempt {
  attemptNumber: number;
  timestamp: Date;
  reason: string;
  success: boolean;
  error?: string;
}

export interface ReconnectionSession {
  userId: string;
  originalSocketId: string;
  disconnectedAt: Date;
  reconnectedAt?: Date;
  attempts: ReconnectionAttempt[];
  maxAttempts: number;
  timeout: number;
  backoffMultiplier: number;
}

export class ReconnectionHandler {
  private activeReconnections = new Map<string, ReconnectionSession>();
  private pendingData = new Map<string, any>(); // userId -> cached data
  private reconnectAttempts = new Map<string, number>(); // userId -> attempt count

  constructor(private io: SocketIOServer) {
    this.setupReconnectionMonitoring();
  }

  /**
   * Handle reconnection attempt
   */
  async handleReconnectionAttempt(socket: AuthenticatedSocket, attemptNumber: number): Promise<void> {
    try {
      const userId = socket.data.userId;
      const originalSocketId = socket.data.originalSocketId || socket.id;

      console.log(`Reconnection attempt ${attemptNumber} for user ${socket.data.email} (${userId})`);

      // Get or create reconnection session
      let session = this.activeReconnections.get(userId);
      if (!session) {
        session = {
          userId,
          originalSocketId,
          disconnectedAt: new Date(),
          attempts: [],
          maxAttempts: 10,
          timeout: 30000, // 30 seconds
          backoffMultiplier: 1.5,
        };
        this.activeReconnections.set(userId, session);
      }

      // Record attempt
      const attempt: ReconnectionAttempt = {
        attemptNumber,
        timestamp: new Date(),
        reason: 'CLIENT_INITIATED',
        success: false,
      };

      // Validate reconnection
      const canReconnect = await this.validateReconnection(socket, session);
      if (!canReconnect) {
        attempt.success = false;
        attempt.error = 'Validation failed';
        session.attempts.push(attempt);

        socket.emit('reconnection:failed', {
          attemptNumber,
          reason: 'Validation failed',
          nextRetry: this.calculateNextRetry(attemptNumber, session),
        });
        return;
      }

      // Restore user session
      const restored = await this.restoreUserSession(socket, session);
      if (!restored) {
        attempt.success = false;
        attempt.error = 'Session restore failed';
        session.attempts.push(attempt);

        socket.emit('reconnection:failed', {
          attemptNumber,
          reason: 'Session restore failed',
          nextRetry: this.calculateNextRetry(attemptNumber, session),
        });
        return;
      }

      // Mark attempt as successful
      attempt.success = true;
      session.attempts.push(attempt);
      session.reconnectedAt = new Date();

      // Clean up
      this.activeReconnections.delete(userId);
      this.reconnectAttempts.delete(userId);

      // Send success response
      socket.emit('reconnection:success', {
        originalSocketId,
        attemptNumber,
        totalAttempts: session.attempts.length,
        disconnectedAt: session.disconnectedAt,
        reconnectedAt: session.reconnectedAt,
        restoredData: this.pendingData.get(userId),
      });

      // Clear pending data
      this.pendingData.delete(userId);

      // Log successful reconnection
      console.log(`User ${socket.data.email} reconnected successfully after ${attemptNumber} attempts`);

      // Notify other systems about successful reconnection
      this.notifyReconnectionSuccess(socket, session);

    } catch (error) {
      console.error('Error handling reconnection attempt:', error);
      socket.emit('reconnection:failed', {
        attemptNumber,
        reason: 'Internal error',
        error: error instanceof Error ? error.message : 'Unknown error',
        nextRetry: this.calculateNextRetry(attemptNumber, session),
      });
    }
  }

  /**
   * Handle user disconnection and prepare for potential reconnection
   */
  async handleDisconnection(socket: AuthenticatedSocket, reason: string): Promise<void> {
    try {
      const userId = socket.data.userId;
      const socketId = socket.id;

      console.log(`User ${socket.data.email} disconnected (${reason}), preparing for reconnection`);

      // Create reconnection session
      const session: ReconnectionSession = {
        userId,
        originalSocketId: socketId,
        disconnectedAt: new Date(),
        attempts: [],
        maxAttempts: 10,
        timeout: 30000,
        backoffMultiplier: 1.5,
      };

      this.activeReconnections.set(userId, session);

      // Cache user data for potential restoration
      const userData = await this.cacheUserData(socket, session);
      this.pendingData.set(userId, userData);

      // Start reconnection timeout
      this.startReconnectionTimeout(userId, session);

      // Notify other systems about disconnection
      await this.notifyDisconnection(socket, reason);

    } catch (error) {
      console.error('Error handling disconnection:', error);
    }
  }

  /**
   * Handle forced reconnection (admin initiated)
   */
  async handleForcedReconnection(targetUserId: string, reason: string): Promise<void> {
    try {
      console.log(`Forcing reconnection for user ${targetUserId}: ${reason}`);

      // Find user's active sockets
      const userSockets = await this.getUserSockets(targetUserId);

      for (const socket of userSockets) {
        // Send forced reconnection request
        socket.emit('reconnection:forced', {
          reason,
          timestamp: new Date(),
          reconnectDelay: 5000, // 5 seconds
        });

        // Disconnect socket
        setTimeout(() => {
          socket.disconnect(true);
        }, 1000);
      }

    } catch (error) {
      console.error('Error handling forced reconnection:', error);
    }
  }

  /**
   * Get reconnection statistics
   */
  getReconnectionStatistics(): any {
    const now = new Date();
    const recentReconnections = Array.from(this.activeReconnections.values())
      .filter(session => now.getTime() - session.disconnectedAt.getTime() < 60000) // Last minute
      .length;

    const totalAttempts = Array.from(this.activeReconnections.values())
      .reduce((total, session) => total + session.attempts.length, 0);

    const successfulReconnections = Array.from(this.activeReconnections.values())
      .filter(session => session.reconnectedAt)
      .length;

    return {
      activeReconnections: this.activeReconnections.size,
      recentReconnections,
      totalAttempts,
      successfulReconnections,
      averageAttempts: this.activeReconnections.size > 0 ? totalAttempts / this.activeReconnections.size : 0,
      successRate: totalAttempts > 0 ? (successfulReconnections / totalAttempts) * 100 : 0,
    };
  }

  /**
   * Get active reconnection sessions for monitoring
   */
  getActiveReconnections(): ReconnectionSession[] {
    return Array.from(this.activeReconnections.values());
  }

  // Private helper methods

  private async validateReconnection(socket: AuthenticatedSocket, session: ReconnectionSession): Promise<boolean> {
    try {
      // Check if user is still active
      const employee = await EmployeeModel.findById(session.userId);
      if (!employee || !employee.isActive) {
        return false;
      }

      // Check reconnection limits
      if (session.attempts.length >= session.maxAttempts) {
        return false;
      }

      // Check timeout
      const now = Date.now();
      if (now - session.disconnectedAt.getTime() > session.timeout * 1000) {
        return false;
      }

      // Validate user session data
      if (socket.data.userId !== session.userId) {
        return false;
      }

      return true;
    } catch (error) {
      console.error('Error validating reconnection:', error);
      return false;
    }
  }

  private async restoreUserSession(socket: AuthenticatedSocket, session: ReconnectionSession): Promise<boolean> {
    try {
      const userId = session.userId;

      // Restore timer state
      const timerState = await this.restoreTimerState(userId);
      if (timerState) {
        socket.emit('session:timer_restored', timerState);
      }

      // Restore status
      const userStatus = await this.restoreUserStatus(userId);
      if (userStatus) {
        socket.emit('session:status_restored', userStatus);
      }

      // Restore task subscriptions
      const taskSubscriptions = await this.restoreTaskSubscriptions(userId);
      if (taskSubscriptions.length > 0) {
        socket.emit('session:tasks_restored', { subscriptions: taskSubscriptions });
      }

      // Restore attendance session if active
      const attendanceSession = await this.restoreAttendanceSession(userId);
      if (attendanceSession) {
        socket.emit('session:attendance_restored', attendanceSession);
      }

      // Restore room memberships
      await this.restoreRoomMemberships(socket, userId);

      return true;
    } catch (error) {
      console.error('Error restoring user session:', error);
      return false;
    }
  }

  private async cacheUserData(socket: AuthenticatedSocket, session: ReconnectionSession): Promise<any> {
    try {
      const userId = session.userId;

      // Cache current timer state
      const timerState = await this.getTimerState(userId);

      // Cache current status
      const userStatus = await this.getUserStatus(userId);

      // Cache task subscriptions
      const taskSubscriptions = await this.getTaskSubscriptions(userId);

      // Cache attendance session
      const attendanceSession = await AttendanceService.getCurrentSession(
        userId,
        socket.data.role,
        userId
      );

      // Cache room memberships
      const roomMemberships = this.getRoomMemberships(userId);

      return {
        userId,
        timerState,
        userStatus,
        taskSubscriptions,
        attendanceSession,
        roomMemberships,
        cachedAt: new Date(),
      };
    } catch (error) {
      console.error('Error caching user data:', error);
      return {};
    }
  }

  private startReconnectionTimeout(userId: string, session: ReconnectionSession): void {
    setTimeout(() => {
      const activeSession = this.activeReconnections.get(userId);
      if (activeSession && !activeSession.reconnectedAt) {
        console.log(`Reconnection timeout for user ${userId}`);

        // Clean up session
        this.activeReconnections.delete(userId);
        this.reconnectAttempts.delete(userId);
        this.pendingData.delete(userId);

        // Notify about timeout
        this.io.to(`user:${userId}`).emit('reconnection:timeout', {
          originalSocketId: session.originalSocketId,
          disconnectedAt: session.disconnectedAt,
          totalAttempts: session.attempts.length,
        });
      }
    }, session.timeout * 1000);
  }

  private calculateNextRetry(attemptNumber: number, session: ReconnectionSession): number {
    const baseDelay = 1000; // 1 second
    const maxDelay = 30000; // 30 seconds
    const delay = Math.min(
      baseDelay * Math.pow(session.backoffMultiplier, attemptNumber - 1),
      maxDelay
    );
    return Math.floor(delay);
  }

  private async notifyReconnectionSuccess(socket: AuthenticatedSocket, session: ReconnectionSession): Promise<void> {
    try {
      // Update user status to online
      const statusEvents = this.getStatusEvents();
      if (statusEvents) {
        await statusEvents.handleAvailableStatus(socket);
      }

      // Resume timer if active
      const timerEvents = this.getTimerEvents();
      if (timerEvents) {
        const timerState = this.pendingData.get(session.userId)?.timerState;
        if (timerState && timerState.isActive) {
          // Timer will be resumed automatically by the timer service
        }
      }

      // Notify other users about reconnection
      this.io.to('presence').emit('user:reconnected', {
        userId: session.userId,
        socketId: socket.id,
        reconnectedAt: session.reconnectedAt,
        originalSocketId: session.originalSocketId,
      });

    } catch (error) {
      console.error('Error notifying reconnection success:', error);
    }
  }

  private async notifyDisconnection(socket: AuthenticatedSocket, reason: string): Promise<void> {
    try {
      // Notify other users about disconnection
      this.io.to('presence').emit('user:disconnected', {
        userId: socket.data.userId,
        socketId: socket.id,
        reason,
        timestamp: new Date(),
      });

      // Handle status update to offline after delay
      setTimeout(async () => {
        const session = this.activeReconnections.get(socket.data.userId);
        if (session && !session.reconnectedAt) {
          const statusEvents = this.getStatusEvents();
          if (statusEvents) {
            statusEvents.setUserOffline(socket.data.userId);
          }
        }
      }, 30000); // 30 seconds grace period

    } catch (error) {
      console.error('Error notifying disconnection:', error);
    }
  }

  private async restoreTimerState(userId: string): Promise<any> {
    try {
      // Get timer state from timer service
      const timerService = this.getTimerEvents();
      if (timerService) {
        return await timerService.getTimerState(userId);
      }
      return null;
    } catch (error) {
      console.error('Error restoring timer state:', error);
      return null;
    }
  }

  private async restoreUserStatus(userId: string): Promise<any> {
    try {
      const statusEvents = this.getStatusEvents();
      if (statusEvents) {
        return statusEvents.getUserStatus(userId);
      }
      return null;
    } catch (error) {
      console.error('Error restoring user status:', error);
      return null;
    }
  }

  private async restoreTaskSubscriptions(userId: string): Promise<string[]> {
    try {
      const taskEvents = this.getTaskEvents();
      if (taskEvents) {
        // This would need to be implemented in TaskEvents
        return []; // Placeholder
      }
      return [];
    } catch (error) {
      console.error('Error restoring task subscriptions:', error);
      return [];
    }
  }

  private async restoreAttendanceSession(userId: string): Promise<any> {
    try {
      return await AttendanceService.getCurrentSession(userId, 'ADMIN', userId);
    } catch (error) {
      console.error('Error restoring attendance session:', error);
      return null;
    }
  }

  private async restoreRoomMemberships(socket: AuthenticatedSocket, userId: string): Promise<void> {
    try {
      // Rejoin default rooms
      await socket.join(`user:${userId}`);
      await socket.join(`role:${socket.data.role}`);
      await socket.join('presence');

      if (socket.data.departmentId) {
        await socket.join(`department:${socket.data.departmentId}`);
      }

      if (socket.data.teamId) {
        await socket.join(`team:${socket.data.teamId}`);
      }

      // Rejoin task rooms
      const taskSubscriptions = this.pendingData.get(userId)?.taskSubscriptions || [];
      for (const taskId of taskSubscriptions) {
        await socket.join(`task:${taskId}`);
      }
    } catch (error) {
      console.error('Error restoring room memberships:', error);
    }
  }

  private async getTimerState(userId: string): Promise<any> {
    try {
      const timerEvents = this.getTimerEvents();
      if (timerEvents) {
        return await timerEvents.getTimerState(userId);
      }
      return null;
    } catch (error) {
      console.error('Error getting timer state:', error);
      return null;
    }
  }

  private async getUserStatus(userId: string): Promise<any> {
    try {
      const statusEvents = this.getStatusEvents();
      if (statusEvents) {
        return statusEvents.getUserStatus(userId);
      }
      return null;
    } catch (error) {
      console.error('Error getting user status:', error);
      return null;
    }
  }

  private async getTaskSubscriptions(userId: string): Promise<string[]> {
    try {
      const taskEvents = this.getTaskEvents();
      if (taskEvents) {
        // This would need to be implemented in TaskEvents
        return []; // Placeholder
      }
      return [];
    } catch (error) {
      console.error('Error getting task subscriptions:', error);
      return [];
    }
  }

  private getRoomMemberships(userId: string): string[] {
    try {
      // Get room memberships from socket adapter
      const rooms: string[] = [];
      // This would need access to socket adapter
      return rooms;
    } catch (error) {
      console.error('Error getting room memberships:', error);
      return [];
    }
  }

  private async getUserSockets(userId: string): Promise<AuthenticatedSocket[]> {
    try {
      const sockets = await this.io.fetchSockets();
      return sockets.filter((socket: AuthenticatedSocket) => socket.data.userId === userId);
    } catch (error) {
      console.error('Error getting user sockets:', error);
      return [];
    }
  }

  // These methods would need access to the event handlers
  // In practice, these would be injected or accessed through a shared context

  private getTimerEvents(): TimerEvents | null {
    // This would need to be implemented to get the TimerEvents instance
    return null; // Placeholder
  }

  private getStatusEvents(): StatusEvents | null {
    // This would need to be implemented to get the StatusEvents instance
    return null; // Placeholder
  }

  private getTaskEvents(): TaskEvents | null {
    // This would need to be implemented to get the TaskEvents instance
    return null; // Placeholder
  }

  private setupReconnectionMonitoring(): void {
    // Monitor active reconnections and clean up stale sessions
    setInterval(() => {
      this.cleanupStaleReconnections();
    }, 60000); // Every minute
  }

  private cleanupStaleReconnections(): void {
    const now = Date.now();
    const staleThreshold = 10 * 60 * 1000; // 10 minutes

    for (const [userId, session] of this.activeReconnections.entries()) {
      if (now - session.disconnectedAt.getTime() > staleThreshold) {
        console.log(`Cleaning up stale reconnection session for user ${userId}`);
        this.activeReconnections.delete(userId);
        this.reconnectAttempts.delete(userId);
        this.pendingData.delete(userId);
      }
    }
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Reconnection Handler...');

    // Clean up all active reconnections
    for (const [userId, session] of this.activeReconnections.entries()) {
      this.io.to(`user:${userId}`).emit('reconnection:shutdown', {
        message: 'Server is shutting down',
        disconnectedAt: session.disconnectedAt,
      });
    }

    // Clear all data
    this.activeReconnections.clear();
    this.reconnectAttempts.clear();
    this.pendingData.clear();

    console.log('Reconnection Handler shutdown complete');
  }
}