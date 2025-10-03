export interface Task {
  id: string;
  title: string;
  description?: string;
  status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED' | 'CANCELLED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  assigneeId?: string;
  creatorId: string;
  projectId?: string;
  dueDate?: Date;
  startDate?: Date;
  estimatedHours?: number;
  actualHours?: number;
  tags: string[];
  attachments: TaskAttachment[];
  comments: TaskComment[];
  subtasks: string[]; // Subtask IDs
  dependencies: string[]; // Task IDs this task depends on
  blockedBy: string[]; // Task IDs that block this task
  metadata: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
  completedBy?: string;
  completionNotes?: string;
}

export interface TaskAttachment {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  url: string;
  uploadedBy: string;
  uploadedAt: Date;
  metadata?: Record<string, any>;
}

export interface TaskComment {
  id: string;
  content: string;
  authorId: string;
  createdAt: Date;
  updatedAt?: Date;
  attachments: TaskAttachment[];
  mentions: string[];
  parentId?: string; // For threaded comments
  isEdited: boolean;
}

export interface CreateTaskData {
  title: string;
  description?: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  assigneeId?: string;
  projectId?: string;
  dueDate?: Date;
  startDate?: Date;
  estimatedHours?: number;
  tags?: string[];
  dependencies?: string[];
  metadata?: Record<string, any>;
}

export interface UpdateTaskData {
  title?: string;
  description?: string;
  status?: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED' | 'CANCELLED';
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  assigneeId?: string;
  dueDate?: Date;
  startDate?: Date;
  estimatedHours?: number;
  actualHours?: number;
  tags?: string[];
  metadata?: Record<string, any>;
  updatedBy: string;
}

export interface TaskFilter {
  status?: string[];
  priority?: string[];
  assigneeId?: string;
  creatorId?: string;
  projectId?: string;
  tags?: string[];
  dueDateRange?: {
    start: Date;
    end: Date;
  };
  createdDateRange?: {
    start: Date;
    end: Date;
  };
  search?: string;
  limit?: number;
  offset?: number;
  sortBy?: 'createdAt' | 'updatedAt' | 'dueDate' | 'priority' | 'title';
  sortOrder?: 'asc' | 'desc';
}

export interface TaskStatistics {
  total: number;
  byStatus: Record<string, number>;
  byPriority: Record<string, number>;
  overdue: number;
  dueToday: number;
  dueThisWeek: number;
  averageCompletionTime: number;
  productivityScore: number;
  completionRate: number;
}

export class TaskService {
  private static instance: TaskService;
  private tasks = new Map<string, Task>();
  private attachments = new Map<string, TaskAttachment>();
  private comments = new Map<string, TaskComment>();

  private constructor() {
    this.setupCleanupInterval();
  }

  public static getInstance(): TaskService {
    if (!TaskService.instance) {
      TaskService.instance = new TaskService();
    }
    return TaskService.instance;
  }

