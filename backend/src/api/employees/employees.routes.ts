import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { EmployeeService } from '../../services/employee.service';
import { DepartmentService } from '../../services/department.service';
import { TeamService } from '../../services/team.service';
import { ShiftService } from '../../services/shift.service';
import { ResponseUtil } from '../../utils/response.util';
import { ValidationUtil } from '../../utils/validation.util';
import { AuthMiddleware, RoleBasedAccessMiddleware } from '../../middleware/auth.middleware';
import { EmployeeCreateInput, EmployeeUpdateInput } from '../../types';

const router = Router();

// Apply authentication middleware to all routes
router.use(AuthMiddleware.authenticate);

/**
 * GET /api/employees
 * Get paginated list of employees with filters
 */
router.get('/',
  RoleBasedAccessMiddleware.requirePermission('employee', 'read'),
  ValidationUtil.validate(ValidationUtil.schemas.employeeFilter, 'query'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const filters = {
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        departmentId: req.query.departmentId as string,
        teamId: req.query.teamId as string,
        shiftId: req.query.shiftId as string,
        role: req.query.role as any,
        isActive: req.query.isActive ? req.query.isActive === 'true' : undefined,
        search: req.query.search as string,
      };

      const result = await EmployeeService.getEmployees(
        filters,
        req.user.role,
        req.user.userId
      );

      ResponseUtil.success(res, result, 'Employees retrieved successfully');

    } catch (error) {
      console.error('Get employees error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve employees');
    }
  }
);

/**
 * GET /api/employees/search
 * Search employees by query
 */
router.get('/search',
  RoleBasedAccessMiddleware.requirePermission('employee', 'read'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { q, departmentId, teamId, role, isActive, limit } = req.query;

      if (!q || typeof q !== 'string') {
        ResponseUtil.badRequest(res, 'Search query is required');
        return;
      }

      const filters = {
        departmentId: departmentId as string,
        teamId: teamId as string,
        role: role as any,
        isActive: isActive ? isActive === 'true' : undefined,
        limit: limit ? Number(limit) : undefined,
      };

      const employees = await EmployeeService.searchEmployees(
        q,
        filters,
        req.user.role
      );

      ResponseUtil.success(res, { employees }, 'Search completed successfully');

    } catch (error) {
      console.error('Search employees error:', error);
      ResponseUtil.internalError(res, 'Failed to search employees');
    }
  }
);

/**
 * GET /api/employees/statistics
 * Get employee statistics
 */
router.get('/statistics',
  RoleBasedAccessMiddleware.requirePermission('employee', 'read'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { departmentId, teamId } = req.query;

      const statistics = await EmployeeService.getEmployeeStatistics(
        departmentId as string,
        teamId as string
      );

      ResponseUtil.success(res, statistics, 'Statistics retrieved successfully');

    } catch (error) {
      console.error('Get employee statistics error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve employee statistics');
    }
  }
);

/**
 * GET /api/employees/recent-joiners
 * Get recently joined employees
 */
router.get('/recent-joiners',
  RoleBasedAccessMiddleware.requirePermission('employee', 'read'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const days = req.query.days ? Number(req.query.days) : 30;

      const employees = await EmployeeService.getRecentJoiners(days);

      ResponseUtil.success(res, { employees }, 'Recent joiners retrieved successfully');

    } catch (error) {
      console.error('Get recent joiners error:', error);
      ResponseUtil.internalError(res, 'Failed to retrieve recent joiners');
    }
  }
);

/**
 * GET /api/employees/:id
 * Get employee by ID
 */
