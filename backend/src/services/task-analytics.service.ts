import { TaskService, Task } from './task.service';
import { SubtaskService } from './subtask.service';
import { TaskAssignmentService } from './TaskAssignmentService';

export interface AnalyticsFilter {
  userId?: string;
  projectId?: string;
  teamId?: string;
  departmentId?: string;
  dateRange?: {
    start: Date;
    end: Date;
  };
  taskStatus?: string[];
  taskPriority?: string[];
}

export interface TaskAnalytics {
  productivity: {
    tasksCompleted: number;
    tasksInProgress: number;
    completionRate: number;
    averageCompletionTime: number;
    productivityScore: number; // 0-100
    trend: 'increasing' | 'decreasing' | 'stable';
  };
  workload: {
    totalTasks: number;
    estimatedHours: number;
    actualHours: number;
    overdueTasks: number;
    workloadDistribution: Record<string, number>;
    capacityUtilization: number; // 0-100
  };
  quality: {
    tasksReturned: number;
    reworkRate: number;
    onTimeCompletionRate: number;
    customerSatisfaction?: number;
    qualityScore: number; // 0-100
  };
  collaboration: {
    tasksAssigned: number;
    tasksCollaborated: number;
    collaborationRate: number;
    avgTeamSize: number;
    crossFunctionalTasks: number;
  };
}

export interface TeamAnalytics {
  teamId: string;
  teamName: string;
  members: string[];
  analytics: {
    overallProductivity: number;
    taskCompletionRate: number;
    averageCycleTime: number;
    bottleneckTasks: Array<{
      taskId: string;
      taskTitle: string;
      delay: number;
    }>;
    workloadBalance: number; // 0-100
    collaborationScore: number; // 0-100
  };
  trends: {
    weekly: Array<{
      week: string;
      completed: number;
      created: number;
      productivity: number;
    }>;
    monthly: Array<{
      month: string;
      completed: number;
      created: number;
      productivity: number;
    }>;
  };
}

export interface ProjectAnalytics {
  projectId: string;
  projectName: string;
  analytics: {
    totalTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    overdueTasks: number;
    completionRate: number;
    estimatedCompletion: Date;
    actualCompletion?: Date;
    budgetVariance?: number;
    qualityMetrics: {
      defectRate: number;
      reworkRate: number;
      customerSatisfaction: number;
    };
  };
  milestones: Array<{
    name: string;
    plannedDate: Date;
    actualDate?: Date;
    status: 'pending' | 'completed' | 'delayed';
    variance: number; // in days
  }>;
  risks: Array<{
    type: 'schedule' | 'budget' | 'quality' | 'resource';
    severity: 'low' | 'medium' | 'high' | 'critical';
    description: string;
    mitigation?: string;
  }>;
}

export class TaskAnalyticsService {
  private static instance: TaskAnalyticsService;
  private taskService: TaskService;
  private subtaskService: SubtaskService;
  private assignmentService: TaskAssignmentService;

  private constructor() {
    this.taskService = TaskService.getInstance();
    this.subtaskService = SubtaskService.getInstance();
    this.assignmentService = TaskAssignmentService.getInstance();
  }

  public static getInstance(): TaskAnalyticsService {
    if (!TaskAnalyticsService.instance) {
      TaskAnalyticsService.instance = new TaskAnalyticsService();
    }
    return TaskAnalyticsService.instance;
  }

