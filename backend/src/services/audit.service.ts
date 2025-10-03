export interface AuditLog {
  id: string;
  userId: string;
  action: string;
  targetUserId?: string;
  details: any;
  ipAddress?: string;
  userAgent?: string;
  timestamp: Date;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  category: 'AUTHENTICATION' | 'AUTHORIZATION' | 'DATA_ACCESS' | 'SYSTEM' | 'PRIVACY' | 'SCREEN_SHARE' | 'TASK_MANAGEMENT';
  sessionId?: string;
  requestId?: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'PARTIAL';
  metadata?: any;
}

export interface CreateAuditLogData {
  userId: string;
  action: string;
  targetUserId?: string;
  details: any;
  ipAddress?: string;
  userAgent?: string;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  category?: 'AUTHENTICATION' | 'AUTHORIZATION' | 'DATA_ACCESS' | 'SYSTEM' | 'PRIVACY' | 'SCREEN_SHARE' | 'TASK_MANAGEMENT';
  sessionId?: string;
  requestId?: string;
  outcome?: 'SUCCESS' | 'FAILURE' | 'PARTIAL';
  metadata?: any;
}

export interface AuditFilter {
  userId?: string;
  action?: string;
  category?: string;
  severity?: string;
  startDate?: Date;
  endDate?: Date;
  targetUserId?: string;
  outcome?: string;
  limit?: number;
  offset?: number;
}

export class AuditService {
  private static instance: AuditService;
  private auditLogs = new Map<string, AuditLog>();
  private sessionLogs = new Map<string, string[]>(); // sessionId -> logIds

  private constructor() {
    this.setupCleanupInterval();
  }

  public static getInstance(): AuditService {
    if (!AuditService.instance) {
      AuditService.instance = new AuditService();
    }
    return AuditService.instance;
  }

  /**
   * Log an audit event
   */
  async logEvent(data: CreateAuditLogData): Promise<AuditLog> {
    const log: AuditLog = {
      id: this.generateLogId(),
      userId: data.userId,
      action: data.action,
      targetUserId: data.targetUserId,
      details: data.details,
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
      timestamp: new Date(),
      severity: data.severity || this.getDefaultSeverity(data.action),
      category: data.category || this.getDefaultCategory(data.action),
      sessionId: data.sessionId,
      requestId: data.requestId,
      outcome: data.outcome || 'SUCCESS',
      metadata: data.metadata || {},
    };

    this.auditLogs.set(log.id, log);

    // Track session logs
    if (log.sessionId) {
      const sessionLogIds = this.sessionLogs.get(log.sessionId) || [];
      sessionLogIds.push(log.id);
      this.sessionLogs.set(log.sessionId, sessionLogIds);
    }

    // Log to console for development
    console.log(`[AUDIT] ${log.category}: ${log.action} by ${log.userId}`, {
      severity: log.severity,
      timestamp: log.timestamp,
      details: log.details,
    });

    // For critical events, additional handling
    if (log.severity === 'CRITICAL') {
      await this.handleCriticalEvent(log);
    }

    return log;
  }

  /**
   * Get audit logs with filtering
   */
  async getAuditLogs(filter: AuditFilter = {}): Promise<{
    logs: AuditLog[];
    total: number;
    hasMore: boolean;
  }> {
    let logs = Array.from(this.auditLogs.values());

    // Apply filters
    if (filter.userId) {
      logs = logs.filter(log => log.userId === filter.userId);
    }

    if (filter.action) {
      logs = logs.filter(log =>
        log.action.toLowerCase().includes(filter.action!.toLowerCase())
      );
    }

    if (filter.category) {
      logs = logs.filter(log => log.category === filter.category);
    }

    if (filter.severity) {
      logs = logs.filter(log => log.severity === filter.severity);
    }

    if (filter.targetUserId) {
      logs = logs.filter(log => log.targetUserId === filter.targetUserId);
    }

    if (filter.outcome) {
      logs = logs.filter(log => log.outcome === filter.outcome);
    }

    // Date range filtering
    if (filter.startDate) {
      logs = logs.filter(log => log.timestamp >= filter.startDate!);
    }

    if (filter.endDate) {
      logs = logs.filter(log => log.timestamp <= filter.endDate!);
    }

    // Sort by timestamp (newest first)
    logs.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    // Apply pagination
    const total = logs.length;
    const offset = filter.offset || 0;
    const limit = filter.limit || 50;
    const paginatedLogs = logs.slice(offset, offset + limit);
    const hasMore = offset + limit < total;

    return {
      logs: paginatedLogs,
      total,
      hasMore,
    };
  }

  /**
   * Get audit logs by session
   */
  async getSessionAuditLogs(sessionId: string): Promise<AuditLog[]> {
    const logIds = this.sessionLogs.get(sessionId) || [];
    const logs: AuditLog[] = [];

    for (const logId of logIds) {
      const log = this.auditLogs.get(logId);
      if (log) {
        logs.push(log);
      }
    }

    // Sort by timestamp
    logs.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    return logs;
  }

