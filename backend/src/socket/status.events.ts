import { Server as SocketIOServer, Socket } from 'socket.io';
import { AuthenticatedSocket } from './socket.server';
import { EmployeeModel } from '../models/employee.model';
import { AttendanceService } from '../services/attendance.service';

export interface StatusUpdate {
  userId: string;
  status: 'online' | 'away' | 'busy' | 'offline' | 'in_meeting' | 'do_not_disturb';
  message?: string;
  until?: Date;
  metadata?: any;
}

export interface StatusBroadcast {
  userId: string;
  status: string;
  message?: string;
  until?: Date;
  metadata?: any;
  userInfo: {
    email: string;
    role: string;
    firstName: string;
    lastName: string;
    department?: any;
    team?: any;
    profileImage?: string;
  };
  timestamp: Date;
}

export interface AwayStatus {
  reason?: string;
  expectedReturn?: Date;
  autoAway?: boolean;
}

export interface PresenceUpdate {
  userId: string;
  presence: 'active' | 'idle' | 'away';
  lastSeen: Date;
  activity?: string;
  location?: {
    latitude: number;
    longitude: number;
    address?: string;
  };
}

export class StatusEvents {
  private userStatuses = new Map<string, StatusUpdate>();
  private presenceData = new Map<string, PresenceUpdate>();
  private awayTimers = new Map<string, NodeJS.Timeout>();
  private lastActivity = new Map<string, Date>();

  constructor(private io: SocketIOServer) {
    this.setupIdleDetection();
  }

  /**
   * Handle status update
   */
  async handleStatusUpdate(socket: AuthenticatedSocket, data: StatusUpdate): Promise<void> {
    try {
      const { userId, status, message, until, metadata } = data;

      // Validate user can update their own status
      if (userId !== socket.data.userId && socket.data.role !== 'ADMIN') {
        socket.emit('status:error', { message: 'Cannot update another user\'s status' });
        return;
      }

      const previousStatus = this.userStatuses.get(userId);
      const statusUpdate: StatusUpdate = {
        userId,
        status,
        message,
        until,
        metadata: {
          ...metadata,
          updatedBy: socket.data.userId,
          updatedAt: new Date(),
        },
      };

      // Update user status
      this.userStatuses.set(userId, statusUpdate);

      // Handle away status
      if (status === 'away') {
        this.handleAwayStatus(userId, socket.data.userId, metadata);
      } else {
        this.clearAwayTimer(userId);
      }

      // Get user info for broadcast
      const userInfo = await this.getUserInfo(userId);
      if (!userInfo) {
        socket.emit('status:error', { message: 'User not found' });
        return;
      }

      // Create status broadcast
      const broadcast: StatusBroadcast = {
        userId,
        status,
        message,
        until,
        metadata: statusUpdate.metadata,
        userInfo,
        timestamp: new Date(),
      };

      // Broadcast status update
      this.broadcastStatusUpdate(broadcast, previousStatus);

      // Send confirmation to user
      socket.emit('status:updated', {
        status: statusUpdate,
        timestamp: new Date(),
      });

      // Update last activity
      this.updateLastActivity(userId);

      console.log(`Status updated for ${userInfo.email}: ${status}`);
    } catch (error) {
      console.error('Error handling status update:', error);
      socket.emit('status:error', { message: 'Failed to update status' });
    }
  }