  /**
   * Get comprehensive task analytics for user
   */
  async getUserAnalytics(userId: string, filter?: AnalyticsFilter): Promise<TaskAnalytics> {
    const tasks = await this.getUserTasks(userId, filter);
    const now = new Date();

    // Productivity metrics
    const completedTasks = tasks.filter(t => t.status === 'COMPLETED');
    const inProgressTasks = tasks.filter(t => t.status === 'IN_PROGRESS');
    const completionRate = tasks.length > 0 ? (completedTasks.length / tasks.length) * 100 : 0;

    // Calculate average completion time
    const completionTimes = completedTasks.map(task => {
      if (task.completedAt) {
        return task.completedAt.getTime() - task.createdAt.getTime();
      }
      return 0;
    }).filter(time => time > 0);

    const averageCompletionTime = completionTimes.length > 0
      ? completionTimes.reduce((sum, time) => sum + time, 0) / completionTimes.length
      : 0;

    // Calculate productivity score (0-100)
    const productivityScore = this.calculateProductivityScore(tasks, completedTasks);

    // Determine trend
    const trend = this.calculateTrend(completedTasks);

    // Workload metrics
    const totalEstimatedHours = tasks.reduce((sum, task) => sum + (task.estimatedHours || 0), 0);
    const totalActualHours = tasks.reduce((sum, task) => sum + (task.actualHours || 0), 0);
    const overdueTasks = tasks.filter(task =>
      task.dueDate && task.dueDate < now && task.status !== 'COMPLETED'
    ).length;

    const workloadDistribution = this.calculateWorkloadDistribution(tasks);
    const capacityUtilization = this.calculateCapacityUtilization(userId, tasks);

    // Quality metrics
    const returnedTasks = tasks.filter(task => task.metadata?.returned).length;
    const reworkRate = completedTasks.length > 0 ? (returnedTasks / completedTasks.length) * 100 : 0;
    const onTimeCompleted = completedTasks.filter(task =>
      !task.dueDate || (task.completedAt && task.completedAt <= task.dueDate)
    ).length;
    const onTimeCompletionRate = completedTasks.length > 0 ? (onTimeCompleted / completedTasks.length) * 100 : 0;
    const qualityScore = this.calculateQualityScore(reworkRate, onTimeCompletionRate);

    // Collaboration metrics
    const assignments = await this.assignmentService.getUserAssignments(userId);
    const collaboratedTasks = tasks.filter(task => task.metadata?.collaborators?.length > 0).length;
    const collaborationRate = tasks.length > 0 ? (collaboratedTasks / tasks.length) * 100 : 0;
    const avgTeamSize = this.calculateAverageTeamSize(tasks);
    const crossFunctionalTasks = tasks.filter(task => task.metadata?.crossFunctional).length;

    return {
      productivity: {
        tasksCompleted: completedTasks.length,
        tasksInProgress: inProgressTasks.length,
        completionRate,
        averageCompletionTime,
        productivityScore,
        trend,
      },
      workload: {
        totalTasks: tasks.length,
        estimatedHours: totalEstimatedHours,
        actualHours: totalActualHours,
        overdueTasks,
        workloadDistribution,
        capacityUtilization,
      },
      quality: {
        tasksReturned: returnedTasks,
        reworkRate,
        onTimeCompletionRate,
        qualityScore,
      },
      collaboration: {
        tasksAssigned: assignments.length,
        tasksCollaborated: collaboratedTasks,
        collaborationRate,
        avgTeamSize,
        crossFunctionalTasks,
      },
    };
  }

  /**
   * Get team analytics
   */
  async getTeamAnalytics(teamId: string, filter?: AnalyticsFilter): Promise<TeamAnalytics> {
    // This would need to be implemented with team service
    // For now, return placeholder data
    return {
      teamId,
      teamName: `Team ${teamId}`,
      members: [],
      analytics: {
        overallProductivity: 75,
        taskCompletionRate: 82,
        averageCycleTime: 5 * 24 * 60 * 60 * 1000, // 5 days in ms
        bottleneckTasks: [],
        workloadBalance: 80,
        collaborationScore: 90,
      },
      trends: {
        weekly: this.generateWeeklyTrends(),
        monthly: this.generateMonthlyTrends(),
      },
    };
  }