router.get('/:id',
  RoleBasedAccessMiddleware.requirePermission('employee', 'read'),
  ValidationUtil.validate(ValidationUtil.schemas.id, 'params'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { id } = req.params;

      const employee = await EmployeeService.getEmployeeById(
        id,
        req.user.role,
        req.user.userId
      );

      ResponseUtil.success(res, employee, 'Employee retrieved successfully');

    } catch (error) {
      console.error('Get employee error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to retrieve employee';

      if (errorMessage === 'EMPLOYEE_NOT_FOUND') {
        ResponseUtil.error(res, 'EMPLOYEE_NOT_FOUND', 'Employee not found', 404);
      } else if (errorMessage === 'INSUFFICIENT_PERMISSIONS') {
        ResponseUtil.forbidden(res, 'Insufficient permissions to view this employee');
      } else {
        ResponseUtil.internalError(res, 'Failed to retrieve employee');
      }
    }
  }
);

/**
 * POST /api/employees
 * Create new employee
 */
router.post('/',
  RoleBasedAccessMiddleware.requirePermission('employee', 'create'),
  ValidationUtil.validate(ValidationUtil.schemas.createEmployee, 'body'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const employeeData = req.body as EmployeeCreateInput;
      const { password } = req.body;

      if (!password) {
        ResponseUtil.badRequest(res, 'Password is required');
        return;
      }

      const employee = await EmployeeService.createEmployee(employeeData, password);

      ResponseUtil.success(res, employee, 'Employee created successfully', 201);

    } catch (error) {
      console.error('Create employee error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to create employee';

      if (errorMessage === 'EMAIL_EXISTS') {
        ResponseUtil.error(res, 'EMAIL_EXISTS', 'Email already exists', 409);
      } else if (errorMessage === 'PHONE_EXISTS') {
        ResponseUtil.error(res, 'PHONE_EXISTS', 'Phone number already exists', 409);
      } else if (errorMessage === 'Department not found') {
        ResponseUtil.error(res, 'DEPARTMENT_NOT_FOUND', 'Department not found', 404);
      } else if (errorMessage === 'Team not found') {
        ResponseUtil.error(res, 'TEAM_NOT_FOUND', 'Team not found', 404);
      } else if (errorMessage === 'Shift not found') {
        ResponseUtil.error(res, 'SHIFT_NOT_FOUND', 'Shift not found', 404);
      } else if (errorMessage.startsWith('Validation failed:')) {
        ResponseUtil.validationError(res, { general: errorMessage });
      } else {
        ResponseUtil.internalError(res, 'Failed to create employee');
      }
    }
  }
);

/**
 * PUT /api/employees/:id
 * Update employee
 */
router.put('/:id',
  RoleBasedAccessMiddleware.requirePermission('employee', 'update'),
  ValidationUtil.validate(ValidationUtil.schemas.id, 'params'),
  ValidationUtil.validate(ValidationUtil.schemas.updateEmployee, 'body'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { id } = req.params;
      const updateData = req.body as EmployeeUpdateInput;

      const updatedEmployee = await EmployeeService.updateEmployee(
        id,
        updateData,
        req.user.role,
        req.user.userId
      );

      ResponseUtil.success(res, updatedEmployee, 'Employee updated successfully');

    } catch (error) {
      console.error('Update employee error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to update employee';

      if (errorMessage === 'EMPLOYEE_NOT_FOUND') {
        ResponseUtil.error(res, 'EMPLOYEE_NOT_FOUND', 'Employee not found', 404);
      } else if (errorMessage === 'INSUFFICIENT_PERMISSIONS') {
        ResponseUtil.forbidden(res, 'Insufficient permissions to update this employee');
      } else if (errorMessage === 'EMAIL_EXISTS') {
        ResponseUtil.error(res, 'EMAIL_EXISTS', 'Email already exists', 409);
      } else if (errorMessage === 'PHONE_EXISTS') {
        ResponseUtil.error(res, 'PHONE_EXISTS', 'Phone number already exists', 409);
      } else if (errorMessage === 'Department not found') {
        ResponseUtil.error(res, 'DEPARTMENT_NOT_FOUND', 'Department not found', 404);
      } else if (errorMessage === 'Team not found') {
        ResponseUtil.error(res, 'TEAM_NOT_FOUND', 'Team not found', 404);
      } else if (errorMessage === 'Shift not found') {
        ResponseUtil.error(res, 'SHIFT_NOT_FOUND', 'Shift not found', 404);
      } else if (errorMessage.startsWith('Cannot update restricted fields:')) {
        ResponseUtil.forbidden(res, errorMessage);
      } else {
        ResponseUtil.internalError(res, 'Failed to update employee');
      }
    }
  }
);

