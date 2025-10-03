import { TaskService, Task } from './task.service';

export interface Subtask {
  id: string;
  parentTaskId: string;
  title: string;
  description?: string;
  status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  assigneeId?: string;
  dueDate?: Date;
  estimatedHours?: number;
  actualHours?: number;
  completedAt?: Date;
  completedBy?: string;
  order: number; // For ordering subtasks
  metadata: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateSubtaskData {
  parentTaskId: string;
  title: string;
  description?: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH';
  assigneeId?: string;
  dueDate?: Date;
  estimatedHours?: number;
  order?: number;
  metadata?: Record<string, any>;
}

export interface UpdateSubtaskData {
  title?: string;
  description?: string;
  status?: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
  priority?: 'LOW' | 'MEDIUM' | 'HIGH';
  assigneeId?: string;
  dueDate?: Date;
  estimatedHours?: number;
  actualHours?: number;
  order?: number;
  metadata?: Record<string, any>;
  updatedBy: string;
}

export class SubtaskService {
  private static instance: SubtaskService;
  private subtasks = new Map<string, Subtask>();
  private taskService: TaskService;

  private constructor() {
    this.taskService = TaskService.getInstance();
  }

  public static getInstance(): SubtaskService {
    if (!SubtaskService.instance) {
      SubtaskService.instance = new SubtaskService();
    }
    return SubtaskService.instance;
  }