  /**
   * Get project analytics
   */
  async getProjectAnalytics(projectId: string, filter?: AnalyticsFilter): Promise<ProjectAnalytics> {
    const tasks = await this.getProjectTasks(projectId, filter);
    const now = new Date();

    const completedTasks = tasks.filter(t => t.status === 'COMPLETED');
    const inProgressTasks = tasks.filter(t => t.status === 'IN_PROGRESS');
    const overdueTasks = tasks.filter(task =>
      task.dueDate && task.dueDate < now && task.status !== 'COMPLETED'
    );

    const completionRate = tasks.length > 0 ? (completedTasks.length / tasks.length) * 100 : 0;

    // Estimate completion date
    const estimatedCompletion = this.estimateProjectCompletion(tasks);

    // Quality metrics
    const defectRate = this.calculateDefectRate(tasks);
    const reworkRate = this.calculateReworkRate(tasks);
    const customerSatisfaction = 85; // Would come from feedback service

    return {
      projectId,
      projectName: `Project ${projectId}`,
      analytics: {
        totalTasks: tasks.length,
        completedTasks: completedTasks.length,
        inProgressTasks: inProgressTasks.length,
        overdueTasks: overdueTasks.length,
        completionRate,
        estimatedCompletion,
        qualityMetrics: {
          defectRate,
          reworkRate,
          customerSatisfaction,
        },
      },
      milestones: [], // Would be populated from project service
      risks: this.identifyProjectRisks(tasks),
    };
  }

  /**
   * Get productivity trends over time
   */
  async getProductivityTrends(userId: string, period: 'week' | 'month' | 'quarter' = 'month'): Promise<Array<{
    period: string;
    completed: number;
    created: number;
    productivity: number;
  }>> {
    const tasks = await this.taskService.getTasks({ assigneeId: userId });
    const now = new Date();
    const trends: Array<{ period: string; completed: number; created: number; productivity: number }> = [];

    const periods = this.getPeriods(now, period);

    for (const periodData of periods) {
      const periodTasks = tasks.tasks.filter(task =>
        task.createdAt >= periodData.start && task.createdAt < periodData.end
      );

      const completedInPeriod = periodTasks.filter(task =>
        task.completedAt && task.completedAt >= periodData.start && task.completedAt < periodData.end
      );

      const productivity = periodTasks.length > 0
        ? (completedInPeriod.length / periodTasks.length) * 100
        : 0;

      trends.push({
        period: periodData.label,
        completed: completedInPeriod.length,
        created: periodTasks.length,
        productivity,
      });
    }

    return trends;
  }

  /**
   * Get workload distribution across team
   */
  async getTeamWorkloadDistribution(teamId: string): Promise<Array<{
    userId: string;
    userName: string;
    activeTasks: number;
    estimatedHours: number;
    capacityUtilization: number;
  }>> {
    // This would need to be implemented with team service
    return [];
  }

  /**
   * Get task completion predictions
   */
  async getCompletionPredictions(taskIds: string[]): Promise<Array<{
    taskId: string;
    predictedCompletion: Date;
    confidence: number;
    factors: string[];
  }>> {
    const predictions = [];

    for (const taskId of taskIds) {
      const task = await this.taskService.getTask(taskId);
      if (!task) continue;

      const prediction = this.predictTaskCompletion(task);
      predictions.push(prediction);
    }

    return predictions;
  }

  /**
   * Generate performance report
   */
  async generatePerformanceReport(userId: string, filter?: AnalyticsFilter): Promise<{
    summary: TaskAnalytics;
    recommendations: string[];
    achievements: string[];
    areasForImprovement: string[];
    goals: Array<{
      title: string;
      target: number;
      current: number;
      deadline: Date;
    }>;
  }> {
    const analytics = await this.getUserAnalytics(userId, filter);

    const recommendations = this.generateRecommendations(analytics);
    const achievements = this.identifyAchievements(analytics);
    const areasForImprovement = this.identifyAreasForImprovement(analytics);
    const goals = this.generateGoals(analytics);

    return {
      summary: analytics,
      recommendations,
      achievements,
      areasForImprovement,
      goals,
    };
  }

  // Private helper methods

