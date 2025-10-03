import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { AttendanceService } from '../../services/attendance.service';
import { BreakService } from '../../services/break.service';
import { TimerService } from '../../services/timer.service';
import { ResponseUtil } from '../../utils/response.util';
import { ValidationUtil } from '../../utils/validation.util';
import { AuthMiddleware, RoleBasedAccessMiddleware } from '../../middleware/auth.middleware';

const router = Router();

// Apply authentication middleware to all routes
router.use(AuthMiddleware.authenticate);

/**
 * POST /api/attendance/punch-in
 * Punch in employee - start new attendance session
 */
router.post('/punch-in',
  ValidationUtil.validate(z.object({
    note: z.string().max(500).optional(),
    location: z.object({
      latitude: z.number(),
      longitude: z.number(),
      address: z.string().optional(),
    }).optional(),
    deviceInfo: z.object({
      deviceId: z.string(),
      deviceType: z.string(),
      browser: z.string().optional(),
      ip: z.string().optional(),
    }).optional(),
  }), 'body'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { note, location, deviceInfo } = req.body;

      // Employees can only punch in themselves
      const employeeId = req.user.userId;
      const requesterRole = req.user.role;
      const requesterId = req.user.userId;

      const session = await AttendanceService.punchIn(employeeId, {
        note,
        location,
        deviceInfo,
      }, requesterRole, requesterId);

      // Start timer tracking
      TimerService.startTimer(session.id, session);

      ResponseUtil.success(res, session, 'Punched in successfully');

    } catch (error) {
      console.error('Punch in error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Punch in failed';

      if (errorMessage === 'Employee not found') {
        ResponseUtil.error(res, 'EMPLOYEE_NOT_FOUND', 'Employee not found', 404);
      } else if (errorMessage === 'Employee is not active') {
        ResponseUtil.error(res, 'EMPLOYEE_INACTIVE', 'Employee is not active', 403);
      } else if (errorMessage === 'Employee already has an active session') {
        ResponseUtil.error(res, 'ACTIVE_SESSION_EXISTS', 'Employee already has an active session', 409);
      } else if (errorMessage === 'Today is not a working day for this employee') {
        ResponseUtil.error(res, 'NON_WORKING_DAY', 'Today is not a working day for this employee', 400);
      } else if (errorMessage.includes('Punch-in time is outside')) {
        ResponseUtil.error(res, 'INVALID_PUNCH_TIME', errorMessage, 400);
      } else {
        ResponseUtil.internalError(res, 'Failed to punch in');
      }
    }
  }
);

/**
 * POST /api/attendance/punch-out
 * Punch out employee - end attendance session
 */
router.post('/punch-out',
  ValidationUtil.validate(z.object({
    note: z.string().max(500).optional(),
    location: z.object({
      latitude: z.number(),
      longitude: z.number(),
      address: z.string().optional(),
    }).optional(),
    deviceInfo: z.object({
      deviceId: z.string(),
      deviceType: z.string(),
      browser: z.string().optional(),
      ip: z.string().optional(),
    }).optional(),
  }), 'body'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { note, location, deviceInfo } = req.body;

      // Employees can only punch out themselves
      const employeeId = req.user.userId;
      const requesterRole = req.user.role;
      const requesterId = req.user.userId;

      const session = await AttendanceService.punchOut(employeeId, {
        note,
        location,
        deviceInfo,
      }, requesterRole, requesterId);

      // Stop timer tracking
      TimerService.stopTimer(session.id);

      ResponseUtil.success(res, session, 'Punched out successfully');

    } catch (error) {
      console.error('Punch out error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Punch out failed';

      if (errorMessage === 'No active attendance session found') {
        ResponseUtil.error(res, 'NO_ACTIVE_SESSION', 'No active attendance session found', 404);
      } else {
        ResponseUtil.internalError(res, 'Failed to punch out');
      }
    }
  }
);

/**
 * GET /api/attendance/current-session
 * Get current active session for employee
 */
router.get('/current-session',
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const employeeId = req.user.userId;
      const requesterRole = req.user.role;
      const requesterId = req.user.userId;

      const session = await AttendanceService.getCurrentSession(
        employeeId,
        requesterRole,
        requesterId
      );

      if (session) {
        // Update timer state
        const timerState = TimerService.updateTimerState(session.id, session);

        ResponseUtil.success(res, {
          session,
          timer: timerState,
        }, 'Current session retrieved successfully');
      } else {
        ResponseUtil.success(res, null, 'No active session found');
      }

    } catch (error) {
      console.error('Get current session error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve current session');
    }
  }
);

