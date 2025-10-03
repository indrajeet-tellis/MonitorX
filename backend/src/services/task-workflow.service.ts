import { TaskService, Task } from './task.service';
import { SubtaskService } from './subtask.service';
import { TaskAssignmentService } from './task-assignment.service';
import { NotificationService } from './notification.service';

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  steps: WorkflowStep[];
  default: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkflowStep {
  id: string;
  name: string;
  description: string;
  fromStatus: string;
  toStatus: string;
  conditions?: {
    assigneeRequired?: boolean;
    completionPercentage?: number;
    dependenciesComplete?: boolean;
    fieldsRequired?: string[];
    customRules?: Array<{
      type: string;
      config: any;
    }>;
  };
  actions?: {
    notifyRoles?: string[];
    notifyUsers?: string[];
    assignTo?: string;
    updateFields?: Record<string, any>;
    createSubtasks?: Array<{
      title: string;
      assigneeId?: string;
    }>;
    requireApproval?: boolean;
  };
  transitions?: {
    automatic?: boolean;
    allowedRoles?: string[];
    timeout?: number; // in hours
  };
}

export interface WorkflowTransition {
  id: string;
  workflowId: string;
  stepId: string;
  taskId: string;
  fromStatus: string;
  toStatus: string;
  triggeredBy: string;
  triggeredAt: Date;
  approvedBy?: string;
  approvedAt?: Date;
  rejectedBy?: string;
  rejectedAt?: Date;
  rejectionReason?: string;
  metadata?: any;
}

export interface TaskWorkflow {
  id: string;
  taskId: string;
  workflowId: string;
  currentStep?: string;
  status: 'ACTIVE' | 'COMPLETED' | 'PAUSED' | 'CANCELLED';
  startedAt: Date;
  completedAt?: Date;
  transitions: string[]; // Transition IDs
  metadata: Record<string, any>;
}

export class TaskWorkflowService {
  private static instance: TaskWorkflowService;
  private workflows = new Map<string, WorkflowDefinition>();
  private taskWorkflows = new Map<string, TaskWorkflow>();
  private transitions = new Map<string, WorkflowTransition>();
  private taskService: TaskService;
  private subtaskService: SubtaskService;
  private assignmentService: TaskAssignmentService;
  private notificationService: NotificationService;

  private constructor() {
    this.taskService = TaskService.getInstance();
    this.subtaskService = SubtaskService.getInstance();
    this.assignmentService = TaskAssignmentService.getInstance();
    this.notificationService = NotificationService.getInstance();
    this.initializeDefaultWorkflows();
  }

  public static getInstance(): TaskWorkflowService {
    if (!TaskWorkflowService.instance) {
      TaskWorkflowService.instance = new TaskWorkflowService();
    }
    return TaskWorkflowService.instance;
  }

  /**
   * Create workflow definition
   */
  async createWorkflow(data: Omit<WorkflowDefinition, 'id' | 'createdAt' | 'updatedAt'>): Promise<WorkflowDefinition> {
    const workflow: WorkflowDefinition = {
      id: this.generateWorkflowId(),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
    };

    this.workflows.set(workflow.id, workflow);
    return workflow;
  }

  /**
   * Start workflow for task
   */
  async startWorkflow(taskId: string, workflowId: string, triggeredBy: string): Promise<TaskWorkflow> {
    const task = await this.taskService.getTask(taskId);
    if (!task) {
      throw new Error('Task not found');
    }

    const workflow = this.workflows.get(workflowId);
    if (!workflow) {
      throw new Error('Workflow not found');
    }

    // Check if task already has active workflow
    const existingWorkflow = await this.getTaskWorkflow(taskId);
    if (existingWorkflow && existingWorkflow.status === 'ACTIVE') {
      throw new Error('Task already has active workflow');
    }

    const taskWorkflow: TaskWorkflow = {
      id: this.generateTaskWorkflowId(),
      taskId,
      workflowId,
      status: 'ACTIVE',
      startedAt: new Date(),
      transitions: [],
      metadata: {},
    };

    this.taskWorkflows.set(taskWorkflow.id, taskWorkflow);

    // Log initial transition
    await this.logTransition(taskWorkflow.id, null, workflow.steps[0], taskId, task.status, task.status, triggeredBy);

    return taskWorkflow;
  }

