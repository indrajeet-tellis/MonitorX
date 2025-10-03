import { AttendanceSession, BreakRecord, SessionState, Employee } from '@prisma/client';
import { AttendanceModel } from '../models/attendance.model';
import { EmployeeModel } from '../models/employee.model';
import { ErrorCodes } from '../types';

export interface AttendanceSessionData {
  employeeId: string;
  loginTime?: Date;
  note?: string;
  location?: {
    latitude: number;
    longitude: number;
    address?: string;
  };
  deviceInfo?: {
    deviceId: string;
    deviceType: string;
    browser?: string;
    ip?: string;
  };
}

export interface BreakData {
  sessionId: string;
  breakType: 'LUNCH' | 'COFFEE' | 'OTHER';
  note?: string;
  isAutomatic?: boolean;
}

export class AttendanceService {
  /**
   * Punch in employee - start new attendance session
   */
  static async punchIn(
    employeeId: string,
    data: AttendanceSessionData = {},
    requesterRole: string,
    requesterId: string
  ): Promise<AttendanceSession> {
    try {
      // Check if employee exists and is active
      const employee = await EmployeeModel.findById(employeeId);
      if (!employee) {
        throw new Error(ErrorCodes.EMPLOYEE_NOT_FOUND);
      }

      if (!employee.isActive) {
        throw new Error('Employee is not active');
      }

      // Check permissions (employees can only punch in themselves)
      if (requesterId !== employeeId && requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      // Check if employee already has an active session
      const activeSession = await AttendanceModel.findActiveSession(employeeId);
      if (activeSession) {
        throw new Error('Employee already has an active session');
      }

      // Check if it's a working day for the employee's shift
      if (!this.isWorkingDay(employee)) {
        throw new Error('Today is not a working day for this employee');
      }

      // Validate punch in time (should be within reasonable working hours)
      const loginTime = data.loginTime || new Date();
      this.validatePunchInTime(loginTime, employee);

      // Create attendance session
      const session = await AttendanceModel.createSession({
        employeeId,
        loginTime,
      });

      // Log the punch in
      await this.logAttendanceEvent(employeeId, 'PUNCH_IN', {
        sessionId: session.id,
        loginTime,
        note: data.note,
        location: data.location,
        deviceInfo: data.deviceInfo,
      });

      return session;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Punch out employee - end attendance session
   */
  static async punchOut(
    employeeId: string,
    data: { note?: string; location?: any; deviceInfo?: any } = {},
    requesterRole: string,
    requesterId: string
  ): Promise<AttendanceSession> {
    try {
      // Check permissions
      if (requesterId !== employeeId && requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      // Find active session
      const activeSession = await AttendanceModel.findActiveSession(employeeId);
      if (!activeSession) {
        throw new Error('No active attendance session found');
      }

      // End any active break
      if (activeSession.breaks.some(b => !b.endTime)) {
        const activeBreak = activeSession.breaks.find(b => !b.endTime);
        if (activeBreak) {
          await AttendanceModel.endBreak(activeBreak.id, new Date());
        }
      }

      // Complete session
      const logoutTime = new Date();
      const completedSession = await AttendanceModel.completeSession(
        activeSession.id,
        logoutTime
      );

      // Log the punch out
      await this.logAttendanceEvent(employeeId, 'PUNCH_OUT', {
        sessionId: activeSession.id,
        logoutTime,
        note: data.note,
        location: data.location,
        deviceInfo: data.deviceInfo,
      });

      return completedSession;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get current active session for employee
   */
  static async getCurrentSession(
    employeeId: string,
    requesterRole: string,
    requesterId: string
  ): Promise<AttendanceSession | null> {
    try {
      // Check permissions
      if (requesterId !== employeeId && requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      const activeSession = await AttendanceModel.findActiveSession(employeeId);

      if (activeSession) {
        // Calculate current work time and break time
        const currentTime = new Date();
        const workTime = this.calculateCurrentWorkTime(activeSession, currentTime);
        const breakTime = this.calculateCurrentBreakTime(activeSession, currentTime);

        // Add calculated times to session
        return {
          ...activeSession,
          currentWorkTime: workTime,
          currentBreakTime: breakTime,
        } as any;
      }

      return null;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get attendance sessions for an employee
   */
  static async getEmployeeSessions(
    employeeId: string,
    filters: {
      page?: number;
      limit?: number;
      startDate?: Date;
      endDate?: Date;
    } = {},
    requesterRole: string,
    requesterId: string
  ) {
    try {
      // Check permissions
      if (requesterId !== employeeId && requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      const result = await AttendanceModel.findSessionsByEmployee(employeeId, filters);

      return {
        sessions: result.sessions,
        pagination: {
          page: filters.page || 1,
          limit: filters.limit || 10,
          total: result.total,
          totalPages: Math.ceil(result.total / (filters.limit || 10)),
        },
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get attendance statistics for employee or organization
   */
  static async getAttendanceStatistics(
    filters: {
      employeeId?: string;
      departmentId?: string;
      teamId?: string;
      startDate?: Date;
      endDate?: Date;
    } = {},
    requesterRole: string
  ) {
    try {
      // Only admins can view organization-wide statistics
      if (filters.departmentId || filters.teamId || !filters.employeeId) {
        if (requesterRole !== 'ADMIN') {
          throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
        }
      }

      const statistics = await AttendanceModel.getAttendanceAnalytics(
        filters.employeeId,
        filters.departmentId,
        filters.teamId,
        filters.startDate,
        filters.endDate
      );

      return statistics;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get attendance sessions with real-time status
   */
  static async getActiveSessions(
    filters: {
      departmentId?: string;
      teamId?: string;
      limit?: number;
    } = {},
    requesterRole: string
  ) {
    try {
      if (requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      // This would need to be implemented in the model
      // For now, return a placeholder
      return {
        activeSessions: [],
        totalActive: 0,
        onBreak: 0,
        working: 0,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Handle employee disconnection (start automatic break)
   */
  static async handleDisconnection(employeeId: string): Promise<void> {
    try {
      await AttendanceModel.handleDisconnection(employeeId);
    } catch (error) {
      console.error('Error handling disconnection:', error);
      throw error;
    }
  }

  /**
   * Handle employee reconnection (end automatic break if within grace period)
   */
  static async handleReconnection(employeeId: string): Promise<void> {
    try {
      await AttendanceModel.handleReconnection(employeeId);
    } catch (error) {
      console.error('Error handling reconnection:', error);
      throw error;
    }
  }

  /**
   * Get attendance summary for dashboard
   */
  static async getAttendanceSummary(
    employeeId: string,
    period: 'today' | 'week' | 'month' = 'today',
    requesterRole: string,
    requesterId: string
  ) {
    try {
      // Check permissions
      if (requesterId !== employeeId && requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      const now = new Date();
      let startDate: Date;
      let endDate: Date = now;

      switch (period) {
        case 'today':
          startDate = new Date(now);
          startDate.setHours(0, 0, 0, 0);
          break;
        case 'week':
          startDate = new Date(now);
          startDate.setDate(now.getDate() - now.getDay());
          startDate.setHours(0, 0, 0, 0);
          break;
        case 'month':
          startDate = new Date(now);
          startDate.setDate(1);
          startDate.setHours(0, 0, 0, 0);
          break;
      }

      const result = await AttendanceModel.findSessionsByEmployee(employeeId, {
        startDate,
        endDate,
        limit: 100,
      });

      const totalWorkHours = result.sessions.reduce((sum, session) => {
        return sum + (session.totalWorkTime || 0) / 60;
      }, 0);

      const totalBreakHours = result.sessions.reduce((sum, session) => {
        return sum + (session.totalBreakTime || 0) / 60;
      }, 0);

      const currentSession = await this.getCurrentSession(employeeId, requesterRole, requesterId);

      return {
        period,
        totalSessions: result.sessions.length,
        totalWorkHours: Math.round(totalWorkHours * 100) / 100,
        totalBreakHours: Math.round(totalBreakHours * 100) / 100,
        currentSession,
        averageWorkHours: result.sessions.length > 0 ? totalWorkHours / result.sessions.length : 0,
      };
    } catch (error) {
      throw error;
    }
  }

  // Private helper methods

  private static isWorkingDay(employee: any): boolean {
    if (!employee.shift) return true; // No shift means any day is working day

    const today = new Date();
    const currentDay = today.getDay(); // 0 = Sunday, 1 = Monday, etc.

    return employee.shift.workDays.includes(currentDay);
  }

  private static validatePunchInTime(loginTime: Date, employee: any): void {
    const hour = loginTime.getHours();

    // Allow punch-in between 5 AM and 11 PM
    if (hour < 5 || hour > 23) {
      throw new Error('Punch-in time is outside allowed working hours (5 AM - 11 PM)');
    }

    // If employee has a shift, check if it's reasonable time for that shift
    if (employee.shift) {
      const [shiftStartHour] = employee.shift.startTime.split(':').map(Number);
      const [shiftEndHour] = employee.shift.endTime.split(':').map(Number);

      // Allow punch-in up to 2 hours before shift start
      const earliestAllowed = shiftStartHour - 2;
      // Allow punch-in up to 4 hours after shift end
      const latestAllowed = shiftEndHour + 4;

      if (hour < earliestAllowed || hour > latestAllowed) {
        throw new Error(`Punch-in time is outside shift working hours`);
      }
    }
  }

  private static calculateCurrentWorkTime(session: AttendanceSession, currentTime: Date): number {
    const workStart = session.loginTime;
    let workEnd = currentTime;

    // Subtract break times
    let totalBreakMinutes = 0;
    for (const breakRecord of session.breaks) {
      if (breakRecord.endTime) {
        totalBreakMinutes += breakRecord.duration || 0;
      } else {
        // Active break
        totalBreakMinutes += Math.floor(
          (currentTime.getTime() - breakRecord.startTime.getTime()) / (1000 * 60)
        );
      }
    }

    const totalWorkMinutes = Math.floor(
      (workEnd.getTime() - workStart.getTime()) / (1000 * 60)
    ) - totalBreakMinutes;

    return Math.max(0, totalWorkMinutes);
  }

  private static calculateCurrentBreakTime(session: AttendanceSession, currentTime: Date): number {
    let totalBreakMinutes = 0;

    for (const breakRecord of session.breaks) {
      if (breakRecord.endTime) {
        totalBreakMinutes += breakRecord.duration || 0;
      } else {
        // Active break
        totalBreakMinutes += Math.floor(
          (currentTime.getTime() - breakRecord.startTime.getTime()) / (1000 * 60)
        );
      }
    }

    return totalBreakMinutes;
  }

  private static async logAttendanceEvent(
    employeeId: string,
    eventType: string,
    data: any
  ): Promise<void> {
    // In a real implementation, this would log to an audit table
    console.log(`Attendance Event: ${eventType} for employee ${employeeId}`, data);
  }

  /**
   * Validate attendance session data
   */
  static validateSessionData(data: AttendanceSessionData): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (data.loginTime && data.loginTime > new Date()) {
      errors.push('Login time cannot be in the future');
    }

    if (data.location) {
      if (typeof data.location.latitude !== 'number' ||
          typeof data.location.longitude !== 'number') {
        errors.push('Location must include valid latitude and longitude');
      }
    }

    if (data.note && data.note.length > 500) {
      errors.push('Note cannot exceed 500 characters');
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  /**
   * Get attendance compliance report
   */
  static async getComplianceReport(
    filters: {
      departmentId?: string;
      teamId?: string;
      startDate?: Date;
      endDate?: Date;
    } = {},
    requesterRole: string
  ) {
    try {
      if (requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      const analytics = await AttendanceModel.getAttendanceAnalytics(
        undefined,
        filters.departmentId,
        filters.teamId,
        filters.startDate,
        filters.endDate
      );

      // Calculate compliance metrics
      const complianceMetrics = {
        punctualityRate: analytics.punctualityRate,
        averageWorkHours: analytics.averageWorkHours,
        totalCompliantDays: 0, // Would need more detailed logic
        totalNonCompliantDays: 0,
        complianceScore: Math.min(100, analytics.punctualityRate), // Simplified
      };

      return {
        period: {
          startDate: filters.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          endDate: filters.endDate || new Date(),
        },
        metrics: complianceMetrics,
        analytics,
      };
    } catch (error) {
      throw error;
    }
  }
}