/**
 * POST /api/attendance/breaks/start
 * Start a break for an employee
 */
router.post('/breaks/start',
  ValidationUtil.validate(z.object({
    sessionId: z.string().min(1, 'Session ID is required'),
    breakType: z.enum(['LUNCH', 'COFFEE', 'OTHER']),
    note: z.string().max(500).optional(),
    reason: z.string().max(500).optional(),
  }), 'body'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { sessionId, breakType, note, reason } = req.body;
      const requesterRole = req.user.role;
      const requesterId = req.user.userId;

      const breakRecord = await BreakService.startBreak({
        sessionId,
        breakType,
        note,
        reason,
      }, requesterRole, requesterId);

      ResponseUtil.success(res, breakRecord, 'Break started successfully');

    } catch (error) {
      console.error('Start break error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to start break';

      if (errorMessage === 'Attendance session not found') {
        ResponseUtil.error(res, 'SESSION_NOT_FOUND', 'Attendance session not found', 404);
      } else if (errorMessage === 'Cannot start break. Employee is not punched in') {
        ResponseUtil.error(res, 'INVALID_SESSION_STATE', 'Cannot start break. Employee is not punched in', 400);
      } else if (errorMessage === 'Employee already has an active break') {
        ResponseUtil.error(res, 'ACTIVE_BREAK_EXISTS', 'Employee already has an active break', 409);
      } else if (errorMessage.includes('Cannot start break immediately')) {
        ResponseUtil.error(res, 'INVALID_BREAK_TIME', errorMessage, 400);
      } else if (errorMessage.includes('Lunch breaks should be taken')) {
        ResponseUtil.error(res, 'INVALID_LUNCH_TIME', errorMessage, 400);
      } else {
        ResponseUtil.internalError(res, 'Failed to start break');
      }
    }
  }
);

/**
 * POST /api/attendance/breaks/end
 * End a break for an employee
 */
router.post('/breaks/end',
  ValidationUtil.validate(z.object({
    breakId: z.string().min(1, 'Break ID is required'),
    note: z.string().max(500).optional(),
    reason: z.string().max(500).optional(),
  }), 'body'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { breakId, note, reason } = req.body;
      const requesterRole = req.user.role;
      const requesterId = req.user.userId;

      const breakRecord = await BreakService.endBreak({
        breakId,
        note,
        reason,
      }, requesterRole, requesterId);

      ResponseUtil.success(res, breakRecord, 'Break ended successfully');

    } catch (error) {
      console.error('End break error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to end break';

      if (errorMessage === 'Break record not found') {
        ResponseUtil.error(res, 'BREAK_NOT_FOUND', 'Break record not found', 404);
      } else if (errorMessage === 'Break has already ended') {
        ResponseUtil.error(res, 'BREAK_ALREADY_ENDED', 'Break has already ended', 409);
      } else if (errorMessage.includes('Break duration must be at least')) {
        ResponseUtil.error(res, 'INVALID_BREAK_DURATION', errorMessage, 400);
      } else {
        ResponseUtil.internalError(res, 'Failed to end break');
      }
    }
  }
);

/**
 * GET /api/attendance/breaks/active
 * Get active break for an employee
 */
router.get('/breaks/active',
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const employeeId = req.user.userId;
      const requesterRole = req.user.role;
      const requesterId = req.user.userId;

      const activeBreak = await BreakService.getActiveBreak(
        employeeId,
        requesterRole,
        requesterId
      );

      if (activeBreak) {
        // Calculate current break duration
        const now = new Date();
        const currentDuration = Math.floor(
          (now.getTime() - activeBreak.startTime.getTime()) / (1000 * 60)
        );

        ResponseUtil.success(res, {
          break: activeBreak,
          currentDuration,
        }, 'Active break retrieved successfully');
      } else {
        ResponseUtil.success(res, null, 'No active break found');
      }

    } catch (error) {
      console.error('Get active break error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve active break');
    }
  }
);

/**
 * GET /api/attendance/sessions
 * Get attendance sessions for an employee
 */
