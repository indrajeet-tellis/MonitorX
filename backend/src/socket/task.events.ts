import { Server as SocketIOServer, Socket } from 'socket.io';
import { AuthenticatedSocket } from './socket.server';
import { TaskService, Task, TaskStatus, TaskPriority } from '../services/task.service';
import { TaskAssignmentService } from '../services/task-assignment.service';
import { NotificationService } from '../services/notification.service';

export interface TaskAssignData {
  taskId: string;
  assigneeId: string;
  dueDate?: Date;
  priority?: TaskPriority;
  message?: string;
}

export interface TaskUpdateData {
  taskId: string;
  updates: {
    title?: string;
    description?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    dueDate?: Date;
    estimatedHours?: number;
    actualHours?: number;
    tags?: string[];
    metadata?: any;
  };
  comment?: string;
}

export interface TaskCompleteData {
  taskId: string;
  completionNotes?: string;
  attachments?: Array<{
    name: string;
    url: string;
    type: string;
  }>;
  actualHours?: number;
}

export interface TaskCommentData {
  taskId: string;
  content: string;
  attachments?: Array<{
    name: string;
    url: string;
    type: string;
  }>;
  mentions?: string[];
}

export interface TaskNotificationData {
  taskId: string;
  type: 'assigned' | 'updated' | 'completed' | 'commented' | 'due_soon' | 'overdue';
  userId: string;
  actorId: string;
  message: string;
  metadata?: any;
}

export interface TaskBroadcast {
  taskId: string;
  task: Task;
  type: 'created' | 'updated' | 'assigned' | 'completed' | 'deleted';
  actor: {
    id: string;
    email: string;
    role: string;
  };
  changes?: any;
  message?: string;
  timestamp: Date;
}

export class TaskEvents {
  private taskSubscriptions = new Map<string, Set<string>>(); // taskId -> Set of userIds
  private userTaskRooms = new Map<string, Set<string>>(); // userId -> Set of taskIds

  constructor(private io: SocketIOServer) {
    this.setupDueDateMonitoring();
  }

  /**
   * Handle task assignment
   */
  async handleTaskAssign(socket: AuthenticatedSocket, data: TaskAssignData): Promise<void> {
    try {
      const { taskId, assigneeId, dueDate, priority, message } = data;
      const assignerId = socket.data.userId;

      // Validate permissions
      const canAssign = await this.validateTaskAssignment(assignerId, taskId, assigneeId);
      if (!canAssign) {
        socket.emit('task:assign_error', {
          message: 'Insufficient permissions to assign this task'
        });
        return;
      }

      // Assign task
      const updatedTask = await TaskAssignmentService.assignTask(taskId, {
        assigneeId,
        assignedBy: assignerId,
        dueDate,
        priority,
        message,
      });

      // Subscribe assignee to task updates
      this.subscribeToTask(assigneeId, taskId);

      // Send notifications
      await this.sendTaskNotification({
        taskId,
        type: 'assigned',
        userId: assigneeId,
        actorId: assignerId,
        message: `You have been assigned to task: ${updatedTask.title}`,
        metadata: {
          taskTitle: updatedTask.title,
          assignerEmail: socket.data.email,
          dueDate,
          priority,
        },
      });

      // Create broadcast
      const broadcast: TaskBroadcast = {
        taskId,
        task: updatedTask,
        type: 'assigned',
        actor: {
          id: assignerId,
          email: socket.data.email,
          role: socket.data.role,
        },
        changes: {
          assigneeId,
          dueDate,
          priority,
        },
        message: `Task assigned to ${assigneeId}`,
        timestamp: new Date(),
      };

      // Broadcast to relevant parties
      this.broadcastTaskUpdate(broadcast);

      // Send confirmation
      socket.emit('task:assigned', {
        taskId,
        task: updatedTask,
        assigneeId,
        timestamp: new Date(),
      });

      console.log(`Task ${taskId} assigned to ${assigneeId} by ${socket.data.email}`);
    } catch (error) {
      console.error('Error handling task assignment:', error);
      socket.emit('task:assign_error', { message: 'Failed to assign task' });
    }
  }