  private async getUserTasks(userId: string, filter?: AnalyticsFilter): Promise<Task[]> {
    const tasks = await this.taskService.getTasks({ assigneeId: userId });

    let filteredTasks = tasks.tasks;

    if (filter?.dateRange) {
      filteredTasks = filteredTasks.filter(task =>
        task.createdAt >= filter!.dateRange!.start &&
        task.createdAt <= filter!.dateRange!.end
      );
    }

    if (filter?.taskStatus && filter.taskStatus.length > 0) {
      filteredTasks = filteredTasks.filter(task => filter!.taskStatus!.includes(task.status));
    }

    if (filter?.taskPriority && filter.taskPriority.length > 0) {
      filteredTasks = filteredTasks.filter(task => filter!.taskPriority!.includes(task.priority));
    }

    return filteredTasks;
  }

  private async getProjectTasks(projectId: string, filter?: AnalyticsFilter): Promise<Task[]> {
    const tasks = await this.taskService.getTasks({ projectId });

    let filteredTasks = tasks.tasks;

    if (filter?.dateRange) {
      filteredTasks = filteredTasks.filter(task =>
        task.createdAt >= filter!.dateRange!.start &&
        task.createdAt <= filter!.dateRange!.end
      );
    }

    return filteredTasks;
  }

  private calculateProductivityScore(allTasks: Task[], completedTasks: Task[]): number {
    if (allTasks.length === 0) return 100;

    let score = 100;

    // Deduct points for overdue tasks
    const overdueTasks = allTasks.filter(task =>
      task.dueDate && task.dueDate < new Date() && task.status !== 'COMPLETED'
    ).length;
    score -= Math.min(overdueTasks * 10, 50);

    // Deduct points for tasks taking too long
    const longRunningTasks = completedTasks.filter(task => {
      if (!task.completedAt) return false;
      const duration = task.completedAt.getTime() - task.createdAt.getTime();
      return duration > 14 * 24 * 60 * 60 * 1000; // More than 2 weeks
    }).length;
    score -= Math.min(longRunningTasks * 5, 25);

    // Bonus for early completion
    const earlyCompleted = completedTasks.filter(task => {
      if (!task.dueDate || !task.completedAt) return false;
      return task.completedAt < task.dueDate;
    }).length;
    score += Math.min(earlyCompleted * 3, 25);

    return Math.max(0, Math.min(100, score));
  }

  private calculateTrend(completedTasks: Task[]): 'increasing' | 'decreasing' | 'stable' {
    if (completedTasks.length < 2) return 'stable';

    const now = new Date();
    const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    const thisWeek = completedTasks.filter(task => task.completedAt && task.completedAt >= oneWeekAgo).length;
    const lastWeek = completedTasks.filter(task =>
      task.completedAt && task.completedAt >= twoWeeksAgo && task.completedAt < oneWeekAgo
    ).length;

    if (thisWeek > lastWeek * 1.2) return 'increasing';
    if (thisWeek < lastWeek * 0.8) return 'decreasing';
    return 'stable';
  }

  private calculateWorkloadDistribution(tasks: Task[]): Record<string, number> {
    const distribution: Record<string, number> = {};

    for (const task of tasks) {
      const priority = task.priority;
      distribution[priority] = (distribution[priority] || 0) + 1;
    }

    return distribution;
  }

  private calculateCapacityUtilization(userId: string, tasks: Task[]): number {
    const workload = await this.assignmentService.getUserWorkload(userId);
    return workload.capacity;
  }

  private calculateQualityScore(reworkRate: number, onTimeCompletionRate: number): number {
    // Quality score based on rework rate and on-time completion
    let score = 100;

    // Deduct for rework
    score -= Math.min(reworkRate * 2, 50);

    // Deduct for late completion
    score -= Math.min((100 - onTimeCompletionRate) * 0.5, 25);

    return Math.max(0, score);
  }

  private calculateAverageTeamSize(tasks: Task[]): number {
    const totalTeamSize = tasks.reduce((sum, task) => {
      const teamSize = (task.metadata?.collaborators?.length || 0) + 1; // +1 for assignee
      return sum + teamSize;
    }, 0);

    return tasks.length > 0 ? totalTeamSize / tasks.length : 0;
  }

