import { AttendanceSession, BreakRecord, SessionState } from '@prisma/client';

export interface TimerState {
  isWorking: boolean;
  isOnBreak: boolean;
  currentWorkTime: number; // in minutes
  currentBreakTime: number; // in minutes
  sessionWorkTime: number; // in minutes
  sessionBreakTime: number; // in minutes
  totalWorkTime: number; // in minutes (cumulative for the day)
  totalBreakTime: number; // in minutes (cumulative for the day)
  expectedWorkHours: number; // in hours
  productivity: number; // percentage
  efficiency: number; // percentage
}

export interface DailyTimerSummary {
  date: string;
  totalWorkMinutes: number;
  totalBreakMinutes: number;
  sessions: Array<{
    sessionId: string;
    loginTime: Date;
    logoutTime?: Date;
    workMinutes: number;
    breakMinutes: number;
    efficiency: number;
  }>;
  overallEfficiency: number;
  adherenceToSchedule: number;
}

export interface TimerAlert {
  type: 'OVERTIME' | 'LONG_BREAK' | 'LOW_PRODUCTIVITY' | 'SCHEDULE_DEVIATION';
  message: string;
  severity: 'INFO' | 'WARNING' | 'ERROR';
  timestamp: Date;
  data?: any;
}

export class TimerService {
  private static activeTimers = new Map<string, {
    startTime: Date;
    lastUpdate: Date;
    currentState: TimerState;
  }>();

  /**
   * Calculate real-time timer state for an active session
   */
  static async calculateTimerState(session: AttendanceSession): Promise<TimerState> {
    const now = new Date();

    // Calculate session work time (total work time for this session)
    let sessionWorkTime = 0;
    let sessionBreakTime = 0;

    if (session.logoutTime) {
      // Session is complete
      sessionWorkTime = this.calculateCompletedWorkTime(session);
      sessionBreakTime = this.calculateCompletedBreakTime(session);
    } else {
      // Session is active
      sessionWorkTime = this.calculateCurrentWorkTime(session, now);
      sessionBreakTime = this.calculateCurrentBreakTime(session, now);
    }

    // Determine current state
    const isWorking = session.lastKnownState === SessionState.PUNCHED_IN;
    const isOnBreak = session.lastKnownState === SessionState.ON_BREAK;

    // Calculate current time for active state
    let currentWorkTime = sessionWorkTime;
    let currentBreakTime = sessionBreakTime;

    if (!session.logoutTime) {
      // Session is still active, calculate current running time
      if (isWorking) {
        // Find the most recent break end or session start
        const lastBreakEnd = this.getLastBreakEnd(session);
        const referenceTime = lastBreakEnd || session.loginTime;
        currentWorkTime += Math.floor((now.getTime() - referenceTime.getTime()) / (1000 * 60));
      } else if (isOnBreak) {
        // Find current break
        const currentBreak = session.breaks.find(b => !b.endTime);
        if (currentBreak) {
          currentBreakTime += Math.floor((now.getTime() - currentBreak.startTime.getTime()) / (1000 * 60));
        }
      }
    }

    // Calculate total daily times (would need aggregation of multiple sessions)
    const totalWorkTime = sessionWorkTime;
    const totalBreakTime = sessionBreakTime;

    // Calculate expected work hours based on employee shift
    const expectedWorkHours = this.calculateExpectedWorkHours(session);

    // Calculate productivity and efficiency
    const productivity = this.calculateProductivity(currentWorkTime, currentBreakTime, expectedWorkHours);
    const efficiency = this.calculateEfficiency(sessionWorkTime, sessionBreakTime, expectedWorkHours);

    return {
      isWorking,
      isOnBreak,
      currentWorkTime,
      currentBreakTime,
      sessionWorkTime,
      sessionBreakTime,
      totalWorkTime,
      totalBreakTime,
      expectedWorkHours,
      productivity,
      efficiency,
    };
  }

  /**
   * Start tracking timer for a session
   */
  static startTimer(sessionId: string, initialSession: AttendanceSession): void {
    const timerState = {
      startTime: new Date(),
      lastUpdate: new Date(),
      currentState: {
        isWorking: initialSession.lastKnownState === SessionState.PUNCHED_IN,
        isOnBreak: initialSession.lastKnownState === SessionState.ON_BREAK,
        currentWorkTime: 0,
        currentBreakTime: 0,
        sessionWorkTime: 0,
        sessionBreakTime: 0,
        totalWorkTime: 0,
        totalBreakTime: 0,
        expectedWorkHours: this.calculateExpectedWorkHours(initialSession),
        productivity: 0,
        efficiency: 0,
      },
    };

    this.activeTimers.set(sessionId, timerState);
  }