  /**
   * Get audit statistics
   */
  async getAuditStatistics(filter: Partial<AuditFilter> = {}): Promise<{
    total: number;
    byCategory: Record<string, number>;
    bySeverity: Record<string, number>;
    byOutcome: Record<string, number>;
    recentActivity: number;
    criticalEvents: number;
    failureRate: number;
  }> {
    const allLogsResult = await this.getAuditLogs(filter);
    const logs = allLogsResult.logs;

    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const byCategory: Record<string, number> = {};
    const bySeverity: Record<string, number> = {};
    const byOutcome: Record<string, number> = {};
    let recentActivity = 0;
    let criticalEvents = 0;
    let failures = 0;

    for (const log of logs) {
      // Count by category
      byCategory[log.category] = (byCategory[log.category] || 0) + 1;

      // Count by severity
      bySeverity[log.severity] = (bySeverity[log.severity] || 0) + 1;

      // Count by outcome
      byOutcome[log.outcome] = (byOutcome[log.outcome] || 0) + 1;

      // Count recent activity (last 24 hours)
      if (log.timestamp >= oneDayAgo) {
        recentActivity++;
      }

      // Count critical events
      if (log.severity === 'CRITICAL') {
        criticalEvents++;
      }

      // Count failures
      if (log.outcome === 'FAILURE') {
        failures++;
      }
    }

    const total = logs.length;
    const failureRate = total > 0 ? (failures / total) * 100 : 0;

    return {
      total,
      byCategory,
      bySeverity,
      byOutcome,
      recentActivity,
      criticalEvents,
      failureRate,
    };
  }

  /**
   * Get user activity timeline
   */
  async getUserActivityTimeline(userId: string, days: number = 7): Promise<{
    date: string;
    actions: number;
    categories: Record<string, number>;
  }[]> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const result = await this.getAuditLogs({
      userId,
      startDate,
      limit: 1000,
    });

    const timeline: Record<string, {
      actions: number;
      categories: Record<string, number>;
    }> = {};

    for (const log of result.logs) {
      const dateKey = log.timestamp.toISOString().split('T')[0]; // YYYY-MM-DD

      if (!timeline[dateKey]) {
        timeline[dateKey] = {
          actions: 0,
          categories: {},
        };
      }

      timeline[dateKey].actions++;
      timeline[dateKey].categories[log.category] =
        (timeline[dateKey].categories[log.category] || 0) + 1;
    }

