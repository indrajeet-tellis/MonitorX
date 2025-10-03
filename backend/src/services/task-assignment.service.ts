import { TaskService, Task } from './task.service';
import { SubtaskService } from './subtask.service';
import { NotificationService } from './notification.service';
import { AuditService } from './audit.service';

export interface TaskAssignment {
  id: string;
  taskId: string;
  assigneeId: string;
  assignedBy: string;
  assignedAt: Date;
  dueDate?: Date;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  message?: string;
  metadata: Record<string, any>;
  status: 'ACTIVE' | 'REASSIGNED' | 'COMPLETED' | 'CANCELLED';
  reassignedTo?: string;
  reassignedAt?: Date;
  reassignedBy?: string;
  completedAt?: Date;
  notes?: string;
}

export interface AssignmentRule {
  id: string;
  name: string;
  description: string;
  conditions: {
    taskType?: string[];
    priority?: string[];
    projectId?: string[];
    tags?: string[];
    estimatedHours?: {
      min?: number;
      max?: number;
    };
    skills?: string[];
  };
  actions: {
    assignTo?: string;
    assignToRole?: string;
    assignToDepartment?: string;
    assignToTeam?: string;
    roundRobin?: boolean;
    workloadBalance?: boolean;
    priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  };
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkloadMetrics {
  userId: string;
  activeTasks: number;
  totalEstimatedHours: number;
  totalActualHours: number;
  overdueTasks: number;
  completionRate: number;
  averageCompletionTime: number;
  capacity: number; // 0-100
  lastAssignment?: Date;
}

export interface CreateAssignmentData {
  taskId: string;
  assigneeId: string;
  assignedBy: string;
  dueDate?: Date;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  message?: string;
  metadata?: Record<string, any>;
}

export interface BulkAssignmentData {
  taskIds: string[];
  assigneeId: string;
  assignedBy: string;
  dueDate?: Date;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  message?: string;
  metadata?: Record<string, any>;
}

export class TaskAssignmentService {
  private static instance: TaskAssignmentService;
  private assignments = new Map<string, TaskAssignment>();
  private assignmentRules = new Map<string, AssignmentRule>();
  private workloadMetrics = new Map<string, WorkloadMetrics>();
  private taskService: TaskService;
  private subtaskService: SubtaskService;
  private notificationService: NotificationService;
  private auditService: AuditService;

  private constructor() {
    this.taskService = TaskService.getInstance();
    this.subtaskService = SubtaskService.getInstance();
    this.notificationService = NotificationService.getInstance();
    this.auditService = AuditService.getInstance();
    this.initializeDefaultRules();
    this.setupWorkloadUpdateInterval();
  }

  public static getInstance(): TaskAssignmentService {
    if (!TaskAssignmentService.instance) {
      TaskAssignmentService.instance = new TaskAssignmentService();
    }
    return TaskAssignmentService.instance;
  }

  /**
   * Assign task to user
   */
  async assignTask(data: CreateAssignmentData): Promise<TaskAssignment> {
    // Validate task exists
    const task = await this.taskService.getTask(data.taskId);
    if (!task) {
      throw new Error('Task not found');
    }

    // Check if task is already assigned
    const existingAssignment = await this.getAssignmentByTask(data.taskId);
    if (existingAssignment && existingAssignment.status === 'ACTIVE') {
      throw new Error('Task is already assigned');
    }

    // Create assignment
    const assignment: TaskAssignment = {
      id: this.generateAssignmentId(),
      taskId: data.taskId,
      assigneeId: data.assigneeId,
      assignedBy: data.assignedBy,
      assignedAt: new Date(),
      dueDate: data.dueDate,
      priority: data.priority || task.priority,
      message: data.message,
      metadata: data.metadata || {},
      status: 'ACTIVE',
    };

    this.assignments.set(assignment.id, assignment);

    // Update task
    await this.taskService.updateTask(data.taskId, {
      assigneeId: data.assigneeId,
      updatedBy: data.assignedBy,
    });

    // Send notification
    await this.sendAssignmentNotification(assignment, task);

    // Log audit event
    await this.auditService.logEvent({
      userId: data.assignedBy,
      action: 'TASK_ASSIGNED',
      targetUserId: data.assigneeId,
      details: {
        taskId: data.taskId,
        taskTitle: task.title,
        dueDate: data.dueDate,
        priority: data.priority,
        message: data.message,
      },
      category: 'TASK_MANAGEMENT',
      severity: 'LOW',
      outcome: 'SUCCESS',
    });

    // Update workload metrics
    await this.updateWorkloadMetrics(data.assigneeId);

    return assignment;
  }