  /**
   * Stop tracking timer for a session
   */
  static stopTimer(sessionId: string): void {
    this.activeTimers.delete(sessionId);
  }

  /**
   * Get current timer state for a session
   */
  static getTimerState(sessionId: string): TimerState | null {
    const timer = this.activeTimers.get(sessionId);
    return timer ? timer.currentState : null;
  }

  /**
   * Update timer state (called when session state changes)
   */
  static updateTimerState(sessionId: string, session: AttendanceSession): TimerState {
    const newState = this.calculateTimerState(session);

    const timer = this.activeTimers.get(sessionId);
    if (timer) {
      timer.currentState = newState;
      timer.lastUpdate = new Date();
    }

    return newState;
  }

  /**
   * Get timer alerts for a session
   */
  static async getTimerAlerts(session: AttendanceSession): Promise<TimerAlert[]> {
    const alerts: TimerAlert[] = [];
    const now = new Date();
    const timerState = await this.calculateTimerState(session);

    // Check for overtime
    if (timerState.currentWorkTime > timerState.expectedWorkHours * 60 * 1.2) { // 20% overtime threshold
      alerts.push({
        type: 'OVERTIME',
        message: `You've worked ${(timerState.currentWorkTime / 60).toFixed(1)} hours today, which exceeds your expected work hours.`,
        severity: 'WARNING',
        timestamp: now,
        data: {
          currentHours: timerState.currentWorkTime / 60,
          expectedHours: timerState.expectedWorkHours,
        },
      });
    }

    // Check for long breaks
    if (timerState.isOnBreak && timerState.currentBreakTime > 30) { // 30 minute break threshold
      alerts.push({
        type: 'LONG_BREAK',
        message: `Current break has lasted ${timerState.currentBreakTime} minutes. Consider returning to work.`,
        severity: 'INFO',
        timestamp: now,
        data: {
          breakDuration: timerState.currentBreakTime,
        },
      });
    }

    // Check for low productivity
    if (timerState.productivity < 70 && timerState.currentWorkTime > 60) { // Less than 70% productivity after 1 hour
      alerts.push({
        type: 'LOW_PRODUCTIVITY',
        message: `Productivity is at ${timerState.productivity}%. Consider taking a short break to recharge.`,
        severity: 'INFO',
        timestamp: now,
        data: {
          productivity: timerState.productivity,
          workTime: timerState.currentWorkTime,
        },
      });
    }

    // Check for schedule deviation
    const adherenceToSchedule = this.calculateScheduleAdherence(session, timerState);
    if (adherenceToSchedule < 80) {
      alerts.push({
        type: 'SCHEDULE_DEVIATION',
        message: `Work schedule adherence is at ${adherenceToSchedule}%. Please try to follow your scheduled work hours.`,
        severity: 'WARNING',
        timestamp: now,
        data: {
          adherence: adherenceToSchedule,
        },
      });
    }

    return alerts;
  }

  /**
   * Get daily timer summary for an employee
   */
  static async getDailySummary(
    employeeId: string,
    date: Date = new Date()
  ): Promise<DailyTimerSummary> {
    // This would need to be implemented with proper database queries
    // For now, return a placeholder
    return {
      date: date.toISOString().split('T')[0],
      totalWorkMinutes: 0,
      totalBreakMinutes: 0,
      sessions: [],
      overallEfficiency: 0,
      adherenceToSchedule: 0,
    };
  }

  /**
   * Get weekly timer summary
   */
  static async getWeeklySummary(
    employeeId: string,
    weekStart: Date = new Date()
  ): Promise<{
    weekOf: string;
    dailySummaries: DailyTimerSummary[];
    totalWorkHours: number;
    totalBreakHours: number;
    averageEfficiency: number;
    weeklyAdherence: number;
  }> {
    const dailySummaries: DailyTimerSummary[] = [];
    let totalWorkMinutes = 0;
    let totalBreakMinutes = 0;

    // Generate summaries for each day of the week
    for (let i = 0; i < 7; i++) {
      const currentDate = new Date(weekStart);
      currentDate.setDate(weekStart.getDate() + i);

      const dailySummary = await this.getDailySummary(employeeId, currentDate);
      dailySummaries.push(dailySummary);

      totalWorkMinutes += dailySummary.totalWorkMinutes;
      totalBreakMinutes += dailySummary.totalBreakMinutes;
    }

    const averageEfficiency = dailySummaries.reduce(
      (sum, day) => sum + day.overallEfficiency, 0
    ) / dailySummaries.length;

    const weeklyAdherence = dailySummaries.reduce(
      (sum, day) => sum + day.adherenceToSchedule, 0
    ) / dailySummaries.length;

    return {
      weekOf: weekStart.toISOString().split('T')[0],
      dailySummaries,
      totalWorkHours: totalWorkMinutes / 60,
      totalBreakHours: totalBreakMinutes / 60,
      averageEfficiency,
      weeklyAdherence,
    };
  }