  /**
   * Handle task update
   */
  async handleTaskUpdate(socket: AuthenticatedSocket, data: TaskUpdateData): Promise<void> {
    try {
      const { taskId, updates, comment } = data;
      const userId = socket.data.userId;

      // Validate permissions
      const canUpdate = await this.validateTaskUpdate(userId, taskId);
      if (!canUpdate) {
        socket.emit('task:update_error', {
          message: 'Insufficient permissions to update this task'
        });
        return;
      }

      // Get original task
      const originalTask = await TaskService.getTask(taskId);
      if (!originalTask) {
        socket.emit('task:update_error', { message: 'Task not found' });
        return;
      }

      // Update task
      const updatedTask = await TaskService.updateTask(taskId, {
        ...updates,
        updatedBy: userId,
      });

      // Add comment if provided
      if (comment) {
        await TaskService.addTaskComment(taskId, {
          content: comment,
          authorId: userId,
          createdAt: new Date(),
        });
      }

      // Send notifications to relevant users
      await this.notifyTaskUpdate(originalTask, updatedTask, userId, comment);

      // Create broadcast
      const broadcast: TaskBroadcast = {
        taskId,
        task: updatedTask,
        type: 'updated',
        actor: {
          id: userId,
          email: socket.data.email,
          role: socket.data.role,
        },
        changes: updates,
        message: comment || 'Task updated',
        timestamp: new Date(),
      };

      // Broadcast to relevant parties
      this.broadcastTaskUpdate(broadcast);

      // Send confirmation
      socket.emit('task:updated', {
        taskId,
        task: updatedTask,
        changes: updates,
        timestamp: new Date(),
      });

      console.log(`Task ${taskId} updated by ${socket.data.email}`);
    } catch (error) {
      console.error('Error handling task update:', error);
      socket.emit('task:update_error', { message: 'Failed to update task' });
    }
  }

  /**
   * Handle task completion
   */
  async handleTaskComplete(socket: AuthenticatedSocket, data: TaskCompleteData): Promise<void> {
    try {
      const { taskId, completionNotes, attachments, actualHours } = data;
      const userId = socket.data.userId;

      // Validate permissions
      const canComplete = await this.validateTaskCompletion(userId, taskId);
      if (!canComplete) {
        socket.emit('task:complete_error', {
          message: 'Insufficient permissions to complete this task'
        });
        return;
      }

      // Complete task
      const completedTask = await TaskService.completeTask(taskId, {
        completedBy: userId,
        completedAt: new Date(),
        completionNotes,
        actualHours,
        attachments,
      });

      // Send notifications
      await this.sendTaskNotification({
        taskId,
        type: 'completed',
        userId: completedTask.createdBy,
        actorId: userId,
        message: `Task "${completedTask.title}" has been completed`,
        metadata: {
          taskTitle: completedTask.title,
          completedBy: socket.data.email,
          completionNotes,
          actualHours,
        },
      });

      // Notify assignee if different from completer
      if (completedTask.assigneeId && completedTask.assigneeId !== userId) {
        await this.sendTaskNotification({
          taskId,
          type: 'completed',
          userId: completedTask.assigneeId,
          actorId: userId,
          message: `Task "${completedTask.title}" has been completed`,
          metadata: {
            taskTitle: completedTask.title,
            completedBy: socket.data.email,
            completionNotes,
            actualHours,
          },
        });
      }

      // Create broadcast
      const broadcast: TaskBroadcast = {
        taskId,
        task: completedTask,
        type: 'completed',
        actor: {
          id: userId,
          email: socket.data.email,
          role: socket.data.role,
        },
        message: completionNotes || 'Task completed',
        timestamp: new Date(),
      };

      // Broadcast to relevant parties
      this.broadcastTaskUpdate(broadcast);

      // Send confirmation
      socket.emit('task:completed', {
        taskId,
        task: completedTask,
        timestamp: new Date(),
      });

      console.log(`Task ${taskId} completed by ${socket.data.email}`);
    } catch (error) {
      console.error('Error handling task completion:', error);
      socket.emit('task:complete_error', { message: 'Failed to complete task' });
    }
  }