  /**
   * Transition task to next step
   */
  async transitionTask(taskId: string, stepId: string, triggeredBy: string, data?: {
    approved?: boolean;
    rejectionReason?: string;
    metadata?: any;
  }): Promise<WorkflowTransition> {
    const task = await this.taskService.getTask(taskId);
    if (!task) {
      throw new Error('Task not found');
    }

    const taskWorkflow = await this.getTaskWorkflow(taskId);
    if (!taskWorkflow) {
      throw new Error('No active workflow for task');
    }

    const workflow = this.workflows.get(taskWorkflow.workflowId);
    if (!workflow) {
      throw new Error('Workflow not found');
    }

    const step = workflow.steps.find(s => s.id === stepId);
    if (!step) {
      throw new Error('Workflow step not found');
    }

    // Validate transition conditions
    const validationResult = await this.validateTransitionConditions(task, step);
    if (!validationResult.valid) {
      throw new Error(`Transition validation failed: ${validationResult.reason}`);
    }

    // Create transition
    const transition: WorkflowTransition = {
      id: this.generateTransitionId(),
      workflowId: workflow.id,
      stepId: step.id,
      taskId,
      fromStatus: task.status,
      toStatus: step.toStatus,
      triggeredBy,
      triggeredAt: new Date(),
      metadata: data?.metadata,
    };

    // Handle approval if required
    if (step.actions?.requireApproval) {
      if (data?.approved) {
        transition.approvedBy = triggeredBy;
        transition.approvedAt = new Date();
      } else if (data?.approved === false) {
        transition.rejectedBy = triggeredBy;
        transition.rejectedAt = new Date();
        transition.rejectionReason = data.rejectionReason;
        this.transitions.set(transition.id, transition);
        return transition;
      } else {
        // Waiting for approval
        this.transitions.set(transition.id, transition);
        return transition;
      }
    }

    // Update task status
    await this.taskService.updateTask(taskId, {
      status: step.toStatus as any,
      updatedBy: triggeredBy,
    });

    // Execute step actions
    await this.executeStepActions(task, step, triggeredBy);

    // Save transition
    this.transitions.set(transition.id, transition);
    taskWorkflow.transitions.push(transition.id);

    // Check if workflow is complete
    const nextStep = this.getNextStep(workflow, step);
    if (!nextStep) {
      taskWorkflow.status = 'COMPLETED';
      taskWorkflow.completedAt = new Date();
    } else {
      taskWorkflow.currentStep = nextStep.id;
    }

    this.taskWorkflows.set(taskWorkflow.id, taskWorkflow);

    return transition;
  }

  /**
   * Get workflow by ID
   */
  async getWorkflow(workflowId: string): Promise<WorkflowDefinition | null> {
    return this.workflows.get(workflowId) || null;
  }

  /**
   * Get task workflow
   */
  async getTaskWorkflow(taskId: string): Promise<TaskWorkflow | null> {
    for (const workflow of this.taskWorkflows.values()) {
      if (workflow.taskId === taskId && workflow.status === 'ACTIVE') {
        return workflow;
      }
    }
    return null;
  }

  /**
   * Get available transitions for task
   */
  async getAvailableTransitions(taskId: string, userId: string, userRole: string): Promise<WorkflowStep[]> {
    const task = await this.taskService.getTask(taskId);
    if (!task) {
      return [];
    }

    const taskWorkflow = await this.getTaskWorkflow(taskId);
    if (!taskWorkflow) {
      return [];
    }

    const workflow = this.workflows.get(taskWorkflow.workflowId);
    if (!workflow) {
      return [];
    }

    const availableSteps: WorkflowStep[] = [];

    for (const step of workflow.steps) {
      // Check if step is reachable from current status
      if (step.fromStatus === task.status || step.fromStatus === '*') {
        // Check user permissions
        if (this.canUserExecuteStep(step, userId, userRole)) {
          // Check if conditions are met
          const validation = await this.validateTransitionConditions(task, step);
          if (validation.valid) {
            availableSteps.push(step);
          }
        }
      }
    }

    return availableSteps;
  }