  /**
   * Calculate time until next break reminder
   */
  static getTimeUntilNextReminder(session: AttendanceSession): {
    minutesUntilWorkReminder: number;
    minutesUntilBreakReminder: number;
  } {
    const now = new Date();
    const timerState = this.calculateTimerStateSync(session);

    // Work reminder (every 2 hours of continuous work)
    const minutesUntilWorkReminder = timerState.isWorking
      ? Math.max(0, 120 - (timerState.currentWorkTime % 120))
      : 0;

    // Break reminder (every 30 minutes of continuous break)
    const minutesUntilBreakReminder = timerState.isOnBreak
      ? Math.max(0, 30 - (timerState.currentBreakTime % 30))
      : 0;

    return {
      minutesUntilWorkReminder,
      minutesUntilBreakReminder,
    };
  }

  /**
   * Get timer statistics for organization
   */
  static async getOrganizationTimerStats(
    filters: {
      departmentId?: string;
      teamId?: string;
      startDate?: Date;
      endDate?: Date;
    } = {}
  ): Promise<{
    totalEmployeesTracked: number;
    averageWorkHours: number;
    averageBreakHours: number;
    averageEfficiency: number;
    productivityDistribution: Record<string, number>;
    complianceRate: number;
  }> {
    // This would need to be implemented with proper database queries
    return {
      totalEmployeesTracked: 0,
      averageWorkHours: 0,
      averageBreakHours: 0,
      averageEfficiency: 0,
      productivityDistribution: {},
      complianceRate: 0,
    };
  }

  // Private helper methods

  private static calculateCompletedWorkTime(session: AttendanceSession): number {
    if (!session.logoutTime) return 0;

    const totalTime = session.logoutTime.getTime() - session.loginTime.getTime();
    const breakTime = session.breaks.reduce((total, breakRecord) => {
      return total + ((breakRecord.duration || 0) * 60 * 1000);
    }, 0);

    return Math.floor((totalTime - breakTime) / (1000 * 60));
  }

  private static calculateCompletedBreakTime(session: AttendanceSession): number {
    return session.breaks.reduce((total, breakRecord) => {
      return total + (breakRecord.duration || 0);
    }, 0);
  }

  private static calculateCurrentWorkTime(session: AttendanceSession, currentTime: Date): number {
    let workTime = 0;

    for (const breakRecord of session.breaks) {
      if (breakRecord.endTime) {
        // Completed break
        workTime += Math.floor(
          (breakRecord.startTime.getTime() - session.loginTime.getTime()) / (1000 * 60)
        );
      } else {
        // Active break - work time is up to break start
        workTime += Math.floor(
          (breakRecord.startTime.getTime() - session.loginTime.getTime()) / (1000 * 60)
        );
        return workTime; // Return early as current break is ongoing
      }
    }

    // No active breaks, add time from last break end or session start
    const lastBreakEnd = this.getLastBreakEnd(session);
    const referenceTime = lastBreakEnd || session.loginTime;
    workTime += Math.floor((currentTime.getTime() - referenceTime.getTime()) / (1000 * 60));

    return workTime;
  }

  private static calculateCurrentBreakTime(session: AttendanceSession, currentTime: Date): number {
    let breakTime = 0;

    for (const breakRecord of session.breaks) {
      if (breakRecord.endTime) {
        // Completed break
        breakTime += breakRecord.duration || 0;
      } else {
        // Active break
        breakTime += Math.floor(
          (currentTime.getTime() - breakRecord.startTime.getTime()) / (1000 * 60)
        );
      }
    }

    return breakTime;
  }

  private static getLastBreakEnd(session: AttendanceSession): Date | null {
    const completedBreaks = session.breaks.filter(b => b.endTime);
    if (completedBreaks.length === 0) return null;

    return completedBreaks.reduce((latest, breakRecord) => {
      return breakRecord.endTime! > latest ? breakRecord.endTime! : latest;
    }, new Date(0));
  }