router.get('/sessions',
  ValidationUtil.validate(ValidationUtil.schemas.pagination.merge(
    ValidationUtil.schemas.dateRange
  ), 'query'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const employeeId = req.user.userId;
      const requesterRole = req.user.role;
      const requesterId = req.user.userId;

      const filters = {
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
        endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
      };

      const result = await AttendanceService.getEmployeeSessions(
        employeeId,
        filters,
        requesterRole,
        requesterId
      );

      ResponseUtil.success(res, result, 'Attendance sessions retrieved successfully');

    } catch (error) {
      console.error('Get sessions error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve attendance sessions');
    }
  }
);

/**
 * GET /api/attendance/analytics
 * Get attendance statistics for employee or organization
 */
router.get('/analytics',
  ValidationUtil.validate(z.object({
    employeeId: z.string().optional(),
    departmentId: z.string().optional(),
    teamId: z.string().optional(),
    startDate: z.string().datetime().optional(),
    endDate: z.string().datetime().optional(),
  }), 'query'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      // Only admins can view organization-wide statistics
      const isAdmin = req.user.role === 'ADMIN';
      const requestedEmployeeId = req.query.employeeId;

      if (!isAdmin && requestedEmployeeId && requestedEmployeeId !== req.user.userId) {
        ResponseUtil.forbidden(res, 'Insufficient permissions to view other employee analytics');
        return;
      }

      const filters = {
        employeeId: requestedEmployeeId || req.user.userId,
        departmentId: req.query.departmentId as string,
        teamId: req.query.teamId as string,
        startDate: req.query.startDate ? new Date(req.query.startDate) : undefined,
        endDate: req.query.endDate ? new Date(req.query.endDate) : undefined,
      };

      const statistics = await AttendanceService.getAttendanceStatistics(
        filters,
        req.user.role
      );

      ResponseUtil.success(res, statistics, 'Attendance analytics retrieved successfully');

    } catch (error) {
      console.error('Get analytics error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve attendance analytics');
    }
  }
);

/**
 * GET /api/attendance/summary
 * Get attendance summary for dashboard
 */
router.get('/summary',
  ValidationUtil.validate(z.object({
    period: z.enum(['today', 'week', 'month']).default('today'),
    employeeId: z.string().optional(),
  }), 'query'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { period, employeeId } = req.query;
      const isAdmin = req.user.role === 'ADMIN';

      // Non-admins can only view their own summary
      const targetEmployeeId = employeeId || req.user.userId;
      if (!isAdmin && targetEmployeeId !== req.user.userId) {
        ResponseUtil.forbidden(res, 'Insufficient permissions to view other employee summary');
        return;
      }

      const summary = await AttendanceService.getAttendanceSummary(
        targetEmployeeId,
        period as 'today' | 'week' | 'month',
        req.user.role,
        req.user.userId
      );

      ResponseUtil.success(res, summary, 'Attendance summary retrieved successfully');

    } catch (error) {
      console.error('Get summary error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve attendance summary');
    }
  }
);

/**
 * GET /api/attendance/breaks/history
 * Get break history for an employee
 */
router.get('/breaks/history',
  ValidationUtil.validate(ValidationUtil.schemas.pagination.merge(
    ValidationUtil.schemas.dateRange
  ).merge(
    z.object({
      breakType: z.enum(['LUNCH', 'COFFEE', 'OTHER']).optional(),
    })
  ), 'query'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const employeeId = req.user.userId;
      const requesterRole = req.user.role;
      const requesterId = req.user.userId;

      const filters = {
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
        endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
        breakType: req.query.breakType as any,
      };

      const result = await BreakService.getBreakHistory(
        employeeId,
        filters,
        requesterRole,
        requesterId
      );

      ResponseUtil.success(res, result, 'Break history retrieved successfully');

    } catch (error) {
      console.error('Get break history error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve break history');
    }
  }
);

/**
 * GET /api/attendance/breaks/analytics
 * Get break analytics for employee or organization
 */
router.get('/breaks/analytics',
  ValidationUtil.validate(z.object({
    employeeId: z.string().optional(),
    departmentId: z.string().optional(),
    teamId: z.string().optional(),
    startDate: z.string().datetime().optional(),
    endDate: z.string().datetime().optional(),
  }), 'query'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const isAdmin = req.user.role === 'ADMIN';
      const requestedEmployeeId = req.query.employeeId;

      if (!isAdmin && requestedEmployeeId && requestedEmployeeId !== req.user.userId) {
        ResponseUtil.forbidden(res, 'Insufficient permissions to view other employee break analytics');
        return;
      }

      const filters = {
        employeeId: requestedEmployeeId || req.user.userId,
        departmentId: req.query.departmentId as string,
        teamId: req.query.teamId as string,
        startDate: req.query.startDate ? new Date(req.query.startDate) : undefined,
        endDate: req.query.endDate ? new Date(req.query.endDate) : undefined,
      };

      const analytics = await BreakService.getBreakAnalytics(
        filters,
        req.user.role
      );

      ResponseUtil.success(res, analytics, 'Break analytics retrieved successfully');

    } catch (error) {
      console.error('Get break analytics error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve break analytics');
    }
  }
);