  /**
   * Get workflow statistics
   */
  async getWorkflowStatistics(workflowId?: string): Promise<{
    totalWorkflows: number;
    activeWorkflows: number;
    completedWorkflows: number;
    averageCompletionTime: number;
    stepStatistics: Record<string, number>;
    transitionSuccessRate: number;
  }> {
    let workflows = Array.from(this.workflows.values());

    if (workflowId) {
      workflows = workflows.filter(w => w.id === workflowId);
    }

    const activeWorkflows = Array.from(this.taskWorkflows.values())
      .filter(tw => tw.status === 'ACTIVE');

    const completedWorkflows = Array.from(this.taskWorkflows.values())
      .filter(tw => tw.status === 'COMPLETED');

    let totalCompletionTime = 0;
    let completedCount = 0;
    const stepStatistics: Record<string, number> = {};
    let successfulTransitions = 0;
    let totalTransitions = 0;

    for (const taskWorkflow of completedWorkflows) {
      if (taskWorkflow.completedAt) {
        totalCompletionTime += taskWorkflow.completedAt.getTime() - taskWorkflow.startedAt.getTime();
        completedCount++;
      }

      for (const transitionId of taskWorkflow.transitions) {
        const transition = this.transitions.get(transitionId);
        if (transition) {
          totalTransitions++;
          if (!transition.rejectedAt) {
            successfulTransitions++;
          }

          stepStatistics[transition.stepId] = (stepStatistics[transition.stepId] || 0) + 1;
        }
      }
    }

    const averageCompletionTime = completedCount > 0 ? totalCompletionTime / completedCount : 0;
    const transitionSuccessRate = totalTransitions > 0 ? (successfulTransitions / totalTransitions) * 100 : 0;

    return {
      totalWorkflows: workflows.length,
      activeWorkflows: activeWorkflows.length,
      completedWorkflows: completedWorkflows.length,
      averageCompletionTime,
      stepStatistics,
      transitionSuccessRate,
    };
  }

  private async validateTransitionConditions(task: Task, step: WorkflowStep): Promise<{
    valid: boolean;
    reason?: string;
  }> {
    if (!step.conditions) {
      return { valid: true };
    }

    // Check assignee requirement
    if (step.conditions.assigneeRequired && !task.assigneeId) {
      return { valid: false, reason: 'Task must be assigned' };
    }

    // Check completion percentage (would need subtask data)
    if (step.conditions.completionPercentage) {
      // This would require calculating actual completion percentage
      // For now, assume it's valid
    }

    // Check dependencies
    if (step.conditions.dependenciesComplete && task.dependencies.length > 0) {
      for (const depId of task.dependencies) {
        const depTask = await this.taskService.getTask(depId);
        if (depTask && depTask.status !== 'COMPLETED') {
          return { valid: false, reason: 'Dependencies not completed' };
        }
      }
    }

    // Check required fields
    if (step.conditions.fieldsRequired) {
      for (const field of step.conditions.fieldsRequired) {
        if (!task[field as keyof Task]) {
          return { valid: false, reason: `Required field ${field} is missing` };
        }
      }
    }

    return { valid: true };
  }

  private async executeStepActions(task: Task, step: WorkflowStep, triggeredBy: string): Promise<void> {
    if (!step.actions) {
      return;
    }

    // Send notifications
    if (step.actions.notifyRoles) {
      // This would require user service to get users by role
    }

    if (step.actions.notifyUsers) {
      for (const userId of step.actions.notifyUsers) {
        await this.notificationService.sendNotification({
          userId,
          type: 'WORKFLOW_TRANSITION',
          title: 'Task Status Updated',
          message: `Task "${task.title}" status changed to ${step.toStatus}`,
          metadata: {
            taskId: task.id,
            stepId: step.id,
            fromStatus: step.fromStatus,
            toStatus: step.toStatus,
          },
        });
      }
    }

    // Update fields
    if (step.actions.updateFields) {
      await this.taskService.updateTask(task.id, {
        ...step.actions.updateFields,
        updatedBy: triggeredBy,
      });
    }

    // Create subtasks
    if (step.actions.createSubtasks) {
      for (const subtaskData of step.actions.createSubtasks) {
        await this.subtaskService.createSubtask({
          parentTaskId: task.id,
          title: subtaskData.title,
          assigneeId: subtaskData.assigneeId,
        });
      }
    }

    // Auto-assign
    if (step.actions.assignTo) {
      await this.assignmentService.assignTask({
        taskId: task.id,
        assigneeId: step.actions.assignTo,
        assignedBy: triggeredBy,
      });
    }
  }

