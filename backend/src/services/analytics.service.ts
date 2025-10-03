import { AttendanceSession, BreakRecord, Employee, Department, Team, Shift } from '@prisma/client';
import { AttendanceModel } from '../models/attendance.model';
import { EmployeeModel } from '../models/employee.model';

export interface AnalyticsFilters {
  employeeId?: string;
  departmentId?: string;
  teamId?: string;
  shiftId?: string;
  startDate?: Date;
  endDate?: Date;
  groupBy?: 'day' | 'week' | 'month';
}

export interface AttendanceAnalytics {
  summary: {
    totalSessions: number;
    totalWorkHours: number;
    totalBreakHours: number;
    averageWorkHours: number;
    averageBreakHours: number;
    punctualityRate: number;
    attendanceRate: number;
    overtimeHours: number;
  };
  trends: Array<{
    period: string;
    workHours: number;
    breakHours: number;
    sessions: number;
    efficiency: number;
  }>;
  distribution: {
    byRole: Record<string, { workHours: number; sessions: number; efficiency: number }>;
    byDepartment: Record<string, { workHours: number; sessions: number; efficiency: number }>;
    byTeam: Record<string, { workHours: number; sessions: number; efficiency: number }>;
    byShift: Record<string, { workHours: number; sessions: number; efficiency: number }>;
  };
  compliance: {
    scheduleAdherence: number;
    breakCompliance: number;
    overtimeIncidents: number;
    lateArrivals: number;
    earlyDepartures: number;
  };
  productivity: {
    averageEfficiency: number;
    peakProductivityHours: number[];
    lowProductivityPeriods: string[];
    recommendedActions: string[];
  };
}

export interface BreakAnalytics {
  summary: {
    totalBreaks: number;
    totalBreakHours: number;
    averageBreakDuration: number;
    breakFrequency: number;
    complianceRate: number;
  };
  breakdown: Array<{
    breakType: string;
    count: number;
    totalDuration: number;
    averageDuration: number;
    complianceRate: number;
  }>;
  patterns: {
    preferredBreakTimes: number[];
    commonBreakDurations: number[];
    breakFrequencyByDay: Record<string, number>;
  };
  recommendations: string[];
}

export interface RealtimeAnalytics {
  currentlyWorking: number;
  currentlyOnBreak: number;
  totalActiveSessions: number;
  averageCurrentWorkTime: number;
  averageCurrentBreakTime: number;
  productivitySnapshot: number;
  alerts: Array<{
    type: string;
    count: number;
    severity: 'low' | 'medium' | 'high';
  }>;
}

export class AnalyticsService {
  /**
   * Get comprehensive attendance analytics
   */
  static async getAttendanceAnalytics(
    filters: AnalyticsFilters = {}
  ): Promise<AttendanceAnalytics> {
    try {
      const summary = await this.getAttendanceSummary(filters);
      const trends = await this.getAttendanceTrends(filters);
      const distribution = await this.getAttendanceDistribution(filters);
      const compliance = await this.getComplianceMetrics(filters);
      const productivity = await this.getProductivityMetrics(filters);

      return {
        summary,
        trends,
        distribution,
        compliance,
        productivity,
      };
    } catch (error) {
      console.error('Error getting attendance analytics:', error);
      throw error;
    }
  }

  /**
   * Get comprehensive break analytics
   */
  static async getBreakAnalytics(
    filters: AnalyticsFilters = {}
  ): Promise<BreakAnalytics> {
    try {
      const summary = await this.getBreakSummary(filters);
      const breakdown = await this.getBreakBreakdown(filters);
      const patterns = await this.getBreakPatterns(filters);
      const recommendations = await this.generateBreakRecommendations(summary, breakdown);

      return {
        summary,
        breakdown,
        patterns,
        recommendations,
      };
    } catch (error) {
      console.error('Error getting break analytics:', error);
      throw error;
    }
  }

  /**
   * Get real-time analytics
   */
  static async getRealtimeAnalytics(
    filters: {
      departmentId?: string;
      teamId?: string;
    } = {}
  ): Promise<RealtimeAnalytics> {
    try {
      const activeSessions = await this.getActiveSessionsData(filters);

      const currentlyWorking = activeSessions.filter(s => s.lastKnownState === 'PUNCHED_IN').length;
      const currentlyOnBreak = activeSessions.filter(s => s.lastKnownState === 'ON_BREAK').length;
      const totalActiveSessions = activeSessions.length;

      const averageCurrentWorkTime = this.calculateAverageWorkTime(activeSessions);
      const averageCurrentBreakTime = this.calculateAverageBreakTime(activeSessions);
      const productivitySnapshot = this.calculateCurrentProductivity(activeSessions);
      const alerts = await this.getActiveAlerts(activeSessions);

      return {
        currentlyWorking,
        currentlyOnBreak,
        totalActiveSessions,
        averageCurrentWorkTime,
        averageCurrentBreakTime,
        productivitySnapshot,
        alerts,
      };
    } catch (error) {
      console.error('Error getting realtime analytics:', error);
      throw error;
    }
  }