  /**
   * Handle task comment
   */
  async handleTaskComment(socket: AuthenticatedSocket, data: TaskCommentData): Promise<void> {
    try {
      const { taskId, content, attachments, mentions } = data;
      const userId = socket.data.userId;

      // Validate permissions
      const canComment = await this.validateTaskComment(userId, taskId);
      if (!canComment) {
        socket.emit('task:comment_error', {
          message: 'Insufficient permissions to comment on this task'
        });
        return;
      }

      // Add comment
      const comment = await TaskService.addTaskComment(taskId, {
        content,
        authorId: userId,
        createdAt: new Date(),
        attachments,
        mentions,
      });

      // Get task details
      const task = await TaskService.getTask(taskId);
      if (!task) {
        socket.emit('task:comment_error', { message: 'Task not found' });
        return;
      }

      // Send notifications to mentioned users
      if (mentions && mentions.length > 0) {
        for (const mentionedUserId of mentions) {
          await this.sendTaskNotification({
            taskId,
            type: 'commented',
            userId: mentionedUserId,
            actorId: userId,
            message: `${socket.data.email} mentioned you in a comment on task "${task.title}"`,
            metadata: {
              taskTitle: task.title,
              commentContent: content,
              commentId: comment.id,
            },
          });
        }
      }

      // Notify task creator and assignee
      const notifiedUsers = new Set<string>();
      if (task.createdBy !== userId) {
        notifiedUsers.add(task.createdBy);
        await this.sendTaskNotification({
          taskId,
          type: 'commented',
          userId: task.createdBy,
          actorId: userId,
          message: `${socket.data.email} commented on task "${task.title}"`,
          metadata: {
            taskTitle: task.title,
            commentContent: content,
            commentId: comment.id,
          },
        });
      }

      if (task.assigneeId && task.assigneeId !== userId && !notifiedUsers.has(task.assigneeId)) {
        notifiedUsers.add(task.assigneeId);
        await this.sendTaskNotification({
          taskId,
          type: 'commented',
          userId: task.assigneeId,
          actorId: userId,
          message: `${socket.data.email} commented on task "${task.title}"`,
          metadata: {
            taskTitle: task.title,
            commentContent: content,
            commentId: comment.id,
          },
        });
      }

      // Broadcast comment to task subscribers
      const commentData = {
        taskId,
        comment: {
          ...comment,
          author: {
            id: userId,
            email: socket.data.email,
            role: socket.data.role,
          },
        },
        timestamp: new Date(),
      };

      this.broadcastToTaskSubscribers(taskId, 'task:comment', commentData);

      // Send confirmation
      socket.emit('task:comment_added', {
        taskId,
        comment,
        timestamp: new Date(),
      });

      console.log(`Comment added to task ${taskId} by ${socket.data.email}`);
    } catch (error) {
      console.error('Error handling task comment:', error);
      socket.emit('task:comment_error', { message: 'Failed to add comment' });
    }
  }

  /**
   * Subscribe user to task updates
   */
  async handleTaskSubscribe(socket: AuthenticatedSocket, data: { taskId: string }): Promise<void> {
    try {
      const { taskId } = data;
      const userId = socket.data.userId;

      // Validate user has access to task
      const hasAccess = await this.validateTaskAccess(userId, taskId);
      if (!hasAccess) {
        socket.emit('task:subscribe_error', {
          message: 'Access denied to this task'
        });
        return;
      }

      // Subscribe user
      this.subscribeToTask(userId, taskId);

      // Join task-specific room
      await socket.join(`task:${taskId}`);

      // Send confirmation
      socket.emit('task:subscribed', {
        taskId,
        timestamp: new Date(),
      });

      console.log(`User ${socket.data.email} subscribed to task ${taskId}`);
    } catch (error) {
      console.error('Error handling task subscription:', error);
      socket.emit('task:subscribe_error', { message: 'Failed to subscribe to task' });
    }
  }

  /**
   * Unsubscribe user from task updates
   */
  async handleTaskUnsubscribe(socket: AuthenticatedSocket, data: { taskId: string }): Promise<void> {
    try {
      const { taskId } = data;
      const userId = socket.data.userId;

      // Unsubscribe user
      this.unsubscribeFromTask(userId, taskId);

      // Leave task-specific room
      await socket.leave(`task:${taskId}`);

      // Send confirmation
      socket.emit('task:unsubscribed', {
        taskId,
        timestamp: new Date(),
      });

      console.log(`User ${socket.data.email} unsubscribed from task ${taskId}`);
    } catch (error) {
      console.error('Error handling task unsubscription:', error);
      socket.emit('task:unsubscribe_error', { message: 'Failed to unsubscribe from task' });
    }
  }

