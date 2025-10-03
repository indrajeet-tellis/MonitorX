import { Router, Request, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { TaskService } from '../services/task.service';
import { SubtaskService } from '../services/subtask.service';
import { TaskAssignmentService } from '../services/task-assignment.service';
import { TaskWorkflowService } from '../services/task-workflow.service';
import { FileService } from '../services/file.service';
import { TaskAnalyticsService } from '../services/task-analytics.service';
import { AuditService } from '../services/audit.service';
import { z } from 'zod';

const router = Router();
const taskService = TaskService.getInstance();
const subtaskService = SubtaskService.getInstance();
const assignmentService = TaskAssignmentService.getInstance();
const workflowService = TaskWorkflowService.getInstance();
const fileService = FileService.getInstance();
const analyticsService = TaskAnalyticsService.getInstance();
const auditService = AuditService.getInstance();

// Request schemas
const createTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  assigneeId: z.string().optional(),
  projectId: z.string().optional(),
  dueDate: z.coerce.date().optional(),
  startDate: z.coerce.date().optional(),
  estimatedHours: z.number().positive().optional(),
  tags: z.array(z.string()).optional(),
  dependencies: z.array(z.string()).optional(),
  metadata: z.record(z.any()).optional(),
});

const updateTaskSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  status: z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  assigneeId: z.string().optional(),
  dueDate: z.coerce.date().optional(),
  startDate: z.coerce.date().optional(),
  estimatedHours: z.number().positive().optional(),
  actualHours: z.number().positive().optional(),
  tags: z.array(z.string()).optional(),
  metadata: z.record(z.any()).optional(),
});

const createSubtaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  assigneeId: z.string().optional(),
  dueDate: z.coerce.date().optional(),
  estimatedHours: z.number().positive().optional(),
  order: z.number().optional(),
  metadata: z.record(z.any()).optional(),
});

const bulkAssignSchema = z.object({
  taskIds: z.array(z.string()),
  assigneeId: z.string(),
  dueDate: z.coerce.date().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  message: z.string().optional(),
  metadata: z.record(z.any()).optional(),
});

const commentSchema = z.object({
  content: z.string().min(1),
  attachments: z.array(z.object({
    name: z.string(),
    url: z.string(),
    type: z.string(),
  })).optional(),
  mentions: z.array(z.string()).optional(),
  parentId: z.string().optional(),
});

const transitionSchema = z.object({
  stepId: z.string(),
  approved: z.boolean().optional(),
  rejectionReason: z.string().optional(),
  metadata: z.record(z.any()).optional(),
});

/**
 * POST /tasks
 * Create a new task
 */
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data = createTaskSchema.parse(req.body);
    const creatorId = req.user!.userId;

    const task = await taskService.createTask({
      ...data,
      creatorId,
    });

    // Log audit event
    await auditService.logEvent({
      userId: creatorId,
      action: 'TASK_CREATED',
      details: {
        taskId: task.id,
        title: task.title,
        priority: task.priority,
        assigneeId: task.assigneeId,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      category: 'TASK_MANAGEMENT',
      severity: 'LOW',
      outcome: 'SUCCESS',
    });

    res.status(201).json({
      success: true,
      data: task,
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request data', details: error.errors });
    }

    console.error('Error creating task:', error);
    res.status(500).json({ error: 'Failed to create task' });
  }
});

/**
 * GET /tasks
 * Get tasks with filtering
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      status,
      priority,
      assigneeId,
      creatorId,
      projectId,
      tags,
      dueDateStart,
      dueDateEnd,
      createdDateStart,
      createdDateEnd,
      search,
      limit = 50,
      offset = 0,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const filter: any = {};

    if (status) {
      filter.status = Array.isArray(status) ? status : [status];
    }

    if (priority) {
      filter.priority = Array.isArray(priority) ? priority : [priority];
    }

    if (assigneeId) filter.assigneeId = assigneeId as string;
    if (creatorId) filter.creatorId = creatorId as string;
    if (projectId) filter.projectId = projectId as string;
    if (tags) {
      filter.tags = Array.isArray(tags) ? tags : [tags];
    }

    if (dueDateStart && dueDateEnd) {
      filter.dueDateRange = {
        start: new Date(dueDateStart as string),
        end: new Date(dueDateEnd as string),
      };
    }

    if (createdDateStart && createdDateEnd) {
      filter.createdDateRange = {
        start: new Date(createdDateStart as string),
        end: new Date(createdDateEnd as string),
      };
    }

    if (search) filter.search = search as string;
    if (limit) filter.limit = parseInt(limit as string);
    if (offset) filter.offset = parseInt(offset as string);
    if (sortBy) filter.sortBy = sortBy as string;
    if (sortOrder) filter.sortOrder = sortOrder as string;

    const result = await taskService.getTasks(filter);

    res.json({
      success: true,
      data: result,
    });

  } catch (error) {
    console.error('Error getting tasks:', error);
    res.status(500).json({ error: 'Failed to get tasks' });
  }
});

/**
 * GET /tasks/:taskId
 * Get task by ID
 */