  private static calculateExpectedWorkHours(session: AttendanceSession): number {
    if (!session.employee?.shift) return 8; // Default 8 hours

    const [startHour, startMinute] = session.employee.shift.startTime.split(':').map(Number);
    const [endHour, endMinute] = session.employee.shift.endTime.split(':').map(Number);

    let startTime = startHour + startMinute / 60;
    let endTime = endHour + endMinute / 60;

    // Handle overnight shifts
    if (endTime < startTime) {
      endTime += 24;
    }

    return endTime - startTime;
  }

  private static calculateProductivity(
    workTime: number,
    breakTime: number,
    expectedWorkHours: number
  ): number {
    if (expectedWorkHours === 0) return 100;

    const totalScheduledMinutes = expectedWorkHours * 60;
    const productiveMinutes = workTime;
    const unproductiveMinutes = breakTime;

    const productivity = (productiveMinutes / (productiveMinutes + unproductiveMinutes)) * 100;

    // Adjust based on adherence to expected work hours
    const adherenceFactor = Math.min(1, workTime / totalScheduledMinutes);

    return Math.round(productivity * adherenceFactor);
  }

  private static calculateEfficiency(
    workTime: number,
    breakTime: number,
    expectedWorkHours: number
  ): number {
    if (expectedWorkHours === 0) return 100;

    const totalScheduledMinutes = expectedWorkHours * 60;
    const actualWorkMinutes = workTime;

    // Efficiency is how well the employee utilized the scheduled work time
    const efficiency = (actualWorkMinutes / totalScheduledMinutes) * 100;

    return Math.min(100, Math.round(efficiency));
  }

  private static calculateScheduleAdherence(session: AttendanceSession, timerState: TimerState): number {
    // This would need more complex logic based on actual vs scheduled times
    // For now, use efficiency as a proxy
    return timerState.efficiency;
  }

  private static calculateTimerStateSync(session: AttendanceSession): TimerState {
    // Synchronous version for internal use
    const now = new Date();
    const sessionWorkTime = session.logoutTime
      ? this.calculateCompletedWorkTime(session)
      : this.calculateCurrentWorkTime(session, now);

    const sessionBreakTime = session.logoutTime
      ? this.calculateCompletedBreakTime(session)
      : this.calculateCurrentBreakTime(session, now);

    const isWorking = session.lastKnownState === SessionState.PUNCHED_IN;
    const isOnBreak = session.lastKnownState === SessionState.ON_BREAK;

    let currentWorkTime = sessionWorkTime;
    let currentBreakTime = sessionBreakTime;

    if (!session.logoutTime) {
      if (isWorking) {
        const lastBreakEnd = this.getLastBreakEnd(session);
        const referenceTime = lastBreakEnd || session.loginTime;
        currentWorkTime += Math.floor((now.getTime() - referenceTime.getTime()) / (1000 * 60));
      } else if (isOnBreak) {
        const currentBreak = session.breaks.find(b => !b.endTime);
        if (currentBreak) {
          currentBreakTime += Math.floor((now.getTime() - currentBreak.startTime.getTime()) / (1000 * 60));
        }
      }
    }

    const expectedWorkHours = this.calculateExpectedWorkHours(session);
    const productivity = this.calculateProductivity(currentWorkTime, currentBreakTime, expectedWorkHours);
    const efficiency = this.calculateEfficiency(sessionWorkTime, sessionBreakTime, expectedWorkHours);

    return {
      isWorking,
      isOnBreak,
      currentWorkTime,
      currentBreakTime,
      sessionWorkTime,
      sessionBreakTime,
      totalWorkTime: sessionWorkTime,
      totalBreakTime: sessionBreakTime,
      expectedWorkHours,
      productivity,
      efficiency,
    };
  }

  /**
   * Clean up inactive timers
   */
  static cleanupInactiveTimers(): void {
    const now = new Date();
    const inactiveThreshold = 5 * 60 * 1000; // 5 minutes

    for (const [sessionId, timer] of this.activeTimers.entries()) {
      if (now.getTime() - timer.lastUpdate.getTime() > inactiveThreshold) {
        this.activeTimers.delete(sessionId);
      }
    }
  }

  /**
   * Get active timer count
   */
  static getActiveTimerCount(): number {
    return this.activeTimers.size;
  }

  /**
   * Get all active timer states
   */
  static getAllActiveTimerStates(): Map<string, TimerState> {
    const states = new Map<string, TimerState>();
    for (const [sessionId, timer] of this.activeTimers.entries()) {
      states.set(sessionId, timer.currentState);
    }
    return states;
  }
}