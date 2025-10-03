export interface ConsentRequest {
  id: string;
  requesterId: string;
  targetUserId: string;
  type: 'SCREEN_SHARE' | 'MONITORING' | 'DATA_ACCESS' | 'OTHER';
  reason: string;
  duration?: number;
  scheduledFor?: Date;
  expiresAt: Date;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'EXPIRED' | 'CANCELLED';
  metadata?: any;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConsentResponse {
  requestId: string;
  userId: string;
  consent: 'GRANTED' | 'DENIED' | 'CONDITIONAL' | 'DEFERRED';
  conditions?: string[];
  deferUntil?: Date;
  message?: string;
  respondedAt: Date;
  ipAddress?: string;
  userAgent?: string;
}

export interface ConsentLog {
  id: string;
  requestId: string;
  userId: string;
  action: 'REQUESTED' | 'RESPONDED' | 'EXPIRED' | 'CANCELLED' | 'REVOKED';
  details: any;
  timestamp: Date;
  ipAddress?: string;
  userAgent?: string;
}

export interface CreateConsentRequestData {
  requesterId: string;
  targetUserId: string;
  type: 'SCREEN_SHARE' | 'MONITORING' | 'DATA_ACCESS' | 'OTHER';
  reason: string;
  duration?: number;
  scheduledFor?: Date;
  metadata?: any;
}

export class ConsentService {
  private static instance: ConsentService;
  private consentRequests = new Map<string, ConsentRequest>();
  private consentResponses = new Map<string, ConsentResponse>();
  private consentLogs = new Map<string, ConsentLog[]>();
  private activeRequests = new Map<string, NodeJS.Timeout>();

  private constructor() {
    this.setupCleanupInterval();
  }

  public static getInstance(): ConsentService {
    if (!ConsentService.instance) {
      ConsentService.instance = new ConsentService();
    }
    return ConsentService.instance;
  }

  /**
   * Create a new consent request
   */
  async createConsentRequest(data: CreateConsentRequestData): Promise<string> {
    const requestId = this.generateRequestId();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    const request: ConsentRequest = {
      id: requestId,
      requesterId: data.requesterId,
      targetUserId: data.targetUserId,
      type: data.type,
      reason: data.reason,
      duration: data.duration,
      scheduledFor: data.scheduledFor,
      expiresAt,
      status: 'PENDING',
      metadata: data.metadata || {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.consentRequests.set(requestId, request);
    this.consentLogs.set(requestId, []);

    // Log the request creation
    await this.logConsentEvent(requestId, 'REQUESTED', {
      requesterId: data.requesterId,
      targetUserId: data.targetUserId,
      type: data.type,
      reason: data.reason,
      duration: data.duration,
    });

    // Set up expiration timer
    const timeoutId = setTimeout(() => {
      this.expireRequest(requestId);
    }, 5 * 60 * 1000);

    this.activeRequests.set(requestId, timeoutId);

    return requestId;
  }

  /**
   * Process consent response
   */
  async processConsentResponse(requestId: string, response: Omit<ConsentResponse, 'respondedAt'>): Promise<void> {
    const request = this.consentRequests.get(requestId);
    if (!request) {
      throw new Error('Consent request not found');
    }

    if (request.status !== 'PENDING') {
      throw new Error('Consent request is no longer pending');
    }

    // Update request status
    if (response.consent === 'GRANTED') {
      request.status = 'APPROVED';
    } else if (response.consent === 'DEFERRED') {
      request.status = 'PENDING';
      request.scheduledFor = response.deferUntil;
    } else {
      request.status = 'DENIED';
    }

    request.updatedAt = new Date();

    this.consentRequests.set(requestId, request);

    // Store response
    const fullResponse: ConsentResponse = {
      ...response,
      respondedAt: new Date(),
    };

    this.consentResponses.set(`${requestId}_${response.userId}`, fullResponse);

    // Log the response
    await this.logConsentEvent(requestId, 'RESPONDED', {
      userId: response.userId,
      consent: response.consent,
      conditions: response.conditions,
      deferUntil: response.deferUntil,
      message: response.message,
    });

    // Clear expiration timer if approved/denied
    if (response.consent === 'GRANTED' || response.consent === 'DENIED') {
      const timeoutId = this.activeRequests.get(requestId);
      if (timeoutId) {
        clearTimeout(timeoutId);
        this.activeRequests.delete(requestId);
      }
    } else if (response.consent === 'DEFERRED' && response.deferUntil) {
      // Set new expiration timer for deferred requests
      const timeoutId = this.activeRequests.get(requestId);
      if (timeoutId) {
        clearTimeout(timeoutId);
      }

      const newTimeoutId = setTimeout(() => {
        this.expireRequest(requestId);
      }, response.deferUntil.getTime() - Date.now());

      this.activeRequests.set(requestId, newTimeoutId);
    }
  }

  /**
   * Get consent request by ID
   */
  async getConsentRequest(requestId: string): Promise<ConsentRequest | null> {
    return this.consentRequests.get(requestId) || null;
  }

  /**
   * Get pending requests for a user
   */
  async getPendingRequests(userId: string): Promise<ConsentRequest[]> {
    const requests: ConsentRequest[] = [];

    for (const request of this.consentRequests.values()) {
      if (request.targetUserId === userId && request.status === 'PENDING') {
        requests.push(request);
      }
    }

    return requests;
  }

  /**
   * Get request history for a user
   */
  async getRequestHistory(userId: string, limit: number = 50): Promise<ConsentRequest[]> {
    const requests: ConsentRequest[] = [];

    for (const request of this.consentRequests.values()) {
      if (request.targetUserId === userId || request.requesterId === userId) {
        requests.push(request);
      }
    }

    // Sort by creation date (newest first) and limit
    return requests
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }

  /**
   * Expire a consent request
   */
  async expireRequest(requestId: string): Promise<void> {
    const request = this.consentRequests.get(requestId);
    if (!request || request.status !== 'PENDING') {
      return;
    }

    request.status = 'EXPIRED';
    request.updatedAt = new Date();

    this.consentRequests.set(requestId, request);

    // Log expiration
    await this.logConsentEvent(requestId, 'EXPIRED', {
      originalExpiresAt: request.expiresAt,
    });

    // Clean up timer
    const timeoutId = this.activeRequests.get(requestId);
    if (timeoutId) {
      clearTimeout(timeoutId);
      this.activeRequests.delete(requestId);
    }
  }

  /**
   * Cancel a consent request
   */
  async cancelRequest(requestId: string, cancelledBy: string): Promise<void> {
    const request = this.consentRequests.get(requestId);
    if (!request) {
      throw new Error('Consent request not found');
    }

    if (request.requesterId !== cancelledBy) {
      throw new Error('Only the requester can cancel the request');
    }

    request.status = 'CANCELLED';
    request.updatedAt = new Date();

    this.consentRequests.set(requestId, request);

    // Log cancellation
    await this.logConsentEvent(requestId, 'CANCELLED', {
      cancelledBy,
    });

    // Clean up timer
    const timeoutId = this.activeRequests.get(requestId);
    if (timeoutId) {
      clearTimeout(timeoutId);
      this.activeRequests.delete(requestId);
    }
  }

  /**
   * Check if consent exists for a specific request
   */
  async hasConsent(requesterId: string, targetUserId: string, type: string): Promise<boolean> {
    for (const request of this.consentRequests.values()) {
      if (
        request.requesterId === requesterId &&
        request.targetUserId === targetUserId &&
        request.type === type &&
        request.status === 'APPROVED'
      ) {
        // Check if consent is still valid (not expired)
        if (request.duration) {
          const response = Array.from(this.consentResponses.values())
            .find(r => r.requestId === request.id && r.userId === targetUserId);

          if (response && response.respondedAt) {
            const expiryTime = response.respondedAt.getTime() + request.duration;
            return Date.now() < expiryTime;
          }
        } else {
          return true; // No duration means indefinite consent
        }
      }
    }

    return false;
  }

  /**
   * Get consent statistics
   */
  async getConsentStatistics(userId?: string): Promise<{
    total: number;
    pending: number;
    approved: number;
    denied: number;
    expired: number;
    cancelled: number;
    byType: Record<string, number>;
    averageResponseTime: number;
  }> {
    let total = 0;
    let pending = 0;
    let approved = 0;
    let denied = 0;
    let expired = 0;
    let cancelled = 0;
    const byType: Record<string, number> = {};
    let totalResponseTime = 0;
    let responseCount = 0;

    for (const request of this.consentRequests.values()) {
      // Filter by user if specified
      if (userId && request.targetUserId !== userId && request.requesterId !== userId) {
        continue;
      }

      total++;

      // Count by status
      switch (request.status) {
        case 'PENDING':
          pending++;
          break;
        case 'APPROVED':
          approved++;
          break;
        case 'DENIED':
          denied++;
          break;
        case 'EXPIRED':
          expired++;
          break;
        case 'CANCELLED':
          cancelled++;
          break;
      }

      // Count by type
      byType[request.type] = (byType[request.type] || 0) + 1;

      // Calculate response time
      const response = Array.from(this.consentResponses.values())
        .find(r => r.requestId === request.id);

      if (response) {
        totalResponseTime += response.respondedAt.getTime() - request.createdAt.getTime();
        responseCount++;
      }
    }

    return {
      total,
      pending,
      approved,
      denied,
      expired,
      cancelled,
      byType,
      averageResponseTime: responseCount > 0 ? totalResponseTime / responseCount : 0,
    };
  }

  /**
   * Get consent logs for a request
   */
  async getConsentLogs(requestId: string): Promise<ConsentLog[]> {
    return this.consentLogs.get(requestId) || [];
  }

  /**
   * Log consent event
   */
  private async logConsentEvent(requestId: string, action: string, details: any): Promise<void> {
    const logs = this.consentLogs.get(requestId) || [];

    const log: ConsentLog = {
      id: this.generateLogId(),
      requestId,
      action: action as any,
      details,
      timestamp: new Date(),
    };

    logs.push(log);
    this.consentLogs.set(requestId, logs);
  }

  /**
   * Clean up expired requests
   */
  private setupCleanupInterval(): void {
    // Clean up expired requests every hour
    setInterval(() => {
      this.cleanupExpiredRequests();
    }, 60 * 60 * 1000);
  }

  private cleanupExpiredRequests(): void {
    const now = new Date();
    const cleanupThreshold = 7 * 24 * 60 * 60 * 1000; // 7 days

    for (const [requestId, request] of this.consentRequests.entries()) {
      // Remove old requests
      if (now.getTime() - request.createdAt.getTime() > cleanupThreshold) {
        this.consentRequests.delete(requestId);
        this.consentLogs.delete(requestId);

        // Clean up timer
        const timeoutId = this.activeRequests.get(requestId);
        if (timeoutId) {
          clearTimeout(timeoutId);
          this.activeRequests.delete(requestId);
        }
      }
    }
  }

  private generateRequestId(): string {
    return `consent_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateLogId(): string {
    return `log_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Consent Service...');

    // Clear all active timers
    for (const timeoutId of this.activeRequests.values()) {
      clearTimeout(timeoutId);
    }
    this.activeRequests.clear();

    console.log('Consent Service shutdown complete');
  }
}