router.get('/:taskId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;

    const task = await taskService.getTask(taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    res.json({
      success: true,
      data: task,
    });

  } catch (error) {
    console.error('Error getting task:', error);
    res.status(500).json({ error: 'Failed to get task' });
  }
});

/**
 * PUT /tasks/:taskId
 * Update task
 */
router.put('/:taskId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;
    const data = updateTaskSchema.parse(req.body);
    const updatedBy = req.user!.userId;

    const updatedTask = await taskService.updateTask(taskId, {
      ...data,
      updatedBy,
    });

    // Log audit event
    await auditService.logEvent({
      userId: updatedBy,
      action: 'TASK_UPDATED',
      details: {
        taskId,
        changes: data,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      category: 'TASK_MANAGEMENT',
      severity: 'LOW',
      outcome: 'SUCCESS',
    });

    res.json({
      success: true,
      data: updatedTask,
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request data', details: error.errors });
    }

    console.error('Error updating task:', error);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

/**
 * DELETE /tasks/:taskId
 * Delete task
 */
router.delete('/:taskId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;
    const userId = req.user!.userId;

    const task = await taskService.getTask(taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Check permissions (creator or admin)
    if (task.creatorId !== userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    await taskService.deleteTask(taskId);

    // Log audit event
    await auditService.logEvent({
      userId,
      action: 'TASK_DELETED',
      details: {
        taskId,
        taskTitle: task.title,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      category: 'TASK_MANAGEMENT',
      severity: 'MEDIUM',
      outcome: 'SUCCESS',
    });

    res.json({
      success: true,
      message: 'Task deleted successfully',
    });

  } catch (error) {
    console.error('Error deleting task:', error);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

/**
 * POST /tasks/:taskId/complete
 * Complete task
 */
router.post('/:taskId/complete', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;
    const { completionNotes, actualHours, attachments } = req.body;
    const completedBy = req.user!.userId;

    const completedTask = await taskService.completeTask(taskId, {
      completedBy,
      completionNotes,
      actualHours,
      attachments,
    });

    // Log audit event
    await auditService.logEvent({
      userId: completedBy,
      action: 'TASK_COMPLETED',
      details: {
        taskId,
        completionNotes,
        actualHours,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      category: 'TASK_MANAGEMENT',
      severity: 'LOW',
      outcome: 'SUCCESS',
    });

    res.json({
      success: true,
      data: completedTask,
    });

  } catch (error) {
    console.error('Error completing task:', error);
    res.status(500).json({ error: 'Failed to complete task' });
  }
});

/**
 * GET /tasks/:taskId/subtasks
 * Get subtasks for a task
 */
router.get('/:taskId/subtasks', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;

    const subtasks = await subtaskService.getSubtasksByParent(taskId);

    res.json({
      success: true,
      data: subtasks,
    });

  } catch (error) {
    console.error('Error getting subtasks:', error);
    res.status(500).json({ error: 'Failed to get subtasks' });
  }
});

/**
 * POST /tasks/:taskId/subtasks
 * Create subtask
 */
router.post('/:taskId/subtasks', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;
    const data = createSubtaskSchema.parse(req.body);

    const subtask = await subtaskService.createSubtask({
      ...data,
      parentTaskId: taskId,
    });

    res.status(201).json({
      success: true,
      data: subtask,
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request data', details: error.errors });
    }

    console.error('Error creating subtask:', error);
    res.status(500).json({ error: 'Failed to create subtask' });
  }
});

/**
 * POST /tasks/:taskId/assign
 * Assign task to user
 */
router.post('/:taskId/assign', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;
    const { assigneeId, dueDate, priority, message, metadata } = req.body;
    const assignedBy = req.user!.userId;

    const assignment = await assignmentService.assignTask({
      taskId,
      assigneeId,
      assignedBy,
      dueDate: dueDate ? new Date(dueDate) : undefined,
      priority,
      message,
      metadata,
    });

    res.json({
      success: true,
      data: assignment,
    });

  } catch (error) {
    console.error('Error assigning task:', error);
    res.status(500).json({ error: 'Failed to assign task' });
  }
});

/**
 * POST /tasks/bulk-assign
 * Bulk assign tasks
 */
router.post('/bulk-assign', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data = bulkAssignSchema.parse(req.body);
    const assignedBy = req.user!.userId;

    const assignments = await assignmentService.bulkAssignTasks({
      ...data,
      assignedBy,
    });

    res.json({
      success: true,
      data: assignments,
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request data', details: error.errors });
    }

    console.error('Error bulk assigning tasks:', error);
    res.status(500).json({ error: 'Failed to bulk assign tasks' });
  }
});

/**
 * POST /tasks/:taskId/comments
 * Add comment to task
 */
