import { Server as SocketIOServer, Socket } from 'socket.io';
import { AuthenticatedSocket } from './socket.server';
import { EmployeeModel } from '../models/employee.model';
import { AttendanceService } from '../services/attendance.service';
import { TimerService } from '../services/timer.service';

export interface ConnectionData {
  userId: string;
  socketId: string;
  connectedAt: Date;
  lastActivity: Date;
  userAgent?: string;
  ip?: string;
  location?: {
    latitude: number;
    longitude: number;
    address?: string;
  };
}

export interface RoomInfo {
  name: string;
  type: 'user' | 'role' | 'department' | 'team' | 'project' | 'custom';
  members: Set<string>;
  createdAt: Date;
  createdBy?: string;
  metadata?: any;
}

export class ConnectionHandler {
  private connectedUsers = new Map<string, ConnectionData>();
  private rooms = new Map<string, RoomInfo>();
  private userSockets = new Map<string, Set<string>>(); // userId -> socketIds
  private socketUsers = new Map<string, string>(); // socketId -> userId

  constructor(private io: SocketIOServer) {
    this.initializeSystemRooms();
  }

  /**
   * Handle new socket connection
   */
  async handleConnection(socket: AuthenticatedSocket): Promise<void> {
    try {
      const userId = socket.data.userId;
      const socketId = socket.id;

      // Record connection
      const connectionData: ConnectionData = {
        userId,
        socketId,
        connectedAt: new Date(),
        lastActivity: new Date(),
        userAgent: socket.handshake.headers['user-agent'],
        ip: socket.handshake.address,
      };

      this.connectedUsers.set(userId, connectionData);

      // Track socket to user mapping
      if (!this.userSockets.has(userId)) {
        this.userSockets.set(userId, new Set());
      }
      this.userSockets.get(userId)!.add(socketId);
      this.socketUsers.set(socketId, userId);

      // Notify other users of new connection
      this.broadcastUserStatus(userId, 'online', socket.data);

      // Join presence tracking
      await this.joinPresenceTracking(socket);

      // Start or resume timer if user has active session
      await this.handleUserActiveSession(socket);

      // Send initial connection data to user
      socket.emit('connection:established', {
        socketId,
        userId,
        connectedAt: connectionData.connectedAt,
        rooms: Array.from(socket.rooms),
        presence: await this.getPresenceData(),
      });

      console.log(`User connected: ${socket.data.email} (${userId}) with socket ${socketId}`);
    } catch (error) {
      console.error('Error handling connection:', error);
      socket.emit('connection:error', { message: 'Connection setup failed' });
    }
  }

  /**
   * Handle socket disconnection
   */
  async handleDisconnection(socket: AuthenticatedSocket, reason: string): Promise<void> {
    try {
      const userId = socket.data.userId;
      const socketId = socket.id;

      // Clean up mappings
      this.socketUsers.delete(socketId);
      if (this.userSockets.has(userId)) {
        this.userSockets.get(userId)!.delete(socketId);
        if (this.userSockets.get(userId)!.size === 0) {
          this.userSockets.delete(userId);
          this.connectedUsers.delete(userId);

          // Notify others of disconnection
          this.broadcastUserStatus(userId, 'offline', socket.data);

          // Handle disconnection for attendance system
          await this.handleUserDisconnection(userId, reason);
        }
      }

      // Clean up user presence from rooms
      await this.cleanupUserPresence(userId);

      console.log(`User disconnected: ${socket.data.email} (${reason})`);
    } catch (error) {
      console.error('Error handling disconnection:', error);
    }
  }

  /**
   * Handle socket errors
   */
  handleSocketError(socket: AuthenticatedSocket, error: Error): void {
    try {
      const userId = socket.data.userId;

      // Log error
      console.error(`Socket error for user ${socket.data.email}:`, error);

      // Notify user about error
      socket.emit('socket:error', {
        error: error.message,
        code: 'SOCKET_ERROR',
        timestamp: new Date().toISOString(),
      });

      // Clean up if this is a critical error
      if (this.isCriticalError(error)) {
        this.handleDisconnection(socket, 'error');
      }
    } catch (error) {
      console.error('Error handling socket error:', error);
    }
  }