    // Convert to array and sort by date
    return Object.entries(timeline)
      .map(([date, data]) => ({
        date,
        ...data,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  /**
   * Search audit logs
   */
  async searchAuditLogs(query: string, filter: AuditFilter = {}): Promise<AuditLog[]> {
    const result = await this.getAuditLogs(filter);
    const logs = result.logs;

    const searchTerms = query.toLowerCase().split(' ');

    return logs.filter(log => {
      const searchText = [
        log.action,
        log.details ? JSON.stringify(log.details) : '',
        log.metadata ? JSON.stringify(log.metadata) : '',
      ].join(' ').toLowerCase();

      return searchTerms.every(term => searchText.includes(term));
    });
  }

  /**
   * Export audit logs
   */
  async exportAuditLogs(filter: AuditFilter = {}, format: 'json' | 'csv' = 'json'): Promise<string> {
    const result = await this.getAuditLogs({
      ...filter,
      limit: 10000, // Large limit for export
    });

    if (format === 'csv') {
      return this.convertToCSV(result.logs);
    } else {
      return JSON.stringify(result.logs, null, 2);
    }
  }

  /**
   * Check if action should be audited
   */
  shouldAuditAction(action: string): boolean {
    const auditRequiredActions = [
      'LOGIN',
      'LOGOUT',
      'PASSWORD_CHANGE',
      'ROLE_CHANGE',
      'PERMISSION_GRANT',
      'PERMISSION_REVOKE',
      'DATA_EXPORT',
      'DATA_DELETE',
      'SCREEN_SHARE_REQUESTED',
      'SCREEN_SHARE_STARTED',
      'SCREEN_SHARE_STOPPED',
      'CONSENT_GRANTED',
      'CONSENT_DENIED',
      'TASK_CREATED',
      'TASK_UPDATED',
      'TASK_DELETED',
      'ATTENDANCE_PUNCH_IN',
      'ATTENDANCE_PUNCH_OUT',
      'SESSION_ACCESS',
      'SYSTEM_CONFIG_CHANGE',
    ];

    return auditRequiredActions.some(requiredAction =>
      action.toUpperCase().includes(requiredAction)
    );
  }

  private getDefaultSeverity(action: string): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    const highSeverityActions = [
      'LOGIN_FAILED',
      'PERMISSION_GRANT',
      'DATA_DELETE',
      'SCREEN_SHARE_STARTED',
      'CONSENT_DENIED',
      'SYSTEM_CONFIG_CHANGE',
    ];

    const criticalSeverityActions = [
      'ACCOUNT_LOCKED',
      'PRIVACY_VIOLATION',
      'UNAUTHORIZED_ACCESS',
      'SECURITY_BREACH',
    ];

    const upperAction = action.toUpperCase();

    if (criticalSeverityActions.some(ca => upperAction.includes(ca))) {
      return 'CRITICAL';
    }

    if (highSeverityActions.some(ha => upperAction.includes(ha))) {
      return 'HIGH';
    }

    if (upperAction.includes('FAILED') || upperAction.includes('ERROR')) {
      return 'MEDIUM';
    }

    return 'LOW';
  }

  private getDefaultCategory(action: string): 'AUTHENTICATION' | 'AUTHORIZATION' | 'DATA_ACCESS' | 'SYSTEM' | 'PRIVACY' | 'SCREEN_SHARE' | 'TASK_MANAGEMENT' {
    const upperAction = action.toUpperCase();

    if (upperAction.includes('LOGIN') || upperAction.includes('LOGOUT') || upperAction.includes('PASSWORD')) {
      return 'AUTHENTICATION';
    }

    if (upperAction.includes('PERMISSION') || upperAction.includes('ROLE') || upperAction.includes('ACCESS')) {
      return 'AUTHORIZATION';
    }

    if (upperAction.includes('DATA') || upperAction.includes('EXPORT') || upperAction.includes('DELETE')) {
      return 'DATA_ACCESS';
    }

    if (upperAction.includes('SCREEN_SHARE') || upperAction.includes('CONSENT')) {
      return 'SCREEN_SHARE';
    }

    if (upperAction.includes('TASK')) {
      return 'TASK_MANAGEMENT';
    }

    if (upperAction.includes('PRIVACY') || upperAction.includes('VIOLATION')) {
      return 'PRIVACY';
    }

    if (upperAction.includes('SYSTEM') || upperAction.includes('CONFIG')) {
      return 'SYSTEM';
    }

    return 'DATA_ACCESS';
  }

  private async handleCriticalEvent(log: AuditLog): Promise<void> {
    // Log critical events with higher visibility
    console.error(`[CRITICAL AUDIT EVENT] ${log.action}`, {
      userId: log.userId,
      timestamp: log.timestamp,
      details: log.details,
    });

    // In a real implementation, this would:
    // - Send alerts to administrators
    // - Create incident tickets
    // - Trigger security workflows
    // - Send notifications to security team
  }

  private convertToCSV(logs: AuditLog[]): string {
    const headers = [
      'ID',
      'User ID',
      'Action',
      'Target User ID',
      'Category',
      'Severity',
      'Outcome',
      'IP Address',
      'Timestamp',
      'Details',
    ];

    const csvRows = [headers.join(',')];

    for (const log of logs) {
      const row = [
        log.id,
        log.userId,
        log.action,
        log.targetUserId || '',
        log.category,
        log.severity,
        log.outcome,
        log.ipAddress || '',
        log.timestamp.toISOString(),
        `"${JSON.stringify(log.details).replace(/"/g, '""')}"`, // Escape quotes
      ];
      csvRows.push(row.join(','));
    }

    return csvRows.join('\n');
  }

  private setupCleanupInterval(): void {
    // Clean up old audit logs every day
    setInterval(() => {
      this.cleanupOldLogs();
    }, 24 * 60 * 60 * 1000);
  }

  private cleanupOldLogs(): void {
    const now = new Date();
    const retentionPeriod = 90 * 24 * 60 * 60 * 1000; // 90 days

    let cleanedCount = 0;
    for (const [logId, log] of this.auditLogs.entries()) {
      if (now.getTime() - log.timestamp.getTime() > retentionPeriod) {
        this.auditLogs.delete(logId);
        cleanedCount++;

        // Clean up session references
        if (log.sessionId) {
          const sessionLogIds = this.sessionLogs.get(log.sessionId) || [];
          const index = sessionLogIds.indexOf(logId);
          if (index > -1) {
            sessionLogIds.splice(index, 1);
            if (sessionLogIds.length === 0) {
              this.sessionLogs.delete(log.sessionId);
            } else {
              this.sessionLogs.set(log.sessionId, sessionLogIds);
            }
          }
        }
      }
    }

    if (cleanedCount > 0) {
      console.log(`Cleaned up ${cleanedCount} old audit logs`);
    }
  }

  private generateLogId(): string {
    return `audit_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Audit Service...');
    console.log(`Total audit logs: ${this.auditLogs.size}`);
    console.log('Audit Service shutdown complete');
  }
}