router.post('/:taskId/comments', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;
    const { content, attachments, mentions, parentId } = commentSchema.parse(req.body);
    const authorId = req.user!.userId;

    const comment = await taskService.addTaskComment(taskId, {
      content,
      authorId,
      attachments,
      mentions,
      parentId,
    });

    res.status(201).json({
      success: true,
      data: comment,
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request data', details: error.errors });
    }

    console.error('Error adding comment:', error);
    res.status(500).json({ error: 'Failed to add comment' });
  }
});

/**
 * POST /tasks/:taskId/files
 * Upload files for task
 */
router.post('/:taskId/files', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;
    const { files } = req.body; // Array of file data
    const uploadedBy = req.user!.userId;

    const uploadResults = await fileService.uploadMultipleFiles(
      files.map((file: any) => ({
        file: file.data,
        originalName: file.originalName,
        mimeType: file.mimeType,
        size: file.size,
        uploadedBy,
        entityType: 'task',
        entityId: taskId,
        isPublic: false,
      }))
    );

    const successfulUploads = uploadResults.filter(result => result.success);
    const failedUploads = uploadResults.filter(result => !result.success);

    res.json({
      success: true,
      data: {
        uploaded: successfulUploads.map(result => result.file),
        failed: failedUploads.map(result => ({ error: result.error })),
      },
    });

  } catch (error) {
    console.error('Error uploading files:', error);
    res.status(500).json({ error: 'Failed to upload files' });
  }
});

/**
 * GET /tasks/:taskId/files
 * Get files for task
 */
router.get('/:taskId/files', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;

    const files = await fileService.getFilesByEntity('task', taskId);

    res.json({
      success: true,
      data: files,
    });

  } catch (error) {
    console.error('Error getting files:', error);
    res.status(500).json({ error: 'Failed to get files' });
  }
});

/**
 * POST /tasks/:taskId/workflow/start
 * Start workflow for task
 */
router.post('/:taskId/workflow/start', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;
    const { workflowId } = req.body;
    const triggeredBy = req.user!.userId;

    const taskWorkflow = await workflowService.startWorkflow(taskId, workflowId, triggeredBy);

    res.json({
      success: true,
      data: taskWorkflow,
    });

  } catch (error) {
    console.error('Error starting workflow:', error);
    res.status(500).json({ error: 'Failed to start workflow' });
  }
});

/**
 * POST /tasks/:taskId/workflow/transition
 * Transition task workflow
 */
router.post('/:taskId/workflow/transition', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { taskId } = req.params;
    const { stepId, approved, rejectionReason, metadata } = transitionSchema.parse(req.body);
    const triggeredBy = req.user!.userId;

    const transition = await workflowService.transitionTask(taskId, stepId, triggeredBy, {
      approved,
      rejectionReason,
      metadata,
    });

    res.json({
      success: true,
      data: transition,
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request data', details: error.errors });
    }

    console.error('Error transitioning workflow:', error);
    res.status(500).json({ error: 'Failed to transition workflow' });
  }
});

/**
 * GET /tasks/analytics
 * Get task analytics
 */
router.get('/analytics', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId, projectId, teamId, period } = req.query;

    let analytics;
    if (userId) {
      analytics = await analyticsService.getUserAnalytics(userId as string);
    } else if (projectId) {
      analytics = await analyticsService.getProjectAnalytics(projectId as string);
    } else if (teamId) {
      analytics = await analyticsService.getTeamAnalytics(teamId as string);
    } else {
      analytics = await taskService.getTaskStatistics();
    }

    res.json({
      success: true,
      data: analytics,
    });

  } catch (error) {
    console.error('Error getting analytics:', error);
    res.status(500).json({ error: 'Failed to get analytics' });
  }
});

/**
 * GET /tasks/statistics
 * Get task statistics
 */
router.get('/statistics', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.query;

    const statistics = await taskService.getTaskStatistics(userId as string);

    res.json({
      success: true,
      data: statistics,
    });

  } catch (error) {
    console.error('Error getting statistics:', error);
    res.status(500).json({ error: 'Failed to get statistics' });
  }
});

/**
 * GET /tasks/due
 * Get tasks due in specified period
 */
router.get('/due', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { startDate, endDate } = req.query;

    if (!startDate || !endDate) {
      return res.status(400).json({ error: 'Start and end dates are required' });
    }

    const tasks = await taskService.getTasksDueInPeriod(
      new Date(startDate as string),
      new Date(endDate as string)
    );

    res.json({
      success: true,
      data: tasks,
    });

  } catch (error) {
    console.error('Error getting due tasks:', error);
    res.status(500).json({ error: 'Failed to get due tasks' });
  }
});

/**
 * GET /tasks/overdue
 * Get overdue tasks
 */
router.get('/overdue', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tasks = await taskService.getOverdueTasks();

    res.json({
      success: true,
      data: tasks,
    });

  } catch (error) {
    console.error('Error getting overdue tasks:', error);
    res.status(500).json({ error: 'Failed to get overdue tasks' });
  }
});

export default router;