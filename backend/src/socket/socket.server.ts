import { Server as HTTPServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { AuthService } from '../services/auth.service';
import { EmployeeModel } from '../models/employee.model';
import { ConnectionHandler } from './connection.handler';
import { TimerEvents } from './timer.events';
import { StatusEvents } from './status.events';
import { ScreenShareEvents } from './screenshare.events';
import { TaskEvents } from './task.events';
import { ReconnectionHandler } from './reconnection.handler';

export interface SocketData {
  userId: string;
  employeeId: string;
  role: string;
  email: string;
  departmentId?: string;
  teamId?: string;
  socketId: string;
  connectedAt: Date;
}

export interface AuthenticatedSocket extends Socket {
  data: SocketData;
  rooms: Set<string>;
}

export class SocketServer {
  private static instance: SocketServer;
  private io: SocketIOServer;
  private connectionHandler: ConnectionHandler;
  private timerEvents: TimerEvents;
  private statusEvents: StatusEvents;
  private screenShareEvents: ScreenShareEvents;
  private taskEvents: TaskEvents;
  private reconnectionHandler: ReconnectionHandler;

  private constructor(server: HTTPServer) {
    this.io = new SocketIOServer(server, {
      cors: {
        origin: process.env.FRONTEND_URL || 'http://localhost:3000',
        methods: ['GET', 'POST'],
        credentials: true,
      },
      transports: ['websocket', 'polling'],
      pingTimeout: 60000,
      pingInterval: 25000,
    });

    this.setupMiddleware();
    this.setupEventHandlers();
    this.initializeServices();
  }

  public static getInstance(server?: HTTPServer): SocketServer {
    if (!SocketServer.instance) {
      if (!server) {
        throw new Error('HTTP server instance is required for first initialization');
      }
      SocketServer.instance = new SocketServer(server);
    }
    return SocketServer.instance;
  }

  private setupMiddleware(): void {
    // Authentication middleware
    this.io.use(async (socket: AuthenticatedSocket, next) => {
      try {
        const token = socket.handshake.auth.token;
        if (!token) {
          return next(new Error('Authentication token required'));
        }

        // Verify JWT token
        const payload = AuthService.verifyToken(token);

        // Get employee details
        const employee = await EmployeeModel.findById(payload.userId);
        if (!employee || !employee.isActive) {
          return next(new Error('Invalid or inactive employee'));
        }

        // Attach user data to socket
        socket.data = {
          userId: payload.userId,
          employeeId: employee.id,
          role: employee.role,
          email: employee.email,
          departmentId: employee.departmentId,
          teamId: employee.teamId,
          socketId: socket.id,
          connectedAt: new Date(),
        };

        // Initialize rooms set for this socket
        socket.rooms = new Set();

        console.log(`Socket authenticated: ${employee.email} (${employee.role})`);
        next();
      } catch (error) {
        console.error('Socket authentication error:', error);
        next(new Error('Authentication failed'));
      }
    });

    // Room management middleware
    this.io.use(async (socket: AuthenticatedSocket, next) => {
      try {
        // Join default rooms based on user role and associations
        await this.joinDefaultRooms(socket);
        next();
      } catch (error) {
        console.error('Room management error:', error);
        next(error);
      }
    });

    // Rate limiting middleware
    this.io.use(async (socket: AuthenticatedSocket, next) => {
      try {
        // Implement rate limiting per user
        const rateLimitKey = `rate_limit_${socket.data.userId}`;
        // This would typically use Redis or similar for distributed rate limiting
        next();
      } catch (error) {
        console.error('Rate limiting error:', error);
        next(error);
      }
    });
  }

  private setupEventHandlers(): void {
    this.io.on('connection', async (socket: AuthenticatedSocket) => {
      console.log(`Socket connected: ${socket.data.email} (${socket.id})`);

      // Handle connection through connection handler
      await this.connectionHandler.handleConnection(socket);

      // Setup event listeners
      this.setupSocketEventListeners(socket);

      // Handle disconnection
      socket.on('disconnect', async (reason) => {
        console.log(`Socket disconnected: ${socket.data.email} (${reason})`);
        await this.connectionHandler.handleDisconnection(socket, reason);
      });

      // Handle reconnection attempts
      socket.on('reconnect_attempt', (attemptNumber) => {
        console.log(`Reconnection attempt ${attemptNumber} for ${socket.data.email}`);
        this.reconnectionHandler.handleReconnectionAttempt(socket, attemptNumber);
      });

      // Handle errors
      socket.on('error', (error) => {
        console.error(`Socket error for ${socket.data.email}:`, error);
        this.handleSocketError(socket, error);
      });
    });
  }

  private setupSocketEventListeners(socket: AuthenticatedSocket): void {
    // Timer events
    socket.on('timer:start', (data) => this.timerEvents.handleTimerStart(socket, data));
    socket.on('timer:pause', (data) => this.timerEvents.handleTimerPause(socket, data));
    socket.on('timer:resume', (data) => this.timerEvents.handleTimerResume(socket, data));
    socket.on('timer:sync', () => this.timerEvents.handleTimerSync(socket));

    // Status events
    socket.on('status:update', (data) => this.statusEvents.handleStatusUpdate(socket, data));
    socket.on('status:away', (data) => this.statusEvents.handleAwayStatus(socket, data));
    socket.on('status:available', () => this.statusEvents.handleAvailableStatus(socket));

    // Screen sharing events
    socket.on('screenshare:request', (data) => this.screenShareEvents.handleScreenShareRequest(socket, data));
    socket.on('screenshare:response', (data) => this.screenShareEvents.handleScreenShareResponse(socket, data));
    socket.on('screenshare:start', (data) => this.screenShareEvents.handleScreenShareStart(socket, data));
    socket.on('screenshare:stop', () => this.screenShareEvents.handleScreenShareStop(socket));
    socket.on('screenshare:heartbeat', (data) => this.screenShareEvents.handleScreenShareHeartbeat(socket, data));

    // Task events
    socket.on('task:assign', (data) => this.taskEvents.handleTaskAssign(socket, data));
    socket.on('task:update', (data) => this.taskEvents.handleTaskUpdate(socket, data));
    socket.on('task:complete', (data) => this.taskEvents.handleTaskComplete(socket, data));
    socket.on('task:comment', (data) => this.taskEvents.handleTaskComment(socket, data));

    // Room management events
    socket.on('room:join', (data) => this.handleRoomJoin(socket, data));
    socket.on('room:leave', (data) => this.handleRoomLeave(socket, data));
    socket.on('room:members', (data) => this.handleRoomMembers(socket, data));

    // Admin events
    if (socket.data.role === 'ADMIN') {
      socket.on('admin:broadcast', (data) => this.handleAdminBroadcast(socket, data));
      socket.on('admin:monitor', (data) => this.handleAdminMonitor(socket, data));
      socket.on('admin:disconnect_user', (data) => this.handleAdminDisconnectUser(socket, data));
    }

    // Presence events
    socket.on('presence:update', (data) => this.handlePresenceUpdate(socket, data));
    socket.on('presence:get_status', (data) => this.handlePresenceGetStatus(socket, data));
  }

  private async joinDefaultRooms(socket: AuthenticatedSocket): Promise<void> {
    // Join personal room
    await socket.join(`user:${socket.data.userId}`);
    socket.rooms.add(`user:${socket.data.userId}`);

    // Join role-based room
    await socket.join(`role:${socket.data.role}`);
    socket.rooms.add(`role:${socket.data.role}`);

    // Join department room if applicable
    if (socket.data.departmentId) {
      await socket.join(`department:${socket.data.departmentId}`);
      socket.rooms.add(`department:${socket.data.departmentId}`);
    }

    // Join team room if applicable
    if (socket.data.teamId) {
      await socket.join(`team:${socket.data.teamId}`);
      socket.rooms.add(`team:${socket.data.teamId}`);
    }

    // Join general room
    await socket.join('general');
    socket.rooms.add('general');
  }

  private async handleRoomJoin(socket: AuthenticatedSocket, data: { room: string; password?: string }): Promise<void> {
    try {
      const { room, password } = data;

      // Validate room access
      const canJoin = await this.validateRoomAccess(socket, room, password);
      if (!canJoin) {
        socket.emit('room:join_error', { message: 'Access denied to this room' });
        return;
      }

      await socket.join(room);
      socket.rooms.add(room);

      socket.emit('room:joined', { room });

      // Notify others in the room
      socket.to(room).emit('room:user_joined', {
        user: {
          id: socket.data.userId,
          email: socket.data.email,
          role: socket.data.role,
        },
        room,
      });
    } catch (error) {
      console.error('Error joining room:', error);
      socket.emit('room:join_error', { message: 'Failed to join room' });
    }
  }

  private async handleRoomLeave(socket: AuthenticatedSocket, data: { room: string }): Promise<void> {
    try {
      const { room } = data;

      // Don't allow leaving default rooms
      const defaultRooms = [
        `user:${socket.data.userId}`,
        `role:${socket.data.role}`,
        'general',
      ];

      if (defaultRooms.includes(room)) {
        socket.emit('room:leave_error', { message: 'Cannot leave default rooms' });
        return;
      }

      await socket.leave(room);
      socket.rooms.delete(room);

      socket.emit('room:left', { room });

      // Notify others in the room
      socket.to(room).emit('room:user_left', {
        user: {
          id: socket.data.userId,
          email: socket.data.email,
          role: socket.data.role,
        },
        room,
      });
    } catch (error) {
      console.error('Error leaving room:', error);
      socket.emit('room:leave_error', { message: 'Failed to leave room' });
    }
  }

  private async handleRoomMembers(socket: AuthenticatedSocket, data: { room: string }): Promise<void> {
    try {
      const { room } = data;

      // Check if user has access to this room
      if (!socket.rooms.has(room)) {
        socket.emit('room:members_error', { message: 'Not a member of this room' });
        return;
      }

      // Get room members
      const sockets = await this.io.in(room).fetchSockets();
      const members = sockets.map((s: AuthenticatedSocket) => ({
        id: s.data.userId,
        email: s.data.email,
        role: s.data.role,
        socketId: s.id,
        connectedAt: s.data.connectedAt,
      }));

      socket.emit('room:members', { room, members });
    } catch (error) {
      console.error('Error getting room members:', error);
      socket.emit('room:members_error', { message: 'Failed to get room members' });
    }
  }

  private async handleAdminBroadcast(socket: AuthenticatedSocket, data: { event: string; message: any; target?: string }): Promise<void> {
    try {
      const { event, message, target } = data;

      let targetRoom = 'general';
      if (target) {
        targetRoom = target;
      }

      this.io.to(targetRoom).emit('admin:broadcast', {
        event,
        message,
        from: {
          id: socket.data.userId,
          email: socket.data.email,
          role: socket.data.role,
        },
        timestamp: new Date().toISOString(),
      });

      socket.emit('admin:broadcast_sent', { targetRoom, event });
    } catch (error) {
      console.error('Error in admin broadcast:', error);
      socket.emit('admin:broadcast_error', { message: 'Failed to send broadcast' });
    }
  }

  private async handleAdminMonitor(socket: AuthenticatedSocket, data: { target?: string }): Promise<void> {
    try {
      const { target } = data;

      let monitorData = {
        totalConnections: this.io.engine.clientsCount,
        connectedUsers: await this.getConnectedUsersCount(),
        rooms: await this.getRoomsInfo(),
      };

      if (target) {
        monitorData.target = target;
        monitorData.targetInfo = await this.getTargetInfo(target);
      }

      socket.emit('admin:monitor_data', monitorData);
    } catch (error) {
      console.error('Error in admin monitor:', error);
      socket.emit('admin:monitor_error', { message: 'Failed to get monitor data' });
    }
  }

  private async handleAdminDisconnectUser(socket: AuthenticatedSocket, data: { userId: string; reason?: string }): Promise<void> {
    try {
      const { userId, reason } = data;

      // Find user's sockets
      const userSockets = await this.getUserSockets(userId);

      if (userSockets.length === 0) {
        socket.emit('admin:disconnect_error', { message: 'User not found or not connected' });
        return;
      }

      // Disconnect user's sockets
      userSockets.forEach((userSocket: AuthenticatedSocket) => {
        userSocket.emit('force_disconnect', { reason: reason || 'Disconnected by administrator' });
        userSocket.disconnect(true);
      });

      socket.emit('admin:disconnect_success', { userId, disconnectedSockets: userSockets.length });
    } catch (error) {
      console.error('Error disconnecting user:', error);
      socket.emit('admin:disconnect_error', { message: 'Failed to disconnect user' });
    }
  }

  private async handlePresenceUpdate(socket: AuthenticatedSocket, data: { status: 'online' | 'away' | 'busy' | 'offline'; metadata?: any }): Promise<void> {
    try {
      const { status, metadata } = data;

      // Update presence in database (would be implemented with presence service)
      const presenceData = {
        userId: socket.data.userId,
        status,
        socketId: socket.id,
        lastSeen: new Date(),
        metadata: metadata || {},
      };

      // Broadcast presence update to relevant rooms
      socket.to(`department:${socket.data.departmentId}`).emit('presence:updated', {
        userId: socket.data.userId,
        status,
        metadata,
        timestamp: new Date().toISOString(),
      });

      socket.to(`team:${socket.data.teamId}`).emit('presence:updated', {
        userId: socket.data.userId,
        status,
        metadata,
        timestamp: new Date().toISOString(),
      });

      socket.emit('presence:updated', { status, success: true });
    } catch (error) {
      console.error('Error updating presence:', error);
      socket.emit('presence:update_error', { message: 'Failed to update presence' });
    }
  }

  private async handlePresenceGetStatus(socket: AuthenticatedSocket, data: { userIds?: string[] }): Promise<void> {
    try {
      const { userIds } = data;

      // Get presence status for specified users or all users in user's rooms
      const presenceStatus = await this.getPresenceStatus(userIds);

      socket.emit('presence:status', presenceStatus);
    } catch (error) {
      console.error('Error getting presence status:', error);
      socket.emit('presence:status_error', { message: 'Failed to get presence status' });
    }
  }

  private async validateRoomAccess(socket: AuthenticatedSocket, room: string, password?: string): Promise<boolean> {
    // Implement room access validation logic
    // This would check room permissions, passwords, etc.
    return true; // Placeholder
  }

  private async getConnectedUsersCount(): Promise<number> {
    // Get count of connected users (excluding duplicates)
    const sockets = await this.io.fetchSockets();
    const uniqueUsers = new Set();

    sockets.forEach((socket: AuthenticatedSocket) => {
      if (socket.data.userId) {
        uniqueUsers.add(socket.data.userId);
      }
    });

    return uniqueUsers.size;
  }

  private async getRoomsInfo(): Promise<any[]> {
    // Get information about active rooms
    const rooms = Array.from(this.io.sockets.adapter.rooms.entries());
    return rooms.map(([name, sockets]) => ({
      name,
      memberCount: sockets.size,
      members: Array.from(sockets),
    }));
  }

  private async getTargetInfo(target: string): Promise<any> {
    // Get detailed information about a target (room, user, etc.)
    return { target }; // Placeholder
  }

  private async getUserSockets(userId: string): Promise<AuthenticatedSocket[]> {
    const sockets = await this.io.fetchSockets();
    return sockets.filter((socket: AuthenticatedSocket) => socket.data.userId === userId);
  }

  private async getPresenceStatus(userIds?: string[]): Promise<any[]> {
    // Get presence status from database
    return []; // Placeholder
  }

  private handleSocketError(socket: AuthenticatedSocket, error: Error): void {
    console.error(`Socket error for ${socket.data.email}:`, error);

    // Emit error to client
    socket.emit('socket:error', {
      message: error.message,
      code: 'SOCKET_ERROR',
    });

    // Handle cleanup if needed
    this.connectionHandler.handleSocketError(socket, error);
  }

  private initializeServices(): void {
    this.connectionHandler = new ConnectionHandler(this.io);
    this.timerEvents = new TimerEvents(this.io);
    this.statusEvents = new StatusEvents(this.io);
    this.screenShareEvents = new ScreenShareEvents(this.io);
    this.taskEvents = new TaskEvents(this.io);
    this.reconnectionHandler = new ReconnectionHandler(this.io);
  }

  // Public methods for external access
  public getIO(): SocketIOServer {
    return this.io;
  }

  public emitToRoom(room: string, event: string, data: any): void {
    this.io.to(room).emit(event, data);
  }

  public emitToUser(userId: string, event: string, data: any): void {
    this.io.to(`user:${userId}`).emit(event, data);
  }

  public emitToRole(role: string, event: string, data: any): void {
    this.io.to(`role:${role}`).emit(event, data);
  }

  public emitToDepartment(departmentId: string, event: string, data: any): void {
    this.io.to(`department:${departmentId}`).emit(event, data);
  }

  public emitToTeam(teamId: string, event: string, data: any): void {
    this.io.to(`team:${teamId}`).emit(event, data);
  }

  public async getConnectedUsers(): Promise<any[]> {
    const sockets = await this.io.fetchSockets();
    const users = new Map();

    sockets.forEach((socket: AuthenticatedSocket) => {
      if (socket.data.userId && !users.has(socket.data.userId)) {
        users.set(socket.data.userId, {
          id: socket.data.userId,
          email: socket.data.email,
          role: socket.data.role,
          departmentId: socket.data.departmentId,
          teamId: socket.data.teamId,
          socketId: socket.id,
          connectedAt: socket.data.connectedAt,
          status: 'online',
        });
      }
    });

    return Array.from(users.values());
  }

  public getServerStats(): any {
    return {
      connected: this.io.engine.clientsCount,
      rooms: this.io.sockets.adapter.rooms.size,
      uptime: process.uptime(),
      memory: process.memoryUsage(),
    };
  }

  // Graceful shutdown
  public async shutdown(): Promise<void> {
    console.log('Shutting down Socket.io server...');

    // Notify all connected clients
    this.io.emit('server:shutdown', {
      message: 'Server is shutting down for maintenance',
      timestamp: new Date().toISOString(),
    });

    // Wait for clients to disconnect
    await new Promise(resolve => setTimeout(resolve, 5000));

    // Close server
    this.io.close();
    console.log('Socket.io server shutdown complete');
  }
}