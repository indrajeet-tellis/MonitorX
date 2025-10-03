import { BreakRecord, BreakType, AttendanceSession } from '@prisma/client';
import { AttendanceModel } from '../models/attendance.model';
import { ErrorCodes } from '../types';

export interface BreakStartData {
  sessionId: string;
  breakType: BreakType;
  note?: string;
  isAutomatic?: boolean;
  reason?: string;
}

export interface BreakEndData {
  breakId: string;
  note?: string;
  reason?: string;
}

export class BreakService {
  /**
   * Start a break for an employee
   */
  static async startBreak(
    breakData: BreakStartData,
    requesterRole: string,
    requesterId: string
  ): Promise<BreakRecord> {
    try {
      // Validate session exists and is active
      const session = await AttendanceModel.getSessionById(breakData.sessionId);
      if (!session) {
        throw new Error('Attendance session not found');
      }

      if (session.lastKnownState !== 'PUNCHED_IN') {
        throw new Error('Cannot start break. Employee is not punched in');
      }

      // Check permissions
      if (session.employeeId !== requesterId && requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      // Check if employee already has an active break
      const hasActiveBreak = session.breaks.some(b => !b.endTime);
      if (hasActiveBreak) {
        throw new Error('Employee already has an active break');
      }

      // Validate break type and timing
      this.validateBreakStart(breakData, session);

      // Create break record
      const breakRecord = await AttendanceModel.startBreak({
        sessionId: breakData.sessionId,
        startTime: new Date(),
        breakType: breakData.breakType,
        isAutomatic: breakData.isAutomatic || false,
      });

      // Log break start
      await this.logBreakEvent(session.employeeId, 'BREAK_START', {
        breakId: breakRecord.id,
        breakType: breakData.breakType,
        isAutomatic: breakData.isAutomatic,
        note: breakData.note,
        reason: breakData.reason,
      });

      return breakRecord;
    } catch (error) {
      throw error;
    }
  }

  /**
   * End a break for an employee
   */
  static async endBreak(
    breakData: BreakEndData,
    requesterRole: string,
    requesterId: string
  ): Promise<BreakRecord> {
    try {
      // Get break record with session info
      const breakRecord = await this.getBreakWithSession(breakData.breakId);
      if (!breakRecord) {
        throw new Error('Break record not found');
      }

      if (breakRecord.endTime) {
        throw new Error('Break has already ended');
      }

      // Check permissions
      if (breakRecord.session.employeeId !== requesterId && requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      // Validate break end timing
      this.validateBreakEnd(breakRecord);

      // End the break
      const endTime = new Date();
      const updatedBreak = await AttendanceModel.endBreak(
        breakData.breakId,
        endTime
      );

      // Log break end
      await this.logBreakEvent(breakRecord.session.employeeId, 'BREAK_END', {
        breakId: breakData.breakId,
        duration: updatedBreak.duration,
        note: breakData.note,
        reason: breakData.reason,
      });

      return updatedBreak;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get active break for an employee
   */
  static async getActiveBreak(
    employeeId: string,
    requesterRole: string,
    requesterId: string
  ): Promise<BreakRecord | null> {
    try {
      // Check permissions
      if (employeeId !== requesterId && requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      const activeSession = await AttendanceModel.findActiveSession(employeeId);
      if (!activeSession) {
        return null;
      }

      const activeBreak = activeSession.breaks.find(b => !b.endTime);
      return activeBreak || null;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get break history for an employee
   */
  static async getBreakHistory(
    employeeId: string,
    filters: {
      page?: number;
      limit?: number;
      startDate?: Date;
      endDate?: Date;
      breakType?: BreakType;
    } = {},
    requesterRole: string,
    requesterId: string
  ) {
    try {
      // Check permissions
      if (employeeId !== requesterId && requesterRole !== 'ADMIN') {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      // Get sessions with breaks
      const sessionResult = await AttendanceModel.findSessionsByEmployee(employeeId, {
        startDate: filters.startDate,
        endDate: filters.endDate,
        limit: 100, // Get more sessions for comprehensive break history
      });

      // Extract all breaks from sessions
      let allBreaks: (BreakRecord & { sessionDate: Date; sessionId: string })[] = [];

      sessionResult.sessions.forEach(session => {
        session.breaks.forEach(breakRecord => {
          if (!filters.breakType || breakRecord.breakType === filters.breakType) {
            allBreaks.push({
              ...breakRecord,
              sessionDate: session.loginTime,
              sessionId: session.id,
            });
          }
        });
      });

      // Sort by start time (most recent first)
      allBreaks.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

      // Apply pagination
      const page = filters.page || 1;
      const limit = filters.limit || 20;
      const startIndex = (page - 1) * limit;
      const endIndex = startIndex + limit;

      const paginatedBreaks = allBreaks.slice(startIndex, endIndex);

      return {
        breaks: paginatedBreaks,
        pagination: {
          page,
          limit,
          total: allBreaks.length,
          totalPages: Math.ceil(allBreaks.length / limit),
        },
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get break analytics for employee or organization
   */
  static async getBreakAnalytics(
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
      if (requesterRole !== 'ADMIN' && filters.employeeId !== filters.employeeId) {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      const analytics = await AttendanceModel.getAttendanceAnalytics(
        filters.employeeId,
        filters.departmentId,
        filters.teamId,
        filters.startDate,
        filters.endDate
      );

      // Extract break-specific analytics
      const breakAnalytics = {
        totalBreaks: 0,
        totalBreakHours: analytics.totalBreakHours,
        averageBreakDuration: 0,
        breakTypeDistribution: analytics.breakTypeStats,
        breakFrequency: 0, // Breaks per working day
        complianceRate: 0, // Percentage of breaks within allowed duration
      };

      // Calculate additional metrics
      if (analytics.totalSessions > 0) {
        breakAnalytics.breakFrequency = analytics.totalBreaks / analytics.totalSessions;
        breakAnalytics.averageBreakDuration = analytics.totalBreakHours / analytics.totalBreaks;
      }

      // Validate break durations for compliance
      const validBreaks = this.validateBreakCompliance(analytics.breakTypeStats);
      breakAnalytics.complianceRate = validBreaks.complianceRate;

      return breakAnalytics;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Handle automatic break start (e.g., due to system inactivity)
   */
  static async startAutomaticBreak(
    employeeId: string,
    reason: string = 'System inactivity detected'
  ): Promise<BreakRecord | null> {
    try {
      const activeSession = await AttendanceModel.findActiveSession(employeeId);
      if (!activeSession || activeSession.lastKnownState !== 'PUNCHED_IN') {
        return null;
      }

      // Check if already on break
      const hasActiveBreak = activeSession.breaks.some(b => !b.endTime);
      if (hasActiveBreak) {
        return null;
      }

      // Start automatic break
      const breakRecord = await AttendanceModel.startBreak({
        sessionId: activeSession.id,
        startTime: new Date(),
        breakType: BreakType.OTHER,
        isAutomatic: true,
      });

      // Log automatic break
      await this.logBreakEvent(employeeId, 'AUTO_BREAK_START', {
        breakId: breakRecord.id,
        reason,
      });

      return breakRecord;
    } catch (error) {
      console.error('Error starting automatic break:', error);
      return null;
    }
  }

  /**
   * Handle automatic break end (e.g., user activity detected)
   */
  static async endAutomaticBreak(
    employeeId: string
  ): Promise<BreakRecord | null> {
    try {
      const activeSession = await AttendanceModel.findActiveSession(employeeId);
      if (!activeSession) {
        return null;
      }

      const activeBreak = activeSession.breaks.find(b => !b.endTime && b.isAutomatic);
      if (!activeBreak) {
        return null;
      }

      // End automatic break
      const endTime = new Date();
      const updatedBreak = await AttendanceModel.endBreak(
        activeBreak.id,
        endTime
      );

      // Log automatic break end
      await this.logBreakEvent(employeeId, 'AUTO_BREAK_END', {
        breakId: activeBreak.id,
        duration: updatedBreak.duration,
      });

      return updatedBreak;
    } catch (error) {
      console.error('Error ending automatic break:', error);
      return null;
    }
  }

  /**
   * Get break compliance report
   */
  static async getBreakComplianceReport(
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

      const analytics = await this.getBreakAnalytics(filters, requesterRole);

      // Define break duration limits (in minutes)
      const breakLimits = {
        [BreakType.LUNCH]: { max: 60, ideal: 30 },
        [BreakType.COFFEE]: { max: 20, ideal: 10 },
        [BreakType.OTHER]: { max: 30, ideal: 15 },
      };

      const complianceDetails = Object.entries(analytics.breakTypeDistribution).map(
        ([breakType, totalMinutes]) => {
          const limit = breakLimits[breakType as BreakType];
          const avgDuration = totalMinutes / (analytics.totalBreaks || 1);

          return {
            breakType,
            totalMinutes,
            averageDuration: Math.round(avgDuration),
            isCompliant: avgDuration <= limit.max,
            limit: limit.max,
            ideal: limit.ideal,
            overage: Math.max(0, avgDuration - limit.max),
          };
        }
      );

      const overallCompliance = complianceDetails.every(detail => detail.isCompliant);

      return {
        period: {
          startDate: filters.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          endDate: filters.endDate || new Date(),
        },
        overallCompliance,
        complianceScore: Math.round(analytics.complianceRate),
        totalBreakHours: analytics.totalBreakHours,
        averageBreakDuration: analytics.averageBreakDuration,
        breakFrequency: analytics.breakFrequency,
        breakdown: complianceDetails,
        recommendations: this.generateBreakRecommendations(complianceDetails),
      };
    } catch (error) {
      throw error;
    }
  }

  // Private helper methods

  private static async getBreakWithSession(breakId: string): Promise<(BreakRecord & { session: AttendanceSession }) | null> {
    // This would need to be implemented in the model
    // For now, return a placeholder
    return null;
  }

  private static validateBreakStart(breakData: BreakStartData, session: AttendanceSession): void {
    const now = new Date();
    const sessionStart = session.loginTime;
    const minutesSinceSessionStart = Math.floor(
      (now.getTime() - sessionStart.getTime()) / (1000 * 60)
    );

    // Don't allow breaks immediately after punch-in (minimum 5 minutes)
    if (minutesSinceSessionStart < 5 && !breakData.isAutomatic) {
      throw new Error('Cannot start break immediately after punch-in. Please wait at least 5 minutes.');
    }

    // Validate lunch break timing (should be within reasonable lunch hours)
    if (breakData.breakType === BreakType.LUNCH) {
      const hour = now.getHours();
      if (hour < 11 || hour > 15) {
        throw new Error('Lunch breaks should be taken between 11 AM and 3 PM');
      }
    }
  }

  private static validateBreakEnd(breakRecord: BreakRecord): void {
    const now = new Date();
    const breakDuration = Math.floor(
      (now.getTime() - breakRecord.startTime.getTime()) / (1000 * 60)
    );

    // Check maximum break durations
    const maxDurations = {
      [BreakType.LUNCH]: 120, // 2 hours
      [BreakType.COFFEE]: 30, // 30 minutes
      [BreakType.OTHER]: 60, // 1 hour
    };

    const maxDuration = maxDurations[breakRecord.breakType];
    if (breakDuration > maxDuration) {
      console.warn(`Break duration (${breakDuration} minutes) exceeds maximum allowed (${maxDuration} minutes)`);
    }

    // Don't allow breaks shorter than 1 minute (except automatic breaks)
    if (breakDuration < 1 && !breakRecord.isAutomatic) {
      throw new Error('Break duration must be at least 1 minute');
    }
  }

  private static validateBreakCompliance(breakTypeStats: Record<string, number>): {
    compliantBreaks: number;
    totalBreaks: number;
    complianceRate: number;
  } {
    const breakLimits = {
      [BreakType.LUNCH]: 60,
      [BreakType.COFFEE]: 20,
      [BreakType.OTHER]: 30,
    };

    let compliantBreaks = 0;
    let totalBreaks = 0;

    Object.entries(breakTypeStats).forEach(([breakType, totalMinutes]) => {
      const limit = breakLimits[breakType as BreakType];
      if (totalMinutes <= limit) {
        compliantBreaks++;
      }
      totalBreaks++;
    });

    const complianceRate = totalBreaks > 0 ? (compliantBreaks / totalBreaks) * 100 : 100;

    return { compliantBreaks, totalBreaks, complianceRate };
  }

  private static generateBreakRecommendations(complianceDetails: any[]): string[] {
    const recommendations: string[] = [];

    complianceDetails.forEach(detail => {
      if (!detail.isCompliant) {
        if (detail.overage > 0) {
          recommendations.push(
            `${detail.breakType} breaks exceed the recommended ${detail.ideal} minutes by an average of ${Math.round(detail.overage)} minutes`
          );
        }
      } else if (detail.averageDuration < detail.ideal * 0.5) {
        recommendations.push(
          `${detail.breakType} breaks seem too short (${Math.round(detail.averageDuration)} minutes average). Consider taking adequate breaks for productivity.`
        );
      }
    });

    if (recommendations.length === 0) {
      recommendations.push('Break patterns are within recommended guidelines. Keep up the good work!');
    }

    return recommendations;
  }

  private static async logBreakEvent(
    employeeId: string,
    eventType: string,
    data: any
  ): Promise<void> {
    // In a real implementation, this would log to an audit table
    console.log(`Break Event: ${eventType} for employee ${employeeId}`, data);
  }

  /**
   * Get break trends over time
   */
  static async getBreakTrends(
    filters: {
      employeeId?: string;
      departmentId?: string;
      teamId?: string;
      period: 'week' | 'month' | 'quarter';
      startDate?: Date;
      endDate?: Date;
    },
    requesterRole: string
  ) {
    try {
      if (requesterRole !== 'ADMIN' && filters.employeeId !== filters.employeeId) {
        throw new Error(ErrorCodes.INSUFFICIENT_PERMISSIONS);
      }

      // This would need more complex querying logic in the model
      // For now, return a placeholder
      return {
        period: filters.period,
        trends: [],
        averageBreakDuration: 0,
        breakFrequency: 0,
        mostCommonBreakType: null,
      };
    } catch (error) {
      throw error;
    }
  }
}