  private generateWeeklyTrends(): Array<{ week: string; completed: number; created: number; productivity: number }> {
    const trends = [];
    for (let i = 7; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i * 7);
      trends.push({
        week: date.toISOString().split('T')[0],
        completed: Math.floor(Math.random() * 20) + 5,
        created: Math.floor(Math.random() * 25) + 8,
        productivity: Math.floor(Math.random() * 30) + 70,
      });
    }
    return trends;
  }

  private generateMonthlyTrends(): Array<{ month: string; completed: number; created: number; productivity: number }> {
    const trends = [];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
    for (let i = 5; i >= 0; i--) {
      trends.push({
        month: months[i],
        completed: Math.floor(Math.random() * 100) + 50,
        created: Math.floor(Math.random() * 120) + 60,
        productivity: Math.floor(Math.random() * 20) + 75,
      });
    }
    return trends;
  }

  private estimateProjectCompletion(tasks: Task[]): Date {
    const incompleteTasks = tasks.filter(task => task.status !== 'COMPLETED');
    if (incompleteTasks.length === 0) {
      return new Date();
    }

    // Simple estimation based on average completion time
    const avgCompletionDays = 7; // Would be calculated from historical data
    const estimatedDays = incompleteTasks.length * avgCompletionDays;
    return new Date(Date.now() + estimatedDays * 24 * 60 * 60 * 1000);
  }

  private calculateDefectRate(tasks: Task[]): number {
    // Would calculate based on quality metrics
    return Math.random() * 10; // 0-10%
  }

  private calculateReworkRate(tasks: Task[]): number {
    const returnedTasks = tasks.filter(task => task.metadata?.returned).length;
    const totalTasks = tasks.length;
    return totalTasks > 0 ? (returnedTasks / totalTasks) * 100 : 0;
  }

  private identifyProjectRisks(tasks: Task[]): Array<{
    type: 'schedule' | 'budget' | 'quality' | 'resource';
    severity: 'low' | 'medium' | 'high' | 'critical';
    description: string;
    mitigation?: string;
  }> {
    const risks = [];
    const overdueTasks = tasks.filter(task =>
      task.dueDate && task.dueDate < new Date() && task.status !== 'COMPLETED'
    );

    if (overdueTasks.length > 0) {
      risks.push({
        type: 'schedule' as const,
        severity: 'high' as const,
        description: `${overdueTasks.length} tasks are overdue`,
        mitigation: 'Reassign resources or adjust timeline',
      });
    }

    return risks;
  }

  private predictTaskCompletion(task: Task): {
    taskId: string;
    predictedCompletion: Date;
    confidence: number;
    factors: string[];
  } {
    const now = new Date();
    let predictedDays = 7; // Default prediction
    let confidence = 75;
    const factors: string[] = [];

    // Base prediction on priority
    if (task.priority === 'URGENT') {
      predictedDays = 3;
      confidence = 85;
      factors.push('High priority task');
    } else if (task.priority === 'HIGH') {
      predictedDays = 5;
      confidence = 80;
      factors.push('High priority task');
    }

    // Adjust based on estimated hours
    if (task.estimatedHours && task.estimatedHours > 40) {
      predictedDays += 3;
      confidence -= 10;
      factors.push('Large time estimate');
    }

    // Adjust based on current age
    const daysSinceCreation = Math.floor((now.getTime() - task.createdAt.getTime()) / (24 * 60 * 60 * 1000));
    if (daysSinceCreation > 14) {
      predictedDays += 5;
      confidence -= 15;
      factors.push('Task has been active for over 2 weeks');
    }

    const predictedCompletion = new Date(now.getTime() + predictedDays * 24 * 60 * 60 * 1000);

    return {
      taskId: task.id,
      predictedCompletion,
      confidence: Math.max(0, Math.min(100, confidence)),
      factors,
    };
  }

  private getPeriods(now: Date, period: 'week' | 'month' | 'quarter'): Array<{
    start: Date;
    end: Date;
    label: string;
  }> {
    const periods = [];
    const count = period === 'week' ? 12 : period === 'month' ? 6 : 4;

    for (let i = count - 1; i >= 0; i--) {
      const start = new Date(now);
      const end = new Date(now);

      if (period === 'week') {
        start.setDate(start.getDate() - (i + 1) * 7);
        end.setDate(end.getDate() - i * 7);
      } else if (period === 'month') {
        start.setMonth(start.getMonth() - (i + 1));
        end.setMonth(end.getMonth() - i);
      } else {
        start.setMonth(start.getMonth() - (i + 1) * 3);
        end.setMonth(end.getMonth() - i * 3);
      }

      periods.push({
        start,
        end,
        label: start.toLocaleDateString(),
      });
    }

    return periods;
  }

  private generateRecommendations(analytics: TaskAnalytics): string[] {
    const recommendations = [];

    if (analytics.productivity.completionRate < 70) {
      recommendations.push('Focus on completing existing tasks before taking on new ones');
    }

    if (analytics.workload.overdueTasks > 3) {
      recommendations.push('Review and prioritize overdue tasks to improve completion rate');
    }

    if (analytics.quality.reworkRate > 20) {
      recommendations.push('Ensure task requirements are clear before starting work');
    }

    if (analytics.workload.capacityUtilization > 90) {
      recommendations.push('Consider delegating or postponing non-critical tasks');
    }

    if (analytics.collaboration.collaborationRate < 30) {
      recommendations.push('Increase collaboration with team members on complex tasks');
    }

    return recommendations;
  }

  private identifyAchievements(analytics: TaskAnalytics): string[] {
    const achievements = [];

    if (analytics.productivity.completionRate > 90) {
      achievements.push('Excellent task completion rate');
    }

    if (analytics.productivity.productivityScore > 85) {
      achievements.push('High productivity performance');
    }

    if (analytics.quality.onTimeCompletionRate > 95) {
      achievements.push('Consistently meets deadlines');
    }

    if (analytics.quality.qualityScore > 90) {
      achievements.push('High quality work delivery');
    }

    if (analytics.collaboration.collaborationRate > 80) {
      achievements.push('Strong team collaboration');
    }

    return achievements;
  }

  private identifyAreasForImprovement(analytics: TaskAnalytics): string[] {
    const areas = [];

    if (analytics.productivity.completionRate < 50) {
      areas.push('Task completion rate needs improvement');
    }

    if (analytics.workload.overdueTasks > 5) {
      areas.push('Manage deadlines more effectively');
    }

    if (analytics.quality.reworkRate > 30) {
      areas.push('Reduce task rework through better planning');
    }

    if (analytics.workload.capacityUtilization < 50) {
      areas.push('Take on more challenging tasks to utilize capacity');
    }

    return areas;
  }

  private generateGoals(analytics: TaskAnalytics): Array<{
    title: string;
    target: number;
    current: number;
    deadline: Date;
  }> {
    const goals = [];
    const deadline = new Date();
    deadline.setMonth(deadline.getMonth() + 1); // Next month

    if (analytics.productivity.completionRate < 90) {
      goals.push({
        title: 'Improve task completion rate',
        target: 90,
        current: analytics.productivity.completionRate,
        deadline,
      });
    }

    if (analytics.quality.onTimeCompletionRate < 95) {
      goals.push({
        title: 'Improve on-time completion',
        target: 95,
        current: analytics.quality.onTimeCompletionRate,
        deadline,
      });
    }

    if (analytics.productivity.productivityScore < 85) {
      goals.push({
        title: 'Increase productivity score',
        target: 85,
        current: analytics.productivity.productivityScore,
        deadline,
      });
    }

    return goals;
  }

  /**
   * Handle system shutdown
   */
  shutdown(): void {
    console.log('Shutting down Task Analytics Service...');
    console.log('Task Analytics Service shutdown complete');
  }
}