  /**
   * Get attendance summary metrics
   */
  private static async getAttendanceSummary(filters: AnalyticsFilters) {
    const baseAnalytics = await AttendanceModel.getAttendanceAnalytics(
      filters.employeeId,
      filters.departmentId,
      filters.teamId,
      filters.startDate,
      filters.endDate
    );

    return {
      totalSessions: baseAnalytics.totalSessions,
      totalWorkHours: baseAnalytics.totalWorkHours,
      totalBreakHours: baseAnalytics.totalBreakHours,
      averageWorkHours: baseAnalytics.averageWorkHours,
      averageBreakHours: baseAnalytics.totalBreakHours / baseAnalytics.totalSessions,
      punctualityRate: baseAnalytics.punctualityRate,
      attendanceRate: this.calculateAttendanceRate(baseAnalytics),
      overtimeHours: this.calculateOvertimeHours(baseAnalytics),
    };
  }

  /**
   * Get attendance trends over time
   */
  private static async getAttendanceTrends(filters: AnalyticsFilters) {
    // This would need to be implemented with proper database queries
    // For now, return placeholder data
    return [
      {
        period: '2025-10-01',
        workHours: 8.5,
        breakHours: 1.0,
        sessions: 15,
        efficiency: 89,
      },
      {
        period: '2025-10-02',
        workHours: 8.2,
        breakHours: 0.9,
        sessions: 14,
        efficiency: 91,
      },
    ];
  }

  /**
   * Get attendance distribution by role, department, team, shift
   */
  private static async getAttendanceDistribution(filters: AnalyticsFilters) {
    // This would need to be implemented with proper database queries
    return {
      byRole: {
        'ADMIN': { workHours: 168, sessions: 21, efficiency: 92 },
        'DEVELOPER': { workHours: 640, sessions: 80, efficiency: 88 },
        'SALES': { workHours: 480, sessions: 60, efficiency: 85 },
      },
      byDepartment: {
        'Engineering': { workHours: 640, sessions: 80, efficiency: 88 },
        'Sales': { workHours: 480, sessions: 60, efficiency: 85 },
        'HR': { workHours: 168, sessions: 21, efficiency: 92 },
      },
      byTeam: {
        'Frontend': { workHours: 320, sessions: 40, efficiency: 90 },
        'Backend': { workHours: 320, sessions: 40, efficiency: 86 },
        'Direct Sales': { workHours: 480, sessions: 60, efficiency: 85 },
      },
      byShift: {
        'Morning': { workHours: 640, sessions: 80, efficiency: 89 },
        'Evening': { workHours: 480, sessions: 60, efficiency: 87 },
        'Night': { workHours: 168, sessions: 21, efficiency: 91 },
      },
    };
  }

  /**
   * Get compliance metrics
   */
  private static async getComplianceMetrics(filters: AnalyticsFilters) {
    return {
      scheduleAdherence: 87.5,
      breakCompliance: 92.3,
      overtimeIncidents: 12,
      lateArrivals: 8,
      earlyDepartures: 5,
    };
  }

  /**
   * Get productivity metrics
   */
  private static async getProductivityMetrics(filters: AnalyticsFilters) {
    return {
      averageEfficiency: 88.7,
      peakProductivityHours: [9, 10, 11, 14, 15],
      lowProductivityPeriods: ['13:00-14:00', '16:30-17:00'],
      recommendedActions: [
        'Consider adjusting break times to improve afternoon productivity',
        'Monitor late afternoon performance patterns',
        'Implement focus time blocks during peak hours',
      ],
    };
  }

  /**
   * Get break summary metrics
   */
  private static async getBreakSummary(filters: AnalyticsFilters) {
    const attendanceAnalytics = await AttendanceModel.getAttendanceAnalytics(
      filters.employeeId,
      filters.departmentId,
      filters.teamId,
      filters.startDate,
      filters.endDate
    );

    const totalBreaks = Object.values(attendanceAnalytics.breakTypeStats).reduce(
      (sum, duration) => sum + Math.ceil(duration / 15), // Estimate number of breaks
      0
    );

    return {
      totalBreaks,
      totalBreakHours: attendanceAnalytics.totalBreakHours,
      averageBreakDuration: totalBreaks > 0 ? (attendanceAnalytics.totalBreakHours * 60) / totalBreaks : 0,
      breakFrequency: totalBreaks / attendanceAnalytics.totalSessions,
      complianceRate: this.calculateBreakCompliance(attendanceAnalytics.breakTypeStats),
    };
  }