  /**
   * Create a new subtask
   */
  async createSubtask(data: CreateSubtaskData): Promise<Subtask> {
    // Validate parent task exists
    const parentTask = await this.taskService.getTask(data.parentTaskId);
    if (!parentTask) {
      throw new Error('Parent task not found');
    }

    const subtask: Subtask = {
      id: this.generateSubtaskId(),
      parentTaskId: data.parentTaskId,
      title: data.title,
      description: data.description,
      status: 'TODO',
      priority: data.priority || 'MEDIUM',
      assigneeId: data.assigneeId,
      dueDate: data.dueDate,
      estimatedHours: data.estimatedHours,
      order: data.order || 0,
      metadata: data.metadata || {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.subtasks.set(subtask.id, subtask);

    // Add subtask to parent task
    if (!parentTask.subtasks.includes(subtask.id)) {
      parentTask.subtasks.push(subtask.id);
      await this.taskService.updateTask(data.parentTaskId, {
        subtasks: parentTask.subtasks,
        updatedBy: 'system',
      });
    }

    return subtask;
  }

  /**
   * Get subtask by ID
   */
  async getSubtask(subtaskId: string): Promise<Subtask | null> {
    return this.subtasks.get(subtaskId) || null;
  }

  /**
   * Update subtask
   */
  async updateSubtask(subtaskId: string, data: UpdateSubtaskData): Promise<Subtask> {
    const subtask = this.subtasks.get(subtaskId);
    if (!subtask) {
      throw new Error('Subtask not found');
    }

    // Update fields
    if (data.title !== undefined) subtask.title = data.title;
    if (data.description !== undefined) subtask.description = data.description;
    if (data.status !== undefined) {
      subtask.status = data.status;
      if (data.status === 'COMPLETED') {
        subtask.completedAt = new Date();
        subtask.completedBy = data.updatedBy;
      } else {
        subtask.completedAt = undefined;
        subtask.completedBy = undefined;
      }
    }
    if (data.priority !== undefined) subtask.priority = data.priority;
    if (data.assigneeId !== undefined) subtask.assigneeId = data.assigneeId;
    if (data.dueDate !== undefined) subtask.dueDate = data.dueDate;
    if (data.estimatedHours !== undefined) subtask.estimatedHours = data.estimatedHours;
    if (data.actualHours !== undefined) subtask.actualHours = data.actualHours;
    if (data.order !== undefined) subtask.order = data.order;
    if (data.metadata !== undefined) subtask.metadata = { ...subtask.metadata, ...data.metadata };

    subtask.updatedAt = new Date();
    this.subtasks.set(subtaskId, subtask);

    // Check if parent task should be updated
    await this.updateParentTaskProgress(subtask.parentTaskId);

    return subtask;
  }

  /**
   * Delete subtask
   */
  async deleteSubtask(subtaskId: string): Promise<void> {
    const subtask = this.subtasks.get(subtaskId);
    if (!subtask) {
      throw new Error('Subtask not found');
    }

    // Remove from parent task
    const parentTask = await this.taskService.getTask(subtask.parentTaskId);
    if (parentTask) {
      parentTask.subtasks = parentTask.subtasks.filter(id => id !== subtaskId);
      await this.taskService.updateTask(subtask.parentTaskId, {
        subtasks: parentTask.subtasks,
        updatedBy: 'system',
      });
    }

    this.subtasks.delete(subtaskId);
  }

  /**
   * Get subtasks for a parent task
   */
  async getSubtasksByParent(parentTaskId: string): Promise<Subtask[]> {
    const subtasks = Array.from(this.subtasks.values())
      .filter(subtask => subtask.parentTaskId === parentTaskId);

    // Sort by order
    return subtasks.sort((a, b) => a.order - b.order);
  }

  /**
   * Reorder subtasks
   */
  async reorderSubtasks(parentTaskId: string, subtaskIds: string[]): Promise<void> {
    const subtasks = await this.getSubtasksByParent(parentTaskId);
    const subtaskMap = new Map(subtasks.map(st => [st.id, st]));

    for (let i = 0; i < subtaskIds.length; i++) {
      const subtaskId = subtaskIds[i];
      const subtask = subtaskMap.get(subtaskId);
      if (subtask) {
        subtask.order = i;
        subtask.updatedAt = new Date();
        this.subtasks.set(subtaskId, subtask);
      }
    }
  }

  /**
   * Get subtask statistics for a parent task
   */
  async getSubtaskStatistics(parentTaskId: string): Promise<{
    total: number;
    completed: number;
    inProgress: number;
    todo: number;
    completionPercentage: number;
    totalEstimatedHours: number;
    totalActualHours: number;
  }> {
    const subtasks = await this.getSubtasksByParent(parentTaskId);

    let completed = 0;
    let inProgress = 0;
    let todo = 0;
    let totalEstimatedHours = 0;
    let totalActualHours = 0;

    for (const subtask of subtasks) {
      switch (subtask.status) {
        case 'COMPLETED':
          completed++;
          break;
        case 'IN_PROGRESS':
          inProgress++;
          break;
        case 'TODO':
          todo++;
          break;
      }

      if (subtask.estimatedHours) {
        totalEstimatedHours += subtask.estimatedHours;
      }
      if (subtask.actualHours) {
        totalActualHours += subtask.actualHours;
      }
    }

    const completionPercentage = subtasks.length > 0 ? (completed / subtasks.length) * 100 : 0;

    return {
      total: subtasks.length,
      completed,
      inProgress,
      todo,
      completionPercentage,
      totalEstimatedHours,
      totalActualHours,
    };
  }

  /**
   * Get all subtasks for a user
   */
  async getSubtasksByUser(userId: string): Promise<Subtask[]> {
    return Array.from(this.subtasks.values())
      .filter(subtask => subtask.assigneeId === userId);
  }

  /**
   * Get overdue subtasks
   */
  async getOverdueSubtasks(): Promise<Subtask[]> {
    const now = new Date();
    return Array.from(this.subtasks.values()).filter(subtask =>
      subtask.dueDate &&
      subtask.dueDate < now &&
      subtask.status !== 'COMPLETED'
    );
  }

  /**
   * Bulk update subtasks
   */
  async bulkUpdateSubtasks(updates: Array<{
    subtaskId: string;
    data: UpdateSubtaskData;
  }>): Promise<Subtask[]> {
    const updatedSubtasks: Subtask[] = [];

    for (const update of updates) {
      try {
        const updatedSubtask = await this.updateSubtask(update.subtaskId, update.data);
        updatedSubtasks.push(updatedSubtask);
      } catch (error) {
        console.error(`Failed to update subtask ${update.subtaskId}:`, error);
      }
    }

    return updatedSubtasks;
  }

  /**
   * Duplicate subtask
   */
  async duplicateSubtask(subtaskId: string, data: {
    title?: string;
    assigneeId?: string;
  }): Promise<Subtask> {
    const originalSubtask = this.subtasks.get(subtaskId);
    if (!originalSubtask) {
      throw new Error('Subtask not found');
    }

    const duplicatedSubtask = await this.createSubtask({
      parentTaskId: originalSubtask.parentTaskId,
      title: data.title || `${originalSubtask.title} (Copy)`,
      description: originalSubtask.description,
      priority: originalSubtask.priority,
      assigneeId: data.assigneeId || originalSubtask.assigneeId,
      dueDate: originalSubtask.dueDate,
      estimatedHours: originalSubtask.estimatedHours,
      order: originalSubtask.order + 1, // Place after original
      metadata: { ...originalSubtask.metadata, duplicatedFrom: subtaskId },
    });

    return duplicatedSubtask;
  }

  /**
   * Convert subtask to task
   */
  async convertSubtaskToTask(subtaskId: string, data: {
    projectId?: string;
    assigneeId?: string;
    dueDate?: Date;
  }): Promise<Task> {
    const subtask = this.subtasks.get(subtaskId);
    if (!subtask) {
      throw new Error('Subtask not found');
    }

    // Create new task from subtask
    const task = await this.taskService.createTask({
      title: subtask.title,
      description: subtask.description,
      status: subtask.status === 'COMPLETED' ? 'COMPLETED' : 'TODO',
      priority: subtask.priority === 'HIGH' ? 'HIGH' : subtask.priority === 'LOW' ? 'LOW' : 'MEDIUM',
      assigneeId: data.assigneeId || subtask.assigneeId,
      projectId: data.projectId,
      dueDate: data.dueDate || subtask.dueDate,
      estimatedHours: subtask.estimatedHours,
      actualHours: subtask.actualHours,
      creatorId: subtask.assigneeId || 'system',
      metadata: {
        ...subtask.metadata,
        convertedFromSubtask: subtaskId,
        originalParentTask: subtask.parentTaskId,
      },
    });

    // If subtask was completed, complete the task
    if (subtask.status === 'COMPLETED') {
      await this.taskService.completeTask(task.id, {
        completedBy: subtask.completedBy || 'system',
        completedAt: subtask.completedAt,
        actualHours: subtask.actualHours,
      });
    }

    // Delete the original subtask
    await this.deleteSubtask(subtaskId);

    return task;
  }

  /**
   * Update parent task progress based on subtasks
   */
  private async updateParentTaskProgress(parentTaskId: string): Promise<void> {
    const subtasks = await this.getSubtasksByParent(parentTaskId);
    const parentTask = await this.taskService.getTask(parentTaskId);

    if (!parentTask || subtasks.length === 0) {
      return;
    }

    const stats = await this.getSubtaskStatistics(parentTaskId);

    // Update parent task status based on subtask completion
    if (stats.completed === stats.total) {
      // All subtasks completed - consider parent task for completion
      if (parentTask.status !== 'COMPLETED') {
        await this.taskService.updateTask(parentTaskId, {
          status: 'IN_REVIEW',
          updatedBy: 'system',
        });
      }
    } else if (stats.inProgress > 0) {
      // Some subtasks in progress
      if (parentTask.status === 'TODO') {
        await this.taskService.updateTask(parentTaskId, {
          status: 'IN_PROGRESS',
          updatedBy: 'system',
        });
      }
    }

    // Update parent task with aggregated hours
    await this.taskService.updateTask(parentTaskId, {
      actualHours: stats.totalActualHours,
      estimatedHours: stats.totalEstimatedHours,
      updatedBy: 'system',
    });
  }

  /**
   * Get subtask analytics
   */
  async getSubtaskAnalytics(userId?: string, parentTaskId?: string): Promise<{
    total: number;
    completionRate: number;
    averageCompletionTime: number;
    overdueRate: number;
    byStatus: Record<string, number>;
    byPriority: Record<string, number>;
  }> {
    let subtasks = Array.from(this.subtasks.values());

    // Apply filters
    if (userId) {
      subtasks = subtasks.filter(subtask => subtask.assigneeId === userId);
    }

    if (parentTaskId) {
      subtasks = subtasks.filter(subtask => subtask.parentTaskId === parentTaskId);
    }

    const now = new Date();
    const byStatus: Record<string, number> = {};
    const byPriority: Record<string, number> = {};
    let completedCount = 0;
    let overdueCount = 0;
    let totalCompletionTime = 0;

    for (const subtask of subtasks) {
      // Count by status
      byStatus[subtask.status] = (byStatus[subtask.status] || 0) + 1;

      // Count by priority
      byPriority[subtask.priority] = (byPriority[subtask.priority] || 0) + 1;

      // Count overdue
      if (subtask.dueDate && subtask.dueDate < now && subtask.status !== 'COMPLETED') {
        overdueCount++;
      }

      // Calculate completion time
      if (subtask.status === 'COMPLETED' && subtask.completedAt) {
        completedCount++;
        totalCompletionTime += subtask.completedAt.getTime() - subtask.createdAt.getTime();
      }
    }

    const completionRate = subtasks.length > 0 ? (completedCount / subtasks.length) * 100 : 0;
    const averageCompletionTime = completedCount > 0 ? totalCompletionTime / completedCount : 0;
    const overdueRate = subtasks.length > 0 ? (overdueCount / subtasks.length) * 100 : 0;

    return {
      total: subtasks.length,
      completionRate,
      averageCompletionTime,
      overdueRate,
      byStatus,
      byPriority,
    };
  }

  private generateSubtaskId(): string {
    return `subtask_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Subtask Service...');
    console.log(`Total subtasks: ${this.subtasks.size}`);
    console.log('Subtask Service shutdown complete');
  }
}