/**
 * DELETE /api/employees/:id
 * Delete employee
 */
router.delete('/:id',
  RoleBasedAccessMiddleware.requirePermission('employee', 'delete'),
  ValidationUtil.validate(ValidationUtil.schemas.id, 'params'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { id } = req.params;

      const result = await EmployeeService.deleteEmployee(id, req.user.role);

      ResponseUtil.success(res, result, 'Employee deleted successfully');

    } catch (error) {
      console.error('Delete employee error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to delete employee';

      if (errorMessage === 'EMPLOYEE_NOT_FOUND') {
        ResponseUtil.error(res, 'EMPLOYEE_NOT_FOUND', 'Employee not found', 404);
      } else if (errorMessage === 'INSUFFICIENT_PERMISSIONS') {
        ResponseUtil.forbidden(res, 'Only admins can delete employees');
      } else if (errorMessage === 'Cannot delete employee with active sessions or assigned tasks') {
        ResponseUtil.error(res, 'EMPLOYEE_HAS_DEPENDENCIES', errorMessage, 409);
      } else {
        ResponseUtil.internalError(res, 'Failed to delete employee');
      }
    }
  }
);

/**
 * POST /api/employees/:id/deactivate
 * Deactivate employee
 */
router.post('/:id/deactivate',
  RoleBasedAccessMiddleware.requirePermission('employee', 'update'),
  ValidationUtil.validate(ValidationUtil.schemas.id, 'params'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { id } = req.params;

      const deactivatedEmployee = await EmployeeService.deactivateEmployee(
        id,
        req.user.role,
        req.user.userId
      );

      ResponseUtil.success(res, deactivatedEmployee, 'Employee deactivated successfully');

    } catch (error) {
      console.error('Deactivate employee error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to deactivate employee';

      if (errorMessage === 'EMPLOYEE_NOT_FOUND') {
        ResponseUtil.error(res, 'EMPLOYEE_NOT_FOUND', 'Employee not found', 404);
      } else if (errorMessage === 'INSUFFICIENT_PERMISSIONS') {
        ResponseUtil.forbidden(res, 'Insufficient permissions to deactivate this employee');
      } else if (errorMessage === 'Cannot deactivate employee with active attendance session') {
        ResponseUtil.error(res, 'EMPLOYEE_HAS_ACTIVE_SESSION', errorMessage, 409);
      } else if (errorMessage === 'Cannot deactivate employee with assigned tasks') {
        ResponseUtil.error(res, 'EMPLOYEE_HAS_ASSIGNED_TASKS', errorMessage, 409);
      } else {
        ResponseUtil.internalError(res, 'Failed to deactivate employee');
      }
    }
  }
);

/**
 * POST /api/employees/:id/probation-status
 * Update employee probation status
 */
router.post('/:id/probation-status',
  RoleBasedAccessMiddleware.requirePermission('employee', 'update'),
  ValidationUtil.validate(ValidationUtil.schemas.id, 'params'),
  ValidationUtil.validate(z.object({
    probationStatus: z.enum(['PROBATION', 'CONFIRMED', 'EXTENDED']),
  }), 'body'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { id } = req.params;
      const { probationStatus } = req.body;

      const updatedEmployee = await EmployeeService.updateProbationStatus(
        id,
        probationStatus,
        req.user.role
      );

      ResponseUtil.success(res, updatedEmployee, 'Probation status updated successfully');

    } catch (error) {
      console.error('Update probation status error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to update probation status';

      if (errorMessage === 'EMPLOYEE_NOT_FOUND') {
        ResponseUtil.error(res, 'EMPLOYEE_NOT_FOUND', 'Employee not found', 404);
      } else if (errorMessage === 'INSUFFICIENT_PERMISSIONS') {
        ResponseUtil.forbidden(res, 'Only admins can update probation status');
      } else {
        ResponseUtil.internalError(res, 'Failed to update probation status');
      }
    }
  }
);