  /**
   * Get task statistics for dashboard
   */
  async getTaskStatistics(userId?: string): Promise<any> {
    try {
      const stats = await TaskService.getTaskStatistics(userId);

      return {
        total: stats.total,
        byStatus: stats.byStatus,
        byPriority: stats.byPriority,
        overdue: stats.overdue,
        dueToday: stats.dueToday,
        dueThisWeek: stats.dueThisWeek,
        averageCompletionTime: stats.averageCompletionTime,
        productivityScore: stats.productivityScore,
      };
    } catch (error) {
      console.error('Error getting task statistics:', error);
      return {};
    }
  }

  // Private helper methods

  private subscribeToTask(userId: string, taskId: string): void {
    if (!this.taskSubscriptions.has(taskId)) {
      this.taskSubscriptions.set(taskId, new Set());
    }
    this.taskSubscriptions.get(taskId)!.add(userId);

    if (!this.userTaskRooms.has(userId)) {
      this.userTaskRooms.set(userId, new Set());
    }
    this.userTaskRooms.get(userId)!.add(taskId);
  }

  private unsubscribeFromTask(userId: string, taskId: string): void {
    const subscribers = this.taskSubscriptions.get(taskId);
    if (subscribers) {
      subscribers.delete(userId);
      if (subscribers.size === 0) {
        this.taskSubscriptions.delete(taskId);
      }
    }

    const userTasks = this.userTaskRooms.get(userId);
    if (userTasks) {
      userTasks.delete(taskId);
      if (userTasks.size === 0) {
        this.userTaskRooms.delete(userId);
      }
    }
  }

  private broadcastToTaskSubscribers(taskId: string, event: string, data: any): void {
    const subscribers = this.taskSubscriptions.get(taskId);
    if (subscribers) {
      for (const userId of subscribers) {
        this.io.to(`user:${userId}`).emit(event, data);
      }
    }

    // Also broadcast to task room
    this.io.to(`task:${taskId}`).emit(event, data);
  }

  private broadcastTaskUpdate(broadcast: TaskBroadcast): void {
    // Broadcast to task subscribers
    this.broadcastToTaskSubscribers(broadcast.taskId, 'task:updated', broadcast);

    // Broadcast to relevant rooms
    const task = broadcast.task;

    // To creator
    if (task.createdBy !== broadcast.actor.id) {
      this.io.to(`user:${task.createdBy}`).emit('task:updated', broadcast);
    }

    // To assignee
    if (task.assigneeId && task.assigneeId !== broadcast.actor.id && task.assigneeId !== task.createdBy) {
      this.io.to(`user:${task.assigneeId}`).emit('task:updated', broadcast);
    }

    // To admin room for monitoring
    this.io.to('role:ADMIN').emit('task:updated', broadcast);

    // To department/team rooms if applicable
    if (broadcast.actor.departmentId) {
      this.io.to(`department:${broadcast.actor.departmentId}`).emit('task:updated', broadcast);
    }

    if (broadcast.actor.teamId) {
      this.io.to(`team:${broadcast.actor.teamId}`).emit('task:updated', broadcast);
    }
  }