  /**
   * Bulk assign tasks
   */
  async bulkAssignTasks(data: BulkAssignmentData): Promise<TaskAssignment[]> {
    const assignments: TaskAssignment[] = [];

    for (const taskId of data.taskIds) {
      try {
        const assignment = await this.assignTask({
          taskId,
          assigneeId: data.assigneeId,
          assignedBy: data.assignedBy,
          dueDate: data.dueDate,
          priority: data.priority,
          message: data.message,
          metadata: data.metadata,
        });
        assignments.push(assignment);
      } catch (error) {
        console.error(`Failed to assign task ${taskId}:`, error);
      }
    }

    return assignments;
  }

  /**
   * Reassign task
   */
  async reassignTask(assignmentId: string, data: {
    newAssigneeId: string;
    reassignedBy: string;
    reason?: string;
    dueDate?: Date;
    priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  }): Promise<TaskAssignment> {
    const assignment = this.assignments.get(assignmentId);
    if (!assignment) {
      throw new Error('Assignment not found');
    }

    if (assignment.status !== 'ACTIVE') {
      throw new Error('Cannot reassign inactive assignment');
    }

    const oldAssigneeId = assignment.assigneeId;

    // Update assignment
    assignment.status = 'REASSIGNED';
    assignment.reassignedTo = data.newAssigneeId;
    assignment.reassignedAt = new Date();
    assignment.reassignedBy = data.reassignedBy;
    assignment.notes = data.reason;

    this.assignments.set(assignmentId, assignment);

    // Create new assignment
    const newAssignment = await this.assignTask({
      taskId: assignment.taskId,
      assigneeId: data.newAssigneeId,
      assignedBy: data.reassignedBy,
      dueDate: data.dueDate || assignment.dueDate,
      priority: data.priority || assignment.priority,
      message: `Reassigned from ${oldAssigneeId}. ${data.reason || ''}`,
      metadata: {
        ...assignment.metadata,
        originalAssignmentId: assignmentId,
        reassignedFrom: oldAssigneeId,
      },
    });

    // Update old assignee workload
    await this.updateWorkloadMetrics(oldAssigneeId);

    // Log audit event
    await this.auditService.logEvent({
      userId: data.reassignedBy,
      action: 'TASK_REASSIGNED',
      targetUserId: data.newAssigneeId,
      details: {
        taskId: assignment.taskId,
        oldAssigneeId,
        newAssigneeId: data.newAssigneeId,
        reason: data.reason,
      },
      category: 'TASK_MANAGEMENT',
      severity: 'MEDIUM',
      outcome: 'SUCCESS',
    });

    return newAssignment;
  }

  /**
   * Auto-assign task based on rules
   */
  async autoAssignTask(taskId: string, assignedBy: string): Promise<TaskAssignment | null> {
    const task = await this.taskService.getTask(taskId);
    if (!task) {
      throw new Error('Task not found');
    }

    // Find matching rules
    const matchingRules = await this.findMatchingRules(task);
    if (matchingRules.length === 0) {
      return null;
    }

    // Apply the first matching rule
    const rule = matchingRules[0];
    const assigneeId = await this.applyAssignmentRule(rule, task);

    if (!assigneeId) {
      return null;
    }

    // Create assignment
    return await this.assignTask({
      taskId,
      assigneeId,
      assignedBy,
      priority: rule.actions.priority || task.priority,
      metadata: {
        autoAssigned: true,
        ruleId: rule.id,
        ruleName: rule.name,
      },
    });
  }