  /**
   * Create a new task
   */
  async createTask(data: CreateTaskData & { creatorId: string }): Promise<Task> {
    const task: Task = {
      id: this.generateTaskId(),
      title: data.title,
      description: data.description,
      status: 'TODO',
      priority: data.priority || 'MEDIUM',
      assigneeId: data.assigneeId,
      creatorId: data.creatorId,
      projectId: data.projectId,
      dueDate: data.dueDate,
      startDate: data.startDate,
      estimatedHours: data.estimatedHours,
      tags: data.tags || [],
      attachments: [],
      comments: [],
      subtasks: [],
      dependencies: data.dependencies || [],
      blockedBy: [],
      metadata: data.metadata || {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Update blocked tasks
    if (data.dependencies && data.dependencies.length > 0) {
      for (const depId of data.dependencies) {
        const depTask = this.tasks.get(depId);
        if (depTask) {
          depTask.blockedBy.push(task.id);
          this.tasks.set(depId, task.id);
        }
      }
    }

    this.tasks.set(task.id, task);
    return task;
  }

  /**
   * Get task by ID
   */
  async getTask(taskId: string): Promise<Task | null> {
    const task = this.tasks.get(taskId);
    if (!task) {
      return null;
    }

    // Load attachments and comments
    task.attachments = Array.from(this.attachments.values())
      .filter(attachment => attachment.filename.startsWith(`${taskId}_`));

    task.comments = Array.from(this.comments.values())
      .filter(comment => comment.content.includes(`@task:${taskId}`) ||
                      comment.parentId?.startsWith(`${taskId}_`));

    return task;
  }

  /**
   * Update task
   */
  async updateTask(taskId: string, data: UpdateTaskData): Promise<Task> {
    const task = this.tasks.get(taskId);
    if (!task) {
      throw new Error('Task not found');
    }

    // Update fields
    if (data.title !== undefined) task.title = data.title;
    if (data.description !== undefined) task.description = data.description;
    if (data.status !== undefined) {
      const oldStatus = task.status;
      task.status = data.status;

      // Handle status transitions
      if (data.status === 'COMPLETED' && oldStatus !== 'COMPLETED') {
        task.completedAt = new Date();
        task.completedBy = data.updatedBy;
      } else if (data.status !== 'COMPLETED' && oldStatus === 'COMPLETED') {
        task.completedAt = undefined;
        task.completedBy = undefined;
        task.completionNotes = undefined;
      }
    }
    if (data.priority !== undefined) task.priority = data.priority;
    if (data.assigneeId !== undefined) task.assigneeId = data.assigneeId;
    if (data.dueDate !== undefined) task.dueDate = data.dueDate;
    if (data.startDate !== undefined) task.startDate = data.startDate;
    if (data.estimatedHours !== undefined) task.estimatedHours = data.estimatedHours;
    if (data.actualHours !== undefined) task.actualHours = data.actualHours;
    if (data.tags !== undefined) task.tags = data.tags;
    if (data.metadata !== undefined) task.metadata = { ...task.metadata, ...data.metadata };

    task.updatedAt = new Date();

    this.tasks.set(taskId, task);
    return task;
  }

  /**
   * Complete task
   */
  async completeTask(taskId: string, data: {
    completedBy: string;
    completedAt?: Date;
    completionNotes?: string;
    actualHours?: number;
    attachments?: Array<{
      name: string;
      url: string;
      type: string;
    }>;
  }): Promise<Task> {
    const task = this.tasks.get(taskId);
    if (!task) {
      throw new Error('Task not found');
    }

    // Check if task can be completed (dependencies resolved)
    if (task.dependencies.length > 0) {
      const incompleteDeps = task.dependencies.filter(depId => {
        const depTask = this.tasks.get(depId);
        return depTask && depTask.status !== 'COMPLETED';
      });

      if (incompleteDeps.length > 0) {
        throw new Error('Cannot complete task with incomplete dependencies');
      }
    }

    task.status = 'COMPLETED';
    task.completedAt = data.completedAt || new Date();
    task.completedBy = data.completedBy;
    task.completionNotes = data.completionNotes;
    if (data.actualHours !== undefined) {
      task.actualHours = data.actualHours;
    }

    task.updatedAt = new Date();

    this.tasks.set(taskId, task);

    // Unblock dependent tasks
    for (const [taskId, task] of this.tasks.entries()) {
      if (task.blockedBy.includes(taskId)) {
        task.blockedBy = task.blockedBy.filter(id => id !== taskId);
        this.tasks.set(taskId, task);
      }
    }

    return task;
  }

  /**
   * Delete task
   */
  async deleteTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (!task) {
      throw new Error('Task not found');
    }

    // Remove from other tasks' dependencies and blockedBy
    for (const [id, t] of this.tasks.entries()) {
      t.dependencies = t.dependencies.filter(depId => depId !== taskId);
      t.blockedBy = t.blockedBy.filter(blockedId => blockedId !== taskId);
      this.tasks.set(id, t);
    }

    // Delete attachments and comments
    for (const [attachmentId, attachment] of this.attachments.entries()) {
      if (attachment.filename.startsWith(`${taskId}_`)) {
        this.attachments.delete(attachmentId);
      }
    }

    for (const [commentId, comment] of this.comments.entries()) {
      if (comment.content.includes(`@task:${taskId}`)) {
        this.comments.delete(commentId);
      }
    }

    this.tasks.delete(taskId);
  }

  /**
   * Get tasks with filtering
   */
  async getTasks(filter: TaskFilter = {}): Promise<{
    tasks: Task[];
    total: number;
    hasMore: boolean;
  }> {
    let tasks = Array.from(this.tasks.values());

    // Apply filters
    if (filter.status && filter.status.length > 0) {
      tasks = tasks.filter(task => filter.status!.includes(task.status));
    }

    if (filter.priority && filter.priority.length > 0) {
      tasks = tasks.filter(task => filter.priority!.includes(task.priority));
    }

    if (filter.assigneeId) {
      tasks = tasks.filter(task => task.assigneeId === filter.assigneeId);
    }

    if (filter.creatorId) {
      tasks = tasks.filter(task => task.creatorId === filter.creatorId);
    }

    if (filter.projectId) {
      tasks = tasks.filter(task => task.projectId === filter.projectId);
    }

    if (filter.tags && filter.tags.length > 0) {
      tasks = tasks.filter(task =>
        filter.tags!.some(tag => task.tags.includes(tag))
      );
    }

    if (filter.dueDateRange) {
      tasks = tasks.filter(task =>
        task.dueDate &&
        task.dueDate >= filter.dueDateRange!.start &&
        task.dueDate <= filter.dueDateRange!.end
      );
    }

    if (filter.createdDateRange) {
      tasks = tasks.filter(task =>
        task.createdAt >= filter.createdDateRange!.start &&
        task.createdAt <= filter.createdDateRange!.end
      );
    }

    if (filter.search) {
      const searchTerms = filter.search.toLowerCase().split(' ');
      tasks = tasks.filter(task =>
        searchTerms.every(term =>
          task.title.toLowerCase().includes(term) ||
          (task.description && task.description.toLowerCase().includes(term)) ||
          task.tags.some(tag => tag.toLowerCase().includes(term))
        )
      );
    }

    // Sort
    const sortBy = filter.sortBy || 'createdAt';
    const sortOrder = filter.sortOrder || 'desc';
    tasks.sort((a, b) => {
      let aValue: any = a[sortBy as keyof Task];
      let bValue: any = b[sortBy as keyof Task];

      if (aValue instanceof Date) aValue = aValue.getTime();
      if (bValue instanceof Date) bValue = bValue.getTime();

      if (sortOrder === 'asc') {
        return aValue < bValue ? -1 : aValue > bValue ? 1 : 0;
      } else {
        return aValue > bValue ? -1 : aValue < bValue ? 1 : 0;
      }
    });

    // Apply pagination
    const total = tasks.length;
    const offset = filter.offset || 0;
    const limit = filter.limit || 50;
    const paginatedTasks = tasks.slice(offset, offset + limit);
    const hasMore = offset + limit < total;

    return {
      tasks: paginatedTasks,
      total,
      hasMore,
    };
  }

  /**
   * Get tasks due in a period
   */
  async getTasksDueInPeriod(startDate: Date, endDate: Date): Promise<Task[]> {
    return Array.from(this.tasks.values()).filter(task =>
      task.dueDate &&
      task.dueDate >= startDate &&
      task.dueDate <= endDate &&
      task.status !== 'COMPLETED' &&
      task.status !== 'CANCELLED'
    );
  }

  /**
   * Get overdue tasks
   */
  async getOverdueTasks(): Promise<Task[]> {
    const now = new Date();
    return Array.from(this.tasks.values()).filter(task =>
      task.dueDate &&
      task.dueDate < now &&
      task.status !== 'COMPLETED' &&
      task.status !== 'CANCELLED'
    );
  }

  /**
   * Add comment to task
   */
  async addTaskComment(taskId: string, data: {
    content: string;
    authorId: string;
    attachments?: Array<{
      name: string;
      url: string;
      type: string;
    }>;
    mentions?: string[];
    parentId?: string;
  }): Promise<TaskComment> {
    const task = this.tasks.get(taskId);
    if (!task) {
      throw new Error('Task not found');
    }

    const comment: TaskComment = {
      id: this.generateCommentId(),
      content: data.content,
      authorId: data.authorId,
      createdAt: new Date(),
      attachments: [],
      mentions: data.mentions || [],
      parentId: data.parentId,
      isEdited: false,
    };

    // Add task reference to content
    comment.content = `@task:${taskId} ${data.content}`;

    // Process attachments
    if (data.attachments) {
      for (const attachment of data.attachments) {
        const taskAttachment: TaskAttachment = {
          id: this.generateAttachmentId(),
          filename: `${taskId}_${attachment.name}`,
          originalName: attachment.name,
          mimeType: attachment.type,
          size: 0, // Would be determined during upload
          url: attachment.url,
          uploadedBy: data.authorId,
          uploadedAt: new Date(),
        };

        this.attachments.set(taskAttachment.id, taskAttachment);
        comment.attachments.push(taskAttachment);
      }
    }

    this.comments.set(comment.id, comment);
    task.comments.push(comment);
    task.updatedAt = new Date();

    this.tasks.set(taskId, task);
    return comment;
  }

  /**
   * Get task statistics
   */
  async getTaskStatistics(userId?: string): Promise<TaskStatistics> {
    let tasks = Array.from(this.tasks.values());

    // Filter by user if specified
    if (userId) {
      tasks = tasks.filter(task =>
        task.assigneeId === userId || task.creatorId === userId
      );
    }

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekEnd = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);

    const byStatus: Record<string, number> = {};
    const byPriority: Record<string, number> = {};
    let overdue = 0;
    let dueToday = 0;
    let dueThisWeek = 0;
    let completedTasks = 0;
    let totalCompletionTime = 0;

    for (const task of tasks) {
      // Count by status
      byStatus[task.status] = (byStatus[task.status] || 0) + 1;

      // Count by priority
      byPriority[task.priority] = (byPriority[task.priority] || 0) + 1;

      // Count overdue tasks
      if (task.dueDate && task.dueDate < now &&
          task.status !== 'COMPLETED' && task.status !== 'CANCELLED') {
        overdue++;
      }

      // Count due today
      if (task.dueDate && task.dueDate.toDateString() === today.toDateString() &&
          task.status !== 'COMPLETED' && task.status !== 'CANCELLED') {
        dueToday++;
      }

      // Count due this week
      if (task.dueDate && task.dueDate <= weekEnd && task.dueDate >= today &&
          task.status !== 'COMPLETED' && task.status !== 'CANCELLED') {
        dueThisWeek++;
      }

      // Calculate completion time
      if (task.status === 'COMPLETED' && task.completedAt) {
        completedTasks++;
        totalCompletionTime += task.completedAt.getTime() - task.createdAt.getTime();
      }
    }

    const averageCompletionTime = completedTasks > 0 ? totalCompletionTime / completedTasks : 0;
    const completionRate = tasks.length > 0 ? (completedTasks / tasks.length) * 100 : 0;

    // Calculate productivity score (0-100)
    const productivityScore = this.calculateProductivityScore(tasks);

    return {
      total: tasks.length,
      byStatus,
      byPriority,
      overdue,
      dueToday,
      dueThisWeek,
      averageCompletionTime,
      productivityScore,
      completionRate,
    };
  }