/**
 * GET /api/attendance/timer/alerts
 * Get timer alerts for current session
 */
router.get('/timer/alerts',
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const employeeId = req.user.userId;

      // Get current session
      const currentSession = await AttendanceService.getCurrentSession(
        employeeId,
        req.user.role,
        req.user.userId
      );

      if (!currentSession) {
        ResponseUtil.success(res, [], 'No active session found');
        return;
      }

      const alerts = await TimerService.getTimerAlerts(currentSession);

      ResponseUtil.success(res, { alerts }, 'Timer alerts retrieved successfully');

    } catch (error) {
      console.error('Get timer alerts error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve timer alerts');
    }
  }
);

/**
 * GET /api/attendance/timer/state
 * Get current timer state for active session
 */
router.get('/timer/state',
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const employeeId = req.user.userId;

      // Get current session
      const currentSession = await AttendanceService.getCurrentSession(
        employeeId,
        req.user.role,
        req.user.userId
      );

      if (!currentSession) {
        ResponseUtil.success(res, null, 'No active session found');
        return;
      }

      const timerState = TimerService.updateTimerState(currentSession.id, currentSession);

      ResponseUtil.success(res, timerState, 'Timer state retrieved successfully');

    } catch (error) {
      console.error('Get timer state error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve timer state');
    }
  }
);

// Admin-only routes
router.use(RoleBasedAccessMiddleware.requirePermission('attendance', 'admin'));

/**
 * GET /api/attendance/active-sessions
 * Get all active attendance sessions (Admin only)
 */
router.get('/active-sessions',
  ValidationUtil.validate(z.object({
    departmentId: z.string().optional(),
    teamId: z.string().optional(),
    limit: z.string().transform(Number).pipe(z.number().min(1).max(100)).optional(),
  }), 'query'),
  async (req: Request, res: Response) => {
    try {
      const filters = {
        departmentId: req.query.departmentId as string,
        teamId: req.query.teamId as string,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      };

      const result = await AttendanceService.getActiveSessions(filters, req.user.role);

      ResponseUtil.success(res, result, 'Active sessions retrieved successfully');

    } catch (error) {
      console.error('Get active sessions error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve active sessions');
    }
  }
);

/**
 * GET /api/attendance/compliance-report
 * Get attendance compliance report (Admin only)
 */
router.get('/compliance-report',
  ValidationUtil.validate(ValidationUtil.schemas.dateRange.merge(
    z.object({
      departmentId: z.string().optional(),
      teamId: z.string().optional(),
    })
  ), 'query'),
  async (req: Request, res: Response) => {
    try {
      const filters = {
        departmentId: req.query.departmentId as string,
        teamId: req.query.teamId as string,
        startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
        endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
      };

      const report = await AttendanceService.getComplianceReport(
        filters,
        req.user.role
      );

      ResponseUtil.success(res, report, 'Compliance report retrieved successfully');

    } catch (error) {
      console.error('Get compliance report error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve compliance report');
    }
  }
);

/**
 * GET /api/attendance/breaks/compliance-report
 * Get break compliance report (Admin only)
 */
router.get('/breaks/compliance-report',
  ValidationUtil.validate(ValidationUtil.schemas.dateRange.merge(
    z.object({
      departmentId: z.string().optional(),
      teamId: z.string().optional(),
    })
  ), 'query'),
  async (req: Request, res: Response) => {
    try {
      const filters = {
        departmentId: req.query.departmentId as string,
        teamId: req.query.teamId as string,
        startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
        endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
      };

      const report = await BreakService.getBreakComplianceReport(
        filters,
        req.user.role
      );

      ResponseUtil.success(res, report, 'Break compliance report retrieved successfully');

    } catch (error) {
      console.error('Get break compliance report error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve break compliance report');
    }
  }
);

export default router;