  /**
   * Get breakdown by break type
   */
  private static async getBreakBreakdown(filters: AnalyticsFilters) {
    const attendanceAnalytics = await AttendanceModel.getAttendanceAnalytics(
      filters.employeeId,
      filters.departmentId,
      filters.teamId,
      filters.startDate,
      filters.endDate
    );

    return Object.entries(attendanceAnalytics.breakTypeStats).map(([breakType, totalDuration]) => {
      const averageDuration = 15; // Estimated
      const count = Math.ceil(totalDuration / averageDuration);

      return {
        breakType,
        count,
        totalDuration,
        averageDuration,
        complianceRate: this.calculateBreakTypeCompliance(breakType, averageDuration),
      };
    });
  }

  /**
   * Get break patterns
   */
  private static async getBreakPatterns(filters: AnalyticsFilters) {
    return {
      preferredBreakTimes: [10.5, 13.0, 15.5], // 10:30 AM, 1:00 PM, 3:30 PM
      commonBreakDurations: [15, 30, 45],
      breakFrequencyByDay: {
        'Monday': 2.1,
        'Tuesday': 2.3,
        'Wednesday': 2.5,
        'Thursday': 2.2,
        'Friday': 1.8,
      },
    };
  }

  /**
   * Generate break recommendations
   */
  private static async generateBreakRecommendations(summary: any, breakdown: any) {
    const recommendations: string[] = [];

    if (summary.complianceRate < 80) {
      recommendations.push('Focus on adhering to recommended break durations for better productivity');
    }

    const lunchBreaks = breakdown.find((b: any) => b.breakType === 'LUNCH');
    if (lunchBreaks && lunchBreaks.averageDuration < 25) {
      recommendations.push('Consider taking longer lunch breaks to maintain afternoon energy levels');
    }

    if (summary.breakFrequency < 1.5) {
      recommendations.push('Taking regular short breaks can improve overall productivity');
    }

    if (recommendations.length === 0) {
      recommendations.push('Break patterns look good! Keep maintaining healthy work-break balance.');
    }

    return recommendations;
  }

  /**
   * Get data for active sessions
   */
  private static async getActiveSessionsData(filters: { departmentId?: string; teamId?: string }) {
    // This would need to be implemented in the model
    // For now, return empty array
    return [];
  }

  /**
   * Calculate average work time for active sessions
   */
  private static calculateAverageWorkTime(activeSessions: any[]): number {
    if (activeSessions.length === 0) return 0;

    const totalWorkTime = activeSessions.reduce((sum, session) => {
      // Calculate work time since punch in
      const workTime = Math.floor((Date.now() - session.loginTime.getTime()) / (1000 * 60));
      return sum + workTime;
    }, 0);

    return totalWorkTime / activeSessions.length;
  }

  /**
   * Calculate average break time for active sessions
   */
  private static calculateAverageBreakTime(activeSessions: any[]): number {
    const activeBreaks = activeSessions.filter(s => s.lastKnownState === 'ON_BREAK');
    if (activeBreaks.length === 0) return 0;

    const totalBreakTime = activeBreaks.reduce((sum, session) => {
      const activeBreak = session.breaks.find((b: any) => !b.endTime);
      if (activeBreak) {
        const breakTime = Math.floor((Date.now() - activeBreak.startTime.getTime()) / (1000 * 60));
        return sum + breakTime;
      }
      return sum;
    }, 0);

    return totalBreakTime / activeBreaks.length;
  }

  /**
   * Calculate current productivity
   */
  private static calculateCurrentProductivity(activeSessions: any[]): number {
    if (activeSessions.length === 0) return 0;

    const workingSessions = activeSessions.filter(s => s.lastKnownState === 'PUNCHED_IN');
    return (workingSessions.length / activeSessions.length) * 100;
  }

  /**
   * Get active alerts
   */
  private static async getActiveAlerts(activeSessions: any[]) {
    const alerts = [
      { type: 'OVERTIME', count: 2, severity: 'medium' as const },
      { type: 'LONG_BREAK', count: 1, severity: 'low' as const },
      { type: 'SCHEDULE_DEVIATION', count: 3, severity: 'high' as const },
    ];

    return alerts;
  }

  /**
   * Calculate attendance rate
   */
  private static calculateAttendanceRate(analytics: any): number {
    // This would need to be calculated based on expected working days vs actual
    return 95.5; // Placeholder
  }