  private calculateProductivityScore(tasks: Task[]): number {
    if (tasks.length === 0) return 100;

    let score = 100;
    let totalWeight = 0;

    for (const task of tasks) {
      let taskScore = 100;
      const weight = task.priority === 'URGENT' ? 3 : task.priority === 'HIGH' ? 2 : 1;

      // Deduct points for overdue tasks
      if (task.dueDate && task.dueDate < new Date() &&
          task.status !== 'COMPLETED' && task.status !== 'CANCELLED') {
        const daysOverdue = Math.floor((Date.now() - task.dueDate.getTime()) / (24 * 60 * 60 * 1000));
        taskScore -= Math.min(daysOverdue * 5, 50);
      }

      // Deduct points for long-running tasks
      const daysSinceCreation = Math.floor((Date.now() - task.createdAt.getTime()) / (24 * 60 * 60 * 1000));
      if (task.status === 'IN_PROGRESS' && daysSinceCreation > 7) {
        taskScore -= Math.min((daysSinceCreation - 7) * 2, 30);
      }

      // Bonus for completed tasks
      if (task.status === 'COMPLETED') {
        taskScore += 10;
      }

      score += taskScore * weight;
      totalWeight += weight;
    }

    return Math.min(100, Math.max(0, score / totalWeight));
  }