  /**
   * Get assignment by ID
   */
  async getAssignment(assignmentId: string): Promise<TaskAssignment | null> {
    return this.assignments.get(assignmentId) || null;
  }

  /**
   * Get assignment by task
   */
  async getAssignmentByTask(taskId: string): Promise<TaskAssignment | null> {
    for (const assignment of this.assignments.values()) {
      if (assignment.taskId === taskId && assignment.status === 'ACTIVE') {
        return assignment;
      }
    }
    return null;
  }

  /**
   * Get assignments for user
   */
  async getUserAssignments(userId: string, status?: TaskAssignment['status']): Promise<TaskAssignment[]> {
    const assignments = Array.from(this.assignments.values())
      .filter(assignment => assignment.assigneeId === userId);

    if (status) {
      return assignments.filter(assignment => assignment.status === status);
    }

    return assignments.sort((a, b) => b.assignedAt.getTime() - a.assignedAt.getTime());
  }

  /**
   * Get user workload metrics
   */
  async getUserWorkload(userId: string): Promise<WorkloadMetrics> {
    let metrics = this.workloadMetrics.get(userId);
    if (!metrics) {
      metrics = await this.calculateWorkloadMetrics(userId);
      this.workloadMetrics.set(userId, metrics);
    }

    return metrics;
  }

  /**
   * Get best assignee for task based on workload
   */
  async getBestAssignee(taskId: string, candidateIds: string[]): Promise<string | null> {
    if (candidateIds.length === 0) {
      return null;
    }

    const workloads: Array<{ userId: string; capacity: number }> = [];

    for (const userId of candidateIds) {
      const workload = await this.getUserWorkload(userId);
      workloads.push({ userId, capacity: workload.capacity });
    }

    // Sort by capacity (highest first) and return the best
    workloads.sort((a, b) => b.capacity - a.capacity);
    return workloads[0].userId;
  }

  /**
   * Get assignment statistics
   */
  async getAssignmentStatistics(filters?: {
    assigneeId?: string;
    assignedBy?: string;
    dateRange?: { start: Date; end: Date };
  }): Promise<{
    total: number;
    active: number;
    completed: number;
    reassigned: number;
    averageCompletionTime: number;
    reassignmentRate: number;
    byPriority: Record<string, number>;
  }> {
    let assignments = Array.from(this.assignments.values());

    // Apply filters
    if (filters?.assigneeId) {
      assignments = assignments.filter(a => a.assigneeId === filters.assigneeId);
    }

    if (filters?.assignedBy) {
      assignments = assignments.filter(a => a.assignedBy === filters.assignedBy);
    }

    if (filters?.dateRange) {
      assignments = assignments.filter(a =>
        a.assignedAt >= filters!.dateRange!.start &&
        a.assignedAt <= filters!.dateRange!.end
      );
    }

    const byPriority: Record<string, number> = {};
    let completedCount = 0;
    let reassignedCount = 0;
    let totalCompletionTime = 0;

    for (const assignment of assignments) {
      // Count by priority
      byPriority[assignment.priority] = (byPriority[assignment.priority] || 0) + 1;

      // Count completed
      if (assignment.status === 'COMPLETED') {
        completedCount++;
        if (assignment.completedAt) {
          totalCompletionTime += assignment.completedAt.getTime() - assignment.assignedAt.getTime();
        }
      }

      // Count reassigned
      if (assignment.status === 'REASSIGNED') {
        reassignedCount++;
      }
    }

    const total = assignments.length;
    const active = assignments.filter(a => a.status === 'ACTIVE').length;
    const averageCompletionTime = completedCount > 0 ? totalCompletionTime / completedCount : 0;
    const reassignmentRate = total > 0 ? (reassignedCount / total) * 100 : 0;

    return {
      total,
      active,
      completed: completedCount,
      reassigned: reassignedCount,
      averageCompletionTime,
      reassignmentRate,
      byPriority,
    };
  }