  private async sendTaskNotification(data: TaskNotificationData): Promise<void> {
    try {
      await NotificationService.sendNotification({
        userId: data.userId,
        type: 'TASK_NOTIFICATION',
        title: 'Task Update',
        message: data.message,
        metadata: {
          taskId: data.taskId,
          notificationType: data.type,
          actorId: data.actorId,
          ...data.metadata,
        },
      });

      // Real-time notification
      this.io.to(`user:${data.userId}`).emit('notification:task', {
        type: data.type,
        taskId: data.taskId,
        message: data.message,
        metadata: data.metadata,
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Error sending task notification:', error);
    }
  }

  private async notifyTaskUpdate(
    originalTask: Task,
    updatedTask: Task,
    actorId: string,
    comment?: string
  ): Promise<void> {
    const notifiedUsers = new Set<string>();

    // Notify creator if different from actor
    if (originalTask.createdBy !== actorId) {
      notifiedUsers.add(originalTask.createdBy);
      await this.sendTaskNotification({
        taskId: updatedTask.id,
        type: 'updated',
        userId: originalTask.createdBy,
        actorId,
        message: `Task "${updatedTask.title}" has been updated`,
        metadata: {
          taskTitle: updatedTask.title,
          comment,
        },
      });
    }

    // Notify assignee if different from actor and creator
    if (
      updatedTask.assigneeId &&
      updatedTask.assigneeId !== actorId &&
      !notifiedUsers.has(updatedTask.assigneeId)
    ) {
      notifiedUsers.add(updatedTask.assigneeId);
      await this.sendTaskNotification({
        taskId: updatedTask.id,
        type: 'updated',
        userId: updatedTask.assigneeId,
        actorId,
        message: `Task "${updatedTask.title}" has been updated`,
        metadata: {
          taskTitle: updatedTask.title,
          comment,
        },
      });
    }
  }

  private async validateTaskAssignment(assignerId: string, taskId: string, assigneeId: string): Promise<boolean> {
    // Implement business logic for task assignment validation
    // Check roles, permissions, task ownership, etc.
    return true; // Placeholder
  }

  private async validateTaskUpdate(userId: string, taskId: string): Promise<boolean> {
    // Implement business logic for task update validation
    return true; // Placeholder
  }

  private async validateTaskCompletion(userId: string, taskId: string): Promise<boolean> {
    // Implement business logic for task completion validation
    return true; // Placeholder
  }

  private async validateTaskComment(userId: string, taskId: string): Promise<boolean> {
    // Implement business logic for task comment validation
    return true; // Placeholder
  }

  private async validateTaskAccess(userId: string, taskId: string): Promise<boolean> {
    // Implement business logic for task access validation
    return true; // Placeholder
  }

  private setupDueDateMonitoring(): void {
    // Check for due tasks every hour
    setInterval(async () => {
      await this.checkDueTasks();
    }, 60 * 60 * 1000);
  }

  private async checkDueTasks(): Promise<void> {
    try {
      const now = new Date();
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      // Get tasks due in next 24 hours
      const dueTasks = await TaskService.getTasksDueInPeriod(now, tomorrow);

      for (const task of dueTasks) {
        if (task.assigneeId) {
          await this.sendTaskNotification({
            taskId: task.id,
            type: 'due_soon',
            userId: task.assigneeId,
            actorId: 'SYSTEM',
            message: `Task "${task.title}" is due soon`,
            metadata: {
              taskTitle: task.title,
              dueDate: task.dueDate,
            },
          });
        }
      }

      // Get overdue tasks
      const overdueTasks = await TaskService.getOverdueTasks();

      for (const task of overdueTasks) {
        if (task.assigneeId) {
          await this.sendTaskNotification({
            taskId: task.id,
            type: 'overdue',
            userId: task.assigneeId,
            actorId: 'SYSTEM',
            message: `Task "${task.title}" is overdue`,
            metadata: {
              taskTitle: task.title,
              dueDate: task.dueDate,
            },
          });
        }
      }
    } catch (error) {
      console.error('Error checking due tasks:', error);
    }
  }

  /**
   * Clean up user subscriptions on disconnect
   */
  cleanupUserSubscriptions(userId: string): void {
    const taskIds = this.userTaskRooms.get(userId);
    if (taskIds) {
      for (const taskId of taskIds) {
        this.unsubscribeFromTask(userId, taskId);
      }
    }
  }

  /**
   * Get active subscriptions for monitoring
   */
  getActiveSubscriptions(): { taskId: string; subscriberCount: number }[] {
    const subscriptions: { taskId: string; subscriberCount: number }[] = [];

    for (const [taskId, subscribers] of this.taskSubscriptions.entries()) {
      subscriptions.push({
        taskId,
        subscriberCount: subscribers.size,
      });
    }

    return subscriptions;
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Task Events...');

    // Clear all subscriptions
    this.taskSubscriptions.clear();
    this.userTaskRooms.clear();

    console.log('Task Events shutdown complete');
  }
}