  private setupCleanupInterval(): void {
    // Clean up old data every week
    setInterval(() => {
      this.cleanupOldData();
    }, 7 * 24 * 60 * 60 * 1000);
  }

  private cleanupOldData(): void {
    const now = Date.now();
    const retentionPeriod = 365 * 24 * 60 * 60 * 1000; // 1 year

    // Clean up old attachments for deleted tasks
    for (const [attachmentId, attachment] of this.attachments.entries()) {
      if (now - attachment.uploadedAt.getTime() > retentionPeriod) {
        const taskId = attachment.filename.split('_')[0];
        const task = this.tasks.get(taskId);
        if (!task) {
          this.attachments.delete(attachmentId);
        }
      }
    }

    // Clean up old comments for deleted tasks
    for (const [commentId, comment] of this.comments.entries()) {
      if (now - comment.createdAt.getTime() > retentionPeriod) {
        const taskIdMatch = comment.content.match(/@task:([a-f0-9-]+)/);
        if (taskIdMatch) {
          const taskId = taskIdMatch[1];
          const task = this.tasks.get(taskId);
          if (!task) {
            this.comments.delete(commentId);
          }
        }
      }
    }
  }

  private generateTaskId(): string {
    return `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateAttachmentId(): string {
    return `att_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateCommentId(): string {
    return `com_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Task Service...');
    console.log(`Total tasks: ${this.tasks.size}`);
    console.log(`Total attachments: ${this.attachments.size}`);
    console.log(`Total comments: ${this.comments.size}`);
    console.log('Task Service shutdown complete');
  }
}