  /**
   * Join presence tracking room
   */
  async joinPresenceTracking(socket: AuthenticatedSocket): Promise<void> {
    try {
      // Join presence room for real-time updates
      await socket.join('presence');

      // Update presence status
      const presenceData = {
        userId: socket.data.userId,
        status: 'online',
        socketId: socket.id,
        connectedAt: socket.data.connectedAt,
        lastActivity: new Date(),
      };

      // Broadcast presence update
      socket.to('presence').emit('presence:connected', presenceData);
    } catch (error) {
      console.error('Error joining presence tracking:', error);
    }
  }

  /**
   * Handle user's active attendance session
   */
  async handleUserActiveSession(socket: AuthenticatedSocket): Promise<void> {
    try {
      const userId = socket.data.userId;

      // Check if user has an active attendance session
      const currentSession = await AttendanceService.getCurrentSession(
        userId,
        socket.data.role,
        userId
      );

      if (currentSession) {
        // Resume timer tracking
        TimerService.startTimer(currentSession.id, currentSession);

        // Send current session data
        socket.emit('session:active', {
          session: currentSession,
          timerState: TimerService.getTimerState(currentSession.id),
        });

        // Notify relevant users about active session
        this.broadcastSessionActivity(userId, 'resumed', currentSession);
      }
    } catch (error) {
      console.error('Error handling user active session:', error);
    }
  }

  /**
   * Handle user disconnection for attendance system
   */
  async handleUserDisconnection(userId: string, reason: string): Promise<void> {
    try {
      // Start automatic break for attendance system
      await AttendanceService.handleDisconnection(userId);
    } catch (error) {
      console.error('Error handling user disconnection for attendance:', error);
    }
  }