  /**
   * Create assignment rule
   */
  async createAssignmentRule(data: Omit<AssignmentRule, 'id' | 'createdAt' | 'updatedAt'>): Promise<AssignmentRule> {
    const rule: AssignmentRule = {
      id: this.generateRuleId(),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
    };

    this.assignmentRules.set(rule.id, rule);
    return rule;
  }

  /**
   * Update assignment rule
   */
  async updateAssignmentRule(ruleId: string, data: Partial<AssignmentRule>): Promise<AssignmentRule> {
    const rule = this.assignmentRules.get(ruleId);
    if (!rule) {
      throw new Error('Assignment rule not found');
    }

    Object.assign(rule, data);
    rule.updatedAt = new Date();

    this.assignmentRules.set(ruleId, rule);
    return rule;
  }

  /**
   * Delete assignment rule
   */
  async deleteAssignmentRule(ruleId: string): Promise<void> {
    this.assignmentRules.delete(ruleId);
  }

  /**
   * Get active assignment rules
   */
  async getActiveRules(): Promise<AssignmentRule[]> {
    return Array.from(this.assignmentRules.values())
      .filter(rule => rule.isActive)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async findMatchingRules(task: Task): Promise<AssignmentRule[]> {
    const activeRules = await this.getActiveRules();
    const matchingRules: AssignmentRule[] = [];

    for (const rule of activeRules) {
      if (this.taskMatchesRule(task, rule)) {
        matchingRules.push(rule);
      }
    }

    return matchingRules;
  }

  private taskMatchesRule(task: Task, rule: AssignmentRule): boolean {
    const { conditions } = rule;

    // Check task type (based on title/description patterns)
    if (conditions.taskType && conditions.taskType.length > 0) {
      const taskType = this.inferTaskType(task);
      if (!conditions.taskType.includes(taskType)) {
        return false;
      }
    }

    // Check priority
    if (conditions.priority && conditions.priority.length > 0) {
      if (!conditions.priority.includes(task.priority)) {
        return false;
      }
    }

    // Check project
    if (conditions.projectId && conditions.projectId.length > 0) {
      if (!task.projectId || !conditions.projectId.includes(task.projectId)) {
        return false;
      }
    }

    // Check tags
    if (conditions.tags && conditions.tags.length > 0) {
      const hasMatchingTag = conditions.tags.some(tag =>
        task.tags.includes(tag)
      );
      if (!hasMatchingTag) {
        return false;
      }
    }

    // Check estimated hours
    if (conditions.estimatedHours) {
      const hours = task.estimatedHours || 0;
      if (conditions.estimatedHours.min && hours < conditions.estimatedHours.min) {
        return false;
      }
      if (conditions.estimatedHours.max && hours > conditions.estimatedHours.max) {
        return false;
      }
    }

    return true;
  }

  private inferTaskType(task: Task): string {
    const title = task.title.toLowerCase();
    const description = task.description?.toLowerCase() || '';

    if (title.includes('bug') || title.includes('fix') || title.includes('error')) {
      return 'BUG';
    }
    if (title.includes('feature') || title.includes('implement') || title.includes('add')) {
      return 'FEATURE';
    }
    if (title.includes('test') || title.includes('testing') || title.includes('qa')) {
      return 'TESTING';
    }
    if (title.includes('review') || title.includes('approve')) {
      return 'REVIEW';
    }
    if (title.includes('document') || title.includes('doc') || title.includes('readme')) {
      return 'DOCUMENTATION';
    }

    return 'GENERAL';
  }

  private async applyAssignmentRule(rule: AssignmentRule, task: Task): Promise<string | null> {
    const { actions } = rule;

    if (actions.assignTo) {
      return actions.assignTo;
    }

    if (actions.assignToRole || actions.assignToDepartment || actions.assignToTeam) {
      // This would need to be implemented with user/role/department/team services
      return null;
    }

    if (actions.workloadBalance) {
      // Get all active users and find the one with lowest workload
      // This would need to be implemented with user service
      return null;
    }

    return null;
  }

  private async calculateWorkloadMetrics(userId: string): Promise<WorkloadMetrics> {
    const assignments = await this.getUserAssignments(userId, 'ACTIVE');
    const tasks = await this.taskService.getTasks({ assigneeId: userId });

    let totalEstimatedHours = 0;
    let totalActualHours = 0;
    let overdueTasks = 0;
    let completedTasks = 0;
    let totalCompletionTime = 0;

    for (const task of tasks.tasks) {
      if (task.estimatedHours) {
        totalEstimatedHours += task.estimatedHours;
      }
      if (task.actualHours) {
        totalActualHours += task.actualHours;
      }

      if (task.dueDate && task.dueDate < new Date() &&
          task.status !== 'COMPLETED' && task.status !== 'CANCELLED') {
        overdueTasks++;
      }

      if (task.status === 'COMPLETED' && task.completedAt) {
        completedTasks++;
        totalCompletionTime += task.completedAt.getTime() - task.createdAt.getTime();
      }
    }

    const completionRate = tasks.tasks.length > 0 ? (completedTasks / tasks.tasks.length) * 100 : 0;
    const averageCompletionTime = completedTasks > 0 ? totalCompletionTime / completedTasks : 0;

    // Calculate capacity (0-100)
    // Lower is better (more available capacity)
    const workloadScore = Math.min(100, (assignments.length * 20) + (overdueTasks * 15));
    const capacity = Math.max(0, 100 - workloadScore);

    return {
      userId,
      activeTasks: assignments.length,
      totalEstimatedHours,
      totalActualHours,
      overdueTasks,
      completionRate,
      averageCompletionTime,
      capacity,
    };
  }

  private async updateWorkloadMetrics(userId: string): Promise<void> {
    const metrics = await this.calculateWorkloadMetrics(userId);
    this.workloadMetrics.set(userId, metrics);
  }

  private async sendAssignmentNotification(assignment: TaskAssignment, task: Task): Promise<void> {
    await this.notificationService.sendNotification({
      userId: assignment.assigneeId,
      type: 'TASK_ASSIGNED',
      title: 'New Task Assigned',
      message: `You have been assigned a new task: ${task.title}`,
      metadata: {
        taskId: task.id,
        assignmentId: assignment.id,
        priority: assignment.priority,
        dueDate: assignment.dueDate,
        assignedBy: assignment.assignedBy,
        message: assignment.message,
      },
    });
  }

  private initializeDefaultRules(): void {
    // Bug assignment rule - assign to QA team
    this.createAssignmentRule({
      name: 'Bug Assignment',
      description: 'Automatically assign bug-related tasks to QA team',
      conditions: {
        taskType: ['BUG'],
        priority: ['HIGH', 'URGENT'],
      },
      actions: {
        assignToRole: 'QA',
      },
      isActive: true,
    });

    // Feature assignment rule - assign to development team
    this.createAssignmentRule({
      name: 'Feature Assignment',
      description: 'Automatically assign feature tasks to development team',
      conditions: {
        taskType: ['FEATURE'],
      },
      actions: {
        assignToRole: 'DEVELOPER',
        workloadBalance: true,
      },
      isActive: true,
    });

    // High priority rule - escalate to team lead
    this.createAssignmentRule({
      name: 'High Priority Escalation',
      description: 'Assign high priority tasks to team leads',
      conditions: {
        priority: ['URGENT'],
      },
      actions: {
        assignToRole: 'TEAM_LEAD',
      },
      isActive: true,
    });
  }

  private setupWorkloadUpdateInterval(): void {
    // Update workload metrics every hour
    setInterval(async () => {
      for (const userId of this.workloadMetrics.keys()) {
        await this.updateWorkloadMetrics(userId);
      }
    }, 60 * 60 * 1000);
  }

  private generateAssignmentId(): string {
    return `assign_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateRuleId(): string {
    return `rule_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Task Assignment Service...');
    console.log(`Total assignments: ${this.assignments.size}`);
    console.log(`Total rules: ${this.assignmentRules.size}`);
    console.log('Task Assignment Service shutdown complete');
  }
}