  /**
   * Handle away status
   */
  async handleAwayStatus(socket: AuthenticatedSocket, data: AwayStatus): Promise<void> {
    try {
      const userId = socket.data.userId;
      const { reason, expectedReturn, autoAway } = data;

      const statusUpdate: StatusUpdate = {
        userId,
        status: 'away',
        message: reason || 'Away',
        until: expectedReturn,
        metadata: {
          autoAway: autoAway || false,
          reason,
          expectedReturn,
          setAt: new Date(),
        },
      };

      this.userStatuses.set(userId, statusUpdate);

      // Set timer to return from away status
      if (expectedReturn) {
        const timerId = setTimeout(() => {
          this.autoReturnFromAway(userId);
        }, expectedReturn.getTime() - Date.now());
        this.awayTimers.set(userId, timerId);
      }

      // Broadcast away status
      const userInfo = await this.getUserInfo(userId);
      if (userInfo) {
        const broadcast: StatusBroadcast = {
          userId,
          status: 'away',
          message: reason,
          until: expectedReturn,
          metadata: statusUpdate.metadata,
          userInfo,
          timestamp: new Date(),
        };

        this.broadcastStatusUpdate(broadcast);
      }

      socket.emit('status:away_set', {
        status: statusUpdate,
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Error handling away status:', error);
      socket.emit('status:error', { message: 'Failed to set away status' });
    }
  }

  /**
   * Handle available status
   */
  async handleAvailableStatus(socket: AuthenticatedSocket): Promise<void> {
    try {
      const userId = socket.data.userId;

      const statusUpdate: StatusUpdate = {
        userId,
        status: 'online',
        message: 'Available',
        metadata: {
          returnedAt: new Date(),
        },
      };

      this.userStatuses.set(userId, statusUpdate);

      // Clear away timer if exists
      this.clearAwayTimer(userId);

      // Broadcast available status
      const userInfo = await this.getUserInfo(userId);
      if (userInfo) {
        const broadcast: StatusBroadcast = {
          userId,
          status: 'online',
          message: 'Available',
          metadata: statusUpdate.metadata,
          userInfo,
          timestamp: new Date(),
        };

        this.broadcastStatusUpdate(broadcast);
      }

      socket.emit('status:available', {
        status: statusUpdate,
        timestamp: new Date(),
      });

      console.log(`User ${userInfo.email} marked as available`);
    } catch (error) {
      console.error('Error handling available status:', error);
      socket.emit('status:error', { message: 'Failed to set available status' });
    }
  }

  /**
   * Handle presence update
   */
  async handlePresenceUpdate(socket: AuthenticatedSocket, data: {
    presence: 'active' | 'idle' | 'away';
    activity?: string;
    location?: any;
  }): Promise<void> {
    try {
      const userId = socket.data.userId;
      const { presence, activity, location } = data;

      const presenceUpdate: PresenceUpdate = {
        userId,
        presence,
        lastSeen: new Date(),
        activity,
        location,
      };

      this.presenceData.set(userId, presenceUpdate);
      this.updateLastActivity(userId);

      // Broadcast presence update to relevant rooms
      this.broadcastPresenceUpdate(presenceUpdate);

      socket.emit('presence:updated', {
        presence: presenceUpdate,
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Error handling presence update:', error);
      socket.emit('presence:error', { message: 'Failed to update presence' });
    }
  }

  /**
   * Get user status
   */
  getUserStatus(userId: string): StatusUpdate | null {
    return this.userStatuses.get(userId) || null;
  }

  /**
   * Get user presence
   */
  getUserPresence(userId: string): PresenceUpdate | null {
    return this.presenceData.get(userId) || null;
  }

  /**
   * Get all active statuses
   */
  getActiveStatuses(): Map<string, StatusBroadcast> {
    const activeStatuses = new Map<string, StatusBroadcast>();

    for (const [userId, statusUpdate] of this.userStatuses.entries()) {
      // Only include non-offline statuses
      if (statusUpdate.status !== 'offline') {
        const userInfo = this.getUserInfoSync(userId);
        if (userInfo) {
          activeStatuses.set(userId, {
            ...statusUpdate,
            userInfo,
            timestamp: new Date(),
          });
        }
      }
    }

    return activeStatuses;
  }

  /**
   * Get department/team statuses
   */
  async getDepartmentStatuses(departmentId?: string): Promise<any> {
    const statuses = {
      online: 0,
      away: 0,
      busy: 0,
      offline: 0,
      byRole: {} as Record<string, number>,
      byTeam: {} as Record<string, number>,
    };

    for (const [userId, statusUpdate] of this.userStatuses.entries()) {
      if (statusUpdate.status === 'offline') continue;

      const userInfo = await this.getUserInfo(userId);
      if (!userInfo) continue;

      if (departmentId && userInfo.department?.id !== departmentId) {
        continue;
      }

      // Count by status
      statuses[statusUpdate.status] = (statuses[statusUpdate.status] || 0) + 1;

      // Count by role
      statuses.byRole[userInfo.role] = (statuses.byRole[userInfo.role] || 0) + 1;

      // Count by team
      if (userInfo.team?.name) {
        statuses.byTeam[userInfo.team.name] = (statuses.byTeam[userInfo.team.name] || 0) + 1;
      }
    }

    return statuses;
  }

  /**
   * Set user offline (called on disconnection)
   */
  setUserOffline(userId: string): void {
    const previousStatus = this.userStatuses.get(userId);

    const statusUpdate: StatusUpdate = {
      userId,
      status: 'offline',
      message: 'Disconnected',
      metadata: {
        disconnectedAt: new Date(),
        previousStatus: previousStatus?.status || 'unknown',
      },
    };

    this.userStatuses.set(userId, statusUpdate);

    // Clean up presence data
    this.presenceData.delete(userId);
    this.lastActivity.delete(userId);
    this.clearAwayTimer(userId);

    // Broadcast offline status
    const userInfo = this.getUserInfoSync(userId);
    if (userInfo) {
      const broadcast: StatusBroadcast = {
        userId,
        status: 'offline',
        message: 'Disconnected',
        metadata: statusUpdate.metadata,
        userInfo,
        timestamp: new Date(),
      };

      this.broadcastStatusUpdate(broadcast, previousStatus);
    }
  }

  /**
   * Auto return from away status
   */
  private autoReturnFromAway(userId: string): void {
    const statusUpdate = this.userStatuses.get(userId);
    if (statusUpdate && statusUpdate.status === 'away') {
      // Check if still away (user hasn't manually returned)
      if (statusUpdate.metadata?.autoAway) {
        this.clearAwayTimer(userId);

        // Set to online
        this.userStatuses.set(userId, {
          ...statusUpdate,
          status: 'online',
          message: 'Automatically returned from away',
          metadata: {
            ...statusUpdate.metadata,
            autoReturn: true,
            returnedAt: new Date(),
          },
        });

        // Broadcast status update
        const userInfo = this.getUserInfoSync(userId);
        if (userInfo) {
          const broadcast: StatusBroadcast = {
            userId,
            status: 'online',
            message: 'Automatically returned from away',
            metadata: statusUpdate.metadata,
            userInfo,
            timestamp: new Date(),
          };

          this.broadcastStatusUpdate(broadcast);
        }
      }
    }
  }

  /**
   * Clear away timer for user
   */
  private clearAwayTimer(userId: string): void {
    const timerId = this.awayTimers.get(userId);
    if (timerId) {
      clearTimeout(timerId);
      this.awayTimers.delete(userId);
    }
  }

  /**
   * Broadcast status update
   */
  private broadcastStatusUpdate(broadcast: StatusBroadcast, previousStatus?: StatusUpdate): void {
    // Broadcast to general room
    this.io.to('presence').emit('status:updated', broadcast);

    // Broadcast to role-based rooms
    this.io.to(`role:${broadcast.userInfo.role}`).emit('status:updated', broadcast);

    // Broadcast to department and team rooms
    if (broadcast.userInfo.departmentId) {
      this.io.to(`department:${broadcast.userInfo.departmentId}`).emit('status:updated', broadcast);
    }

    if (broadcast.userInfo.teamId) {
      this.io.to(`team:${broadcast.userInfo.teamId}`).emit('status:updated', broadcast);
    }

    // Broadcast to admins if status change is significant
    if (this.isSignificantStatusChange(previousStatus?.status, broadcast.status)) {
      this.io.to('role:ADMIN').emit('status:significant_change', {
        user: broadcast.userInfo,
        previousStatus: previousStatus?.status,
        newStatus: broadcast.status,
        timestamp: broadcast.timestamp,
      });
    }
  }

  /**
   * Broadcast presence update
   */
  private broadcastPresenceUpdate(presenceUpdate: PresenceUpdate): void {
    this.io.to('presence').emit('presence:updated', presenceUpdate);

    // Get user info for room targeting
    const userInfo = this.getUserInfoSync(presenceUpdate.userId);
    if (userInfo) {
      // Broadcast to relevant rooms
      if (userInfo.departmentId) {
        this.io.to(`department:${userInfo.departmentId}`).emit('presence:updated', presenceUpdate);
      }

      if (userInfo.teamId) {
        this.io.to(`team:${userInfo.teamId}`).emit('presence:updated', presenceUpdate);
      }
    }
  }

  /**
   * Update last activity timestamp
   */
  private updateLastActivity(userId: string): void {
    this.lastActivity.set(userId, new Date());
  }

  /**
   * Setup idle detection
   */
  private setupIdleDetection(): void {
    // Check for idle users every minute
    setInterval(() => {
      this.checkIdleUsers();
    }, 60 * 1000);
  }

  /**
   * Check for idle users
   */
  private checkIdleUsers(): void {
    const now = Date.now();
    const idleThreshold = 5 * 60 * 1000; // 5 minutes

    for (const [userId, lastActivity] of this.lastActivity.entries()) {
      if (now - lastActivity.getTime() > idleThreshold) {
        const statusUpdate = this.userStatuses.get(userId);
        if (statusUpdate && statusUpdate.status === 'online') {
          // Auto set to away
          this.autoSetAway(userId);
        }
      }
    }
  }

  /**
   * Auto set user to away
   */
  private async autoSetAway(userId: string): Promise<void> {
    try {
      const statusUpdate: StatusUpdate = {
        userId,
        status: 'away',
        message: 'Auto away due to inactivity',
        metadata: {
          autoAway: true,
          setAt: new Date(),
        },
      };

      this.userStatuses.set(userId, statusUpdate);

      // Broadcast status change
      const userInfo = this.getUserInfoSync(userId);
      if (userInfo) {
        const broadcast: StatusBroadcast = {
          userId,
          status: 'away',
          message: 'Auto away due to inactivity',
          metadata: statusUpdate.metadata,
          userInfo,
          timestamp: new Date(),
        };

        this.broadcastStatusUpdate(broadcast);
      }

      console.log(`Auto away for user: ${userInfo?.email}`);
    } catch (error) {
      console.error('Error auto setting away status:', error);
    }
  }

  /**
   * Check if status change is significant
   */
  private isSignificantStatusChange(previousStatus?: string, newStatus?: string): boolean {
    const significantChanges = [
      ['online', 'offline'],
      ['offline', 'online'],
      ['busy', 'online'],
      ['online', 'busy'],
      ['away', 'busy'],
      ['busy', 'away'],
    ];

    return significantChanges.some(([from, to]) =>
      previousStatus === from && newStatus === to
    );
  }

  /**
   * Get user info synchronously
   */
  private getUserInfoSync(userId: string): any {
    // This would ideally use cached data or async methods
    return {
      id: userId,
      email: 'user@example.com',
      role: 'EMPLOYEE',
      firstName: 'John',
      lastName: 'Doe',
    }; // Placeholder
  }

  /**
   * Get user info asynchronously
   */
  private async getUserInfo(userId: string): Promise<any> {
    try {
      const employee = await EmployeeModel.findById(userId);
      if (!employee) {
        return null;
      }

      return {
        id: employee.id,
        email: employee.email,
        role: employee.role,
        firstName: employee.firstName,
        lastName: employee.lastName,
        department: employee.department,
        team: employee.team,
        profileImage: employee.profileImage,
        isActive: employee.isActive,
      };
    } catch (error) {
      console.error('Error getting user info:', error);
      return null;
    }
  }

  /**
   * Get status statistics
   */
  getStatusStatistics(): {
    online: number;
    away: number;
    busy: number;
    offline: number;
    totalUsers: number;
  } {
    const stats = {
      online: 0,
      away: 0,
      busy: 0,
      offline: 0,
      totalUsers: this.userStatuses.size,
    };

    for (const statusUpdate of this.userStatuses.values()) {
      stats[statusUpdate.status] = (stats[statusUpdate.status] || 0) + 1;
    }

    return stats;
  }

  /**
   * Cleanup old data
   */
  cleanup(): void {
    const now = Date.now();
    const staleThreshold = 24 * 60 * 60 * 1000; // 24 hours

    // Clean old status updates
    for (const [userId, statusUpdate] of this.userStatuses.entries()) {
      if (now - statusUpdate.metadata?.updatedAt > staleThreshold) {
        this.userStatuses.delete(userId);
      }
    }

    // Clean old presence data
    for (const [userId, presenceUpdate] of this.userStatuses.entries()) {
      if (now - presenceUpdate.lastSeen.getTime() > staleThreshold) {
        this.presenceData.delete(userId);
      }
    }

    // Clean old activity data
    for (const [userId, lastActivity] of this.lastActivity.entries()) {
      if (now - lastActivity.getTime() > staleThreshold) {
        this.lastActivity.delete(userId);
      }
    }

    // Clear away timers
    for (const [userId, timerId] of this.awayTimers.entries()) {
      clearTimeout(timerId);
    }
    this.awayTimers.clear();
  }
}