/**
 * POST /api/employees/bulk-update
 * Bulk update employees
 */
router.post('/bulk-update',
  RoleBasedAccessMiddleware.requirePermission('employee', 'update'),
  ValidationUtil.validate(z.object({
    employeeIds: z.array(z.string().min(1)).min(1, 'At least one employee ID is required'),
    updateData: z.object({}).passthrough(), // Allow any update data fields
  }), 'body'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { employeeIds, updateData } = req.body;

      const results = await EmployeeService.bulkUpdateEmployees(
        employeeIds,
        updateData,
        req.user.role
      );

      ResponseUtil.success(res, { results }, 'Bulk update completed successfully');

    } catch (error) {
      console.error('Bulk update employees error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to bulk update employees';

      if (errorMessage === 'INSUFFICIENT_PERMISSIONS') {
        ResponseUtil.forbidden(res, 'Only admins can bulk update employees');
      } else {
        ResponseUtil.internalError(res, 'Failed to bulk update employees');
      }
    }
  }
);

/**
 * GET /api/employees/:id/profile-completion
 * Get employee profile completion status
 */
router.get('/:id/profile-completion',
  RoleBasedAccessMiddleware.requirePermission('employee', 'read'),
  ValidationUtil.validate(ValidationUtil.schemas.id, 'params'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { id } = req.params;

      // Check if user can view this employee's profile
      await EmployeeService.getEmployeeById(id, req.user.role, req.user.userId);

      const completionStatus = await EmployeeService.getProfileCompletionStatus(id);

      ResponseUtil.success(res, completionStatus, 'Profile completion status retrieved successfully');

    } catch (error) {
      console.error('Get profile completion error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to retrieve profile completion status';

      if (errorMessage === 'EMPLOYEE_NOT_FOUND') {
        ResponseUtil.error(res, 'EMPLOYEE_NOT_FOUND', 'Employee not found', 404);
      } else if (errorMessage === 'INSUFFICIENT_PERMISSIONS') {
        ResponseUtil.forbidden(res, 'Insufficient permissions to view this profile');
      } else {
        ResponseUtil.internalError(res, 'Failed to retrieve profile completion status');
      }
    }
  }
);

/**
 * POST /api/employees/:id/send-email
 * Send email notification to employee
 */
router.post('/:id/send-email',
  RoleBasedAccessMiddleware.requirePermission('employee', 'update'),
  ValidationUtil.validate(ValidationUtil.schemas.id, 'params'),
  ValidationUtil.validate(z.object({
    subject: z.string().min(1, 'Subject is required').max(200, 'Subject too long'),
    content: z.string().min(1, 'Content is required').max(5000, 'Content too long'),
  }), 'body'),
  async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        ResponseUtil.unauthorized(res, 'Authentication required');
        return;
      }

      const { id } = req.params;
      const { subject, content } = req.body;

      // Check if employee exists and user has permission
      await EmployeeService.getEmployeeById(id, req.user.role, req.user.userId);

      await EmployeeService.sendEmailNotification(id, subject, content);

      ResponseUtil.success(res, null, 'Email sent successfully');

    } catch (error) {
      console.error('Send email error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to send email';

      if (errorMessage === 'EMPLOYEE_NOT_FOUND') {
        ResponseUtil.error(res, 'EMPLOYEE_NOT_FOUND', 'Employee not found', 404);
      } else if (errorMessage === 'INSUFFICIENT_PERMISSIONS') {
        ResponseUtil.forbidden(res, 'Insufficient permissions to send email to this employee');
      } else {
        ResponseUtil.internalError(res, 'Failed to send email');
      }
    }
  }
);

export default router;