  /**
   * Create custom room
   */
  async createRoom(
    creatorId: string,
    roomData: {
      name: string;
      type: 'project' | 'custom';
      metadata?: any;
      isPrivate?: boolean;
    }
  ): Promise<RoomInfo> {
    try {
      const roomId = `room:${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      const room: RoomInfo = {
        name: roomData.name,
        type: roomData.type,
        members: new Set([creatorId]),
        createdAt: new Date(),
        createdBy: creatorId,
        metadata: roomData.metadata,
      };

      this.rooms.set(roomId, room);

      // Add creator to room
      const creatorSocket = this.getUserSockets(creatorId);
      if (creatorSocket.size > 0) {
        creatorSocket.forEach(socketId => {
          this.io.to(socketId).socketsJoin(roomId);
        });
      }

      // Broadcast room creation
      this.io.to(`user:${creatorId}`).emit('room:created', {
        roomId,
        room,
      });

      return room;
    } catch (error) {
      console.error('Error creating room:', error);
      throw error;
    }
  }

  /**
   * Join room
   */
  async joinRoom(userId: string, roomId: string, password?: string): Promise<boolean> {
    try {
      const room = this.rooms.get(roomId);
      if (!room) {
        return false;
      }

      // Check room permissions (implement based on room type)
      const canJoin = await this.validateRoomAccess(userId, room, password);
      if (!canJoin) {
        return false;
      }

      // Add user to room
      room.members.add(userId);
      this.rooms.set(roomId, room);

      // Make all user sockets join room
      const userSocketIds = this.getUserSockets(userId);
      userSocketIds.forEach(socketId => {
        this.io.sockets.sockets.get(socketId)?.join(roomId);
      });

      // Notify room members
      const userInfo = await this.getUserInfo(userId);
      this.io.to(roomId).emit('room:user_joined', {
        roomId,
        user: userInfo,
        timestamp: new Date().toISOString(),
      });

      return true;
    } catch (error) {
      console.error('Error joining room:', error);
      return false;
    }
  }

  /**
   * Leave room
   */
  async leaveRoom(userId: string, roomId: string): Promise<boolean> {
    try {
      const room = this.rooms.get(roomId);
      if (!room || !room.members.has(userId)) {
        return false;
      }

      // Remove user from room
      room.members.delete(userId);

      // If room is empty, remove it
      if (room.members.size === 0) {
        this.rooms.delete(roomId);
      } else {
        this.rooms.set(roomId, room);
      }

      // Make all user sockets leave room
      const userSocketIds = this.getUserSockets(userId);
      userSocketIds.forEach(socketId => {
        this.io.sockets.sockets.get(socketId)?.leave(roomId);
      });

      // Notify remaining room members
      this.io.to(roomId).emit('room:user_left', {
        roomId,
        userId,
        timestamp: new Date().toISOString(),
      });

      return true;
    } catch (error) {
      console.error('Error leaving room:', error);
      return false;
    }
  }

  /**
   * Get room information
   */
  async getRoomInfo(roomId: string): Promise<RoomInfo | null> {
    return this.rooms.get(roomId) || null;
  }

  /**
   * Get user's rooms
   */
  async getUserRooms(userId: string): Promise<RoomInfo[]> {
    const userRooms: RoomInfo[] = [];

    for (const [roomId, room] of this.rooms.entries()) {
      if (room.members.has(userId)) {
        userRooms.push(room);
      }
    }

    return userRooms;
  }

  /**
   * Get connected users in room
   */
  async getRoomMembers(roomId: string): Promise<any[]> {
    const room = this.rooms.get(roomId);
    if (!room) {
      return [];
    }

    const members: any[] = [];
    for (const userId of room.members) {
      const userInfo = await this.getUserInfo(userId);
      if (userInfo) {
        members.push(userInfo);
      }
    }

    return members;
  }

  /**
   * Get all connected users
   */
  async getConnectedUsers(): Promise<any[]> {
    const users: any[] = [];

    for (const [userId, connectionData] of this.connectedUsers.entries()) {
      const userInfo = await this.getUserInfo(userId);
      if (userInfo) {
        users.push({
          ...userInfo,
          socketId: connectionData.socketId,
          connectedAt: connectionData.connectedAt,
          lastActivity: connectionData.lastActivity,
          userAgent: connectionData.userAgent,
          ip: connectionData.ip,
          status: this.userSockets.has(userId) ? 'online' : 'offline',
        });
      }
    }

    return users;
  }

  /**
   * Get presence data
   */
  async getPresenceData(): Promise<any> {
    const presence: any = {};

    for (const [userId, connectionData] of this.connectedUsers.entries()) {
      const userInfo = await this.getUserInfo(userId);
      if (userInfo) {
        presence[userId] = {
          ...userInfo,
          status: 'online',
          connectedAt: connectionData.connectedAt,
          lastActivity: connectionData.lastActivity,
          socketCount: this.userSockets.get(userId)?.size || 0,
        };
      }
    }

    return presence;
  }

  /**
   * Update user activity
   */
  updateUserActivity(socketId: string): void {
    const userId = this.socketUsers.get(socketId);
    if (userId && this.connectedUsers.has(userId)) {
      const connectionData = this.connectedUsers.get(userId)!;
      connectionData.lastActivity = new Date();
      this.connectedUsers.set(userId, connectionData);
    }
  }

  /**
   * Get connection statistics
   */
  getConnectionStats(): any {
    return {
      totalConnections: this.connectedUsers.size,
      totalSockets: this.socketUsers.size,
      totalRooms: this.rooms.size,
      averageSocketsPerUser: this.connectedUsers.size > 0 ?
        this.socketUsers.size / this.connectedUsers.size : 0,
      roomDistribution: this.getRoomDistribution(),
    };
  }

  // Private helper methods

  private initializeSystemRooms(): void {
    // Initialize system rooms that always exist
    const systemRooms = [
      { name: 'general', type: 'system' },
      { name: 'presence', type: 'system' },
      { name: 'notifications', type: 'system' },
    ];

    systemRooms.forEach(room => {
      this.rooms.set(room.name, {
        name: room.name,
        type: room.type as any,
        members: new Set(),
        createdAt: new Date(),
      });
    });
  }

  private broadcastUserStatus(userId: string, status: 'online' | 'offline', userData: any): void {
    const presenceUpdate = {
      userId,
      status,
      user: {
        id: userId,
        email: userData.email,
        role: userData.role,
        departmentId: userData.departmentId,
        teamId: userData.teamId,
      },
      timestamp: new Date().toISOString(),
    };

    // Broadcast to relevant rooms
    this.io.to('presence').emit('presence:updated', presenceUpdate);

    if (userData.departmentId) {
      this.io.to(`department:${userData.departmentId}`).emit('presence:updated', presenceUpdate);
    }

    if (userData.teamId) {
      this.io.to(`team:${userData.teamId}`).emit('presence:updated', presenceUpdate);
    }

    // Broadcast to role room
    this.io.to(`role:${userData.role}`).emit('presence:updated', presenceUpdate);
  }

  private broadcastSessionActivity(userId: string, activity: string, sessionData: any): void {
    const activityData = {
      userId,
      activity,
      session: {
        id: sessionData.id,
        loginTime: sessionData.loginTime,
        state: sessionData.lastKnownState,
      },
      timestamp: new Date().toISOString(),
    };

    // Broadcast to relevant rooms
    if (sessionData.employee?.departmentId) {
      this.io.to(`department:${sessionData.employee.departmentId}`).emit('session:activity', activityData);
    }

    if (sessionData.employee?.teamId) {
      this.io.to(`team:${sessionData.employee.teamId}`).emit('session:activity', activityData);
    }

    // Broadcast to admin room
    this.io.to('role:ADMIN').emit('session:activity', activityData);
  }

  private async getUserInfo(userId: string): Promise<any> {
    try {
      const employee = await EmployeeModel.findById(userId);
      if (!employee) {
        return null;
      }

      return {
        id: employee.id,
        email: employee.email,
        firstName: employee.firstName,
        lastName: employee.lastName,
        role: employee.role,
        department: employee.department,
        team: employee.team,
        shift: employee.shift,
        profileImage: employee.profileImage,
        isActive: employee.isActive,
      };
    } catch (error) {
      console.error('Error getting user info:', error);
      return null;
    }
  }

  private getUserSockets(userId: string): Set<string> {
    return this.userSockets.get(userId) || new Set();
  }

  private async cleanupUserPresence(userId: string): Promise<void> {
    // Remove user from custom rooms
    const userRooms = await this.getUserRooms(userId);
    for (const room of userRooms) {
      if (room.type !== 'user' && room.type !== 'role') {
        await this.leaveRoom(userId, room.name);
      }
    }
  }

  private async validateRoomAccess(userId: string, room: RoomInfo, password?: string): Promise<boolean> {
    // Implement room access validation based on room type
    switch (room.type) {
      case 'project':
        // Check if user is part of project team
        return true; // Placeholder
      case 'custom':
        // Check password or invitation
        return !room.metadata?.private || password === room.metadata?.password;
      default:
        return true;
    }
  }

  private isCriticalError(error: Error): boolean {
    // Define what constitutes a critical error
    const criticalErrors = [
      'ECONNRESET',
      'ETIMEDOUT',
      'ENOTFOUND',
    ];

    return criticalErrors.some(criticalError =>
      error.message.includes(criticalError) || error.name.includes(criticalError)
    );
  }

  private getRoomDistribution(): Record<string, number> {
    const distribution: Record<string, number> = {};

    for (const room of this.rooms.values()) {
      distribution[room.type] = (distribution[room.type] || 0) + 1;
    }

    return distribution;
  }

  /**
   * Clean up inactive connections
   */
  cleanupInactiveConnections(): void {
    const now = new Date();
    const inactiveThreshold = 5 * 60 * 1000; // 5 minutes

    for (const [userId, connectionData] of this.connectedUsers.entries()) {
      if (now.getTime() - connectionData.lastActivity.getTime() > inactiveThreshold) {
        console.log(`Cleaning up inactive connection for user ${userId}`);
        // This would typically trigger disconnection
      }
    }
  }

  /**
   * Get connection health metrics
   */
  getHealthMetrics(): any {
    const now = new Date();
    const recentConnections = Array.from(this.connectedUsers.values())
      .filter(conn => now.getTime() - conn.connectedAt.getTime() < 60000) // Last minute
      .length;

    return {
      totalConnections: this.connectedUsers.size,
      totalSockets: this.socketUsers.size,
      recentConnections,
      totalRooms: this.rooms.size,
      averageSocketsPerUser: this.connectedUsers.size > 0 ?
        this.socketUsers.size / this.connectedUsers.size : 0,
      uptime: process.uptime(),
      memoryUsage: process.memoryUsage(),
    };
  }
}