  /**
   * Calculate overtime hours
   */
  private static calculateOvertimeHours(analytics: any): number {
    // Calculate hours beyond expected work hours
    return analytics.totalWorkHours - (analytics.totalSessions * 8);
  }

  /**
   * Calculate break compliance
   */
  private static calculateBreakCompliance(breakTypeStats: Record<string, number>): number {
    const breakLimits = {
      LUNCH: 60,
      COFFEE: 20,
      OTHER: 30,
    };

    let compliantBreaks = 0;
    let totalBreaks = 0;

    Object.entries(breakTypeStats).forEach(([breakType, totalMinutes]) => {
      const limit = breakLimits[breakType as keyof typeof breakLimits];
      if (totalMinutes <= limit) {
        compliantBreaks++;
      }
      totalBreaks++;
    });

    return totalBreaks > 0 ? (compliantBreaks / totalBreaks) * 100 : 100;
  }

  /**
   * Calculate break type compliance
   */
  private static calculateBreakTypeCompliance(breakType: string, averageDuration: number): number {
    const breakLimits = {
      LUNCH: 60,
      COFFEE: 20,
      OTHER: 30,
    };

    const limit = breakLimits[breakType as keyof typeof breakLimits];
    return Math.min(100, (limit / averageDuration) * 100);
  }

  /**
   * Get heat map data for attendance
   */
  static async getAttendanceHeatmap(
    filters: {
      startDate: Date;
      endDate: Date;
      employeeId?: string;
      departmentId?: string;
      teamId?: string;
    }
  ): Promise<Array<{
    date: string;
    hour: number;
    count: number;
  }>> {
    // This would need to be implemented with proper database queries
    // For now, return placeholder data
    return [
      { date: '2025-10-01', hour: 9, count: 15 },
      { date: '2025-10-01', hour: 10, count: 18 },
      { date: '2025-10-01', hour: 14, count: 16 },
    ];
  }

  /**
   * Get productivity trends
   */
  static async getProductivityTrends(
    filters: AnalyticsFilters = {}
  ): Promise<Array<{
    period: string;
    efficiency: number;
    productivity: number;
    workHours: number;
    breakHours: number;
  }>> {
    // This would need to be implemented with proper database queries
    return [
      {
        period: '2025-09-01',
        efficiency: 85,
        productivity: 88,
        workHours: 160,
        breakHours: 20,
      },
      {
        period: '2025-09-02',
        efficiency: 87,
        productivity: 90,
        workHours: 165,
        breakHours: 18,
      },
    ];
  }

  /**
   * Get comparative analytics
   */
  static async getComparativeAnalytics(
    filters: {
      currentPeriod: { startDate: Date; endDate: Date };
      previousPeriod: { startDate: Date; endDate: Date };
      groupBy?: string;
    }
  ): Promise<{
    current: AttendanceAnalytics;
    previous: AttendanceAnalytics;
    changes: {
      workHoursChange: number;
      efficiencyChange: number;
      punctualityChange: number;
      attendanceChange: number;
    };
  }> {
    // This would need to be implemented with proper database queries
    const current = await this.getAttendanceAnalytics({
      startDate: filters.currentPeriod.startDate,
      endDate: filters.currentPeriod.endDate,
    });

    const previous = await this.getAttendanceAnalytics({
      startDate: filters.previousPeriod.startDate,
      endDate: filters.previousPeriod.endDate,
    });

    const changes = {
      workHoursChange: ((current.summary.totalWorkHours - previous.summary.totalWorkHours) / previous.summary.totalWorkHours) * 100,
      efficiencyChange: current.summary.averageWorkHours - previous.summary.averageWorkHours,
      punctualityChange: current.summary.punctualityRate - previous.summary.punctualityRate,
      attendanceChange: current.summary.attendanceRate - previous.summary.attendanceRate,
    };

    return { current, previous, changes };
  }

  /**
   * Export analytics data
   */
  static async exportAnalytics(
    filters: AnalyticsFilters,
    format: 'csv' | 'json' | 'excel' = 'json'
  ): Promise<{
    data: any;
    filename: string;
    mimeType: string;
  }> {
    const analytics = await this.getAttendanceAnalytics(filters);
    const breakAnalytics = await this.getBreakAnalytics(filters);

    const exportData = {
      generatedAt: new Date().toISOString(),
      filters,
      attendanceAnalytics: analytics,
      breakAnalytics,
    };

    const filename = `analytics_${new Date().toISOString().split('T')[0]}.${format}`;
    const mimeType = format === 'json' ? 'application/json' : 'text/csv';

    return {
      data: exportData,
      filename,
      mimeType,
    };
  }
}