  private canUserExecuteStep(step: WorkflowStep, userId: string, userRole: string): boolean {
    if (!step.transitions) {
      return true;
    }

    // Check if user has required role
    if (step.transitions.allowedRoles && step.transitions.allowedRoles.length > 0) {
      return step.transitions.allowedRoles.includes(userRole);
    }

    return true;
  }

  private getNextStep(workflow: WorkflowDefinition, currentStep: WorkflowStep): WorkflowStep | null {
    const currentIndex = workflow.steps.findIndex(s => s.id === currentStep.id);
    if (currentIndex < workflow.steps.length - 1) {
      return workflow.steps[currentIndex + 1];
    }
    return null;
  }

  private async logTransition(
    taskWorkflowId: string,
    fromStep: WorkflowStep | null,
    toStep: WorkflowStep | null,
    taskId: string,
    fromStatus: string,
    toStatus: string,
    triggeredBy: string
  ): Promise<void> {
    const transition: WorkflowTransition = {
      id: this.generateTransitionId(),
      workflowId: taskWorkflowId,
      stepId: toStep?.id || '',
      taskId,
      fromStatus,
      toStatus,
      triggeredBy,
      triggeredAt: new Date(),
    };

    this.transitions.set(transition.id, transition);

    const taskWorkflow = this.taskWorkflows.get(taskWorkflowId);
    if (taskWorkflow) {
      taskWorkflow.transitions.push(transition.id);
      this.taskWorkflows.set(taskWorkflowId, taskWorkflow);
    }
  }

  private initializeDefaultWorkflows(): void {
    // Basic task workflow
    this.createWorkflow({
      name: 'Basic Task Workflow',
      description: 'Simple TODO -> IN_PROGRESS -> COMPLETED workflow',
      default: true,
      isActive: true,
      steps: [
        {
          id: 'step_1',
          name: 'Start Work',
          description: 'Begin working on the task',
          fromStatus: 'TODO',
          toStatus: 'IN_PROGRESS',
          conditions: {
            assigneeRequired: true,
          },
          actions: {
            notifyRoles: ['MANAGER'],
          },
        },
        {
          id: 'step_2',
          name: 'Complete Task',
          description: 'Mark the task as completed',
          fromStatus: 'IN_PROGRESS',
          toStatus: 'COMPLETED',
          conditions: {
            assigneeRequired: true,
          },
          actions: {
            notifyUsers: [], // Would be task creator
          },
        },
      ],
    });

    // Review workflow
    this.createWorkflow({
      name: 'Review Workflow',
      description: 'TODO -> IN_PROGRESS -> IN_REVIEW -> COMPLETED workflow',
      default: false,
      isActive: true,
      steps: [
        {
          id: 'review_step_1',
          name: 'Start Work',
          fromStatus: 'TODO',
          toStatus: 'IN_PROGRESS',
          conditions: {
            assigneeRequired: true,
          },
        },
        {
          id: 'review_step_2',
          name: 'Submit for Review',
          fromStatus: 'IN_PROGRESS',
          toStatus: 'IN_REVIEW',
          conditions: {
            assigneeRequired: true,
          },
          actions: {
            notifyRoles: ['MANAGER', 'REVIEWER'],
            requireApproval: true,
          },
        },
        {
          id: 'review_step_3',
          name: 'Complete',
          fromStatus: 'IN_REVIEW',
          toStatus: 'COMPLETED',
          actions: {
            notifyUsers: [], // Task assignee
          },
        },
      ],
    });
  }

  private generateWorkflowId(): string {
    return `workflow_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateTaskWorkflowId(): string {
    return `task_workflow_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateTransitionId(): string {
    return `transition_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Task Workflow Service...');
    console.log(`Total workflows: ${this.workflows.size}`);
    console.log(`Total task workflows: ${this.taskWorkflows.size}`);
    console.log(`Total transitions: ${this.transitions.size}`);
    console.log('Task Workflow Service shutdown complete');
  }
}