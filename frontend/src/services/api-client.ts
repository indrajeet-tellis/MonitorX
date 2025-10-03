import axios, { AxiosInstance, AxiosResponse } from 'axios';
import {
  ApiResponse,
  AuthResponse,
  LoginCredentials,
  User,
  Employee,
  Task,
  AttendanceSession,
  Department,
  Team,
  Shift
} from '@/types';

class ApiClient {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api',
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Request interceptor to add auth token
    this.client.interceptors.request.use(
      (config) => {
        const token = localStorage.getItem('accessToken');
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor to handle token refresh
    this.client.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;

        if (error.response?.status === 401 && !originalRequest._retry) {
          originalRequest._retry = true;

          try {
            const refreshToken = localStorage.getItem('refreshToken');
            if (refreshToken) {
              const response = await this.refreshToken(refreshToken);
              if (response.data.data?.accessToken) {
                const { accessToken } = response.data.data;
                localStorage.setItem('accessToken', accessToken);

                // Retry the original request with new token
                originalRequest.headers.Authorization = `Bearer ${accessToken}`;
                return this.client(originalRequest);
              }
            }
          } catch (refreshError) {
            // Refresh failed, redirect to login
            localStorage.removeItem('accessToken');
            localStorage.removeItem('refreshToken');
            window.location.href = '/login';
          }
        }

        return Promise.reject(error);
      }
    );
  }

  // Auth endpoints
  async login(credentials: LoginCredentials): Promise<AxiosResponse<AuthResponse>> {
    return this.client.post('/auth/login', credentials);
  }

  async refreshToken(refreshToken: string): Promise<AxiosResponse<AuthResponse>> {
    return this.client.post('/auth/refresh', { refreshToken });
  }

  async logout(): Promise<AxiosResponse<ApiResponse>> {
    return this.client.post('/auth/logout');
  }

  async getCurrentUser(): Promise<AxiosResponse<ApiResponse<User>>> {
    return this.client.get('/auth/me');
  }

  // Employee endpoints
  async getEmployees(): Promise<AxiosResponse<ApiResponse<Employee[]>>> {
    return this.client.get('/employees');
  }

  async getEmployee(id: string): Promise<AxiosResponse<ApiResponse<Employee>>> {
    return this.client.get(`/employees/${id}`);
  }

  async createEmployee(employee: Partial<Employee>): Promise<AxiosResponse<ApiResponse<Employee>>> {
    return this.client.post('/employees', employee);
  }

  async updateEmployee(id: string, employee: Partial<Employee>): Promise<AxiosResponse<ApiResponse<Employee>>> {
    return this.client.put(`/employees/${id}`, employee);
  }

  async deleteEmployee(id: string): Promise<AxiosResponse<ApiResponse>> {
    return this.client.delete(`/employees/${id}`);
  }

  async getEmployeeStatistics(): Promise<AxiosResponse<ApiResponse<any>>> {
    return this.client.get('/employees/statistics');
  }

  // Department endpoints
  async getDepartments(): Promise<AxiosResponse<ApiResponse<Department[]>>> {
    return this.client.get('/departments');
  }

  // Team endpoints
  async getTeams(): Promise<AxiosResponse<ApiResponse<Team[]>>> {
    return this.client.get('/teams');
  }

  // Shift endpoints
  async getShifts(): Promise<AxiosResponse<ApiResponse<Shift[]>>> {
    return this.client.get('/shifts');
  }

  // Task endpoints
  async getTasks(params?: {
    status?: string[];
    priority?: string[];
    assigneeId?: string;
    limit?: number;
    offset?: number;
  }): Promise<AxiosResponse<ApiResponse<Task[]>>> {
    return this.client.get('/tasks', { params });
  }

  async getTask(id: string): Promise<AxiosResponse<ApiResponse<Task>>> {
    return this.client.get(`/tasks/${id}`);
  }

  async createTask(task: Partial<Task>): Promise<AxiosResponse<ApiResponse<Task>>> {
    return this.client.post('/tasks', task);
  }

  async updateTask(id: string, task: Partial<Task>): Promise<AxiosResponse<ApiResponse<Task>>> {
    return this.client.put(`/tasks/${id}`, task);
  }

  async deleteTask(id: string): Promise<AxiosResponse<ApiResponse>> {
    return this.client.delete(`/tasks/${id}`);
  }

  async completeTask(id: string, data: {
    completionNotes?: string;
    actualHours?: number;
    attachments?: any[];
  }): Promise<AxiosResponse<ApiResponse<Task>>> {
    return this.client.post(`/tasks/${id}/complete`, data);
  }

  async getTaskSubtasks(taskId: string): Promise<AxiosResponse<ApiResponse<any[]>>> {
    return this.client.get(`/tasks/${taskId}/subtasks`);
  }

  async createTaskSubtask(taskId: string, subtask: {
    title: string;
    description?: string;
    priority?: string;
    assigneeId?: string;
    dueDate?: string;
    estimatedHours?: number;
    order?: number;
  }): Promise<AxiosResponse<ApiResponse<any>>> {
    return this.client.post(`/tasks/${taskId}/subtasks`, subtask);
  }

  async assignTask(taskId: string, data: {
    assigneeId: string;
    dueDate?: string;
    priority?: string;
    message?: string;
  }): Promise<AxiosResponse<ApiResponse<any>>> {
    return this.client.post(`/tasks/${taskId}/assign`, data);
  }

  async addTaskComment(taskId: string, comment: {
    content: string;
    attachments?: any[];
    mentions?: string[];
    parentId?: string;
  }): Promise<AxiosResponse<ApiResponse<any>>> {
    return this.client.post(`/tasks/${taskId}/comments`, comment);
  }

  async getTaskAnalytics(params?: {
    userId?: string;
    projectId?: string;
    teamId?: string;
    period?: string;
  }): Promise<AxiosResponse<ApiResponse<any>>> {
    return this.client.get('/tasks/analytics', { params });
  }

  async getTaskStatistics(userId?: string): Promise<AxiosResponse<ApiResponse<any>>> {
    return this.client.get('/tasks/statistics', { params: { userId } });
  }

  async getOverdueTasks(): Promise<AxiosResponse<ApiResponse<Task[]>>> {
    return this.client.get('/tasks/overdue');
  }

  async getTasksDueInPeriod(startDate: string, endDate: string): Promise<AxiosResponse<ApiResponse<Task[]>>> {
    return this.client.get('/tasks/due', { params: { startDate, endDate } });
  }

  // Attendance endpoints
  async getCurrentSession(): Promise<AxiosResponse<ApiResponse<AttendanceSession>>> {
    return this.client.get('/attendance/current-session');
  }

  async punchIn(): Promise<AxiosResponse<ApiResponse<AttendanceSession>>> {
    return this.client.post('/attendance/punch-in');
  }

  async punchOut(): Promise<AxiosResponse<ApiResponse<AttendanceSession>>> {
    return this.client.post('/attendance/punch-out');
  }

  async startBreak(type: 'LUNCH' | 'COFFEE' | 'OTHER' = 'OTHER'): Promise<AxiosResponse<ApiResponse<any>>> {
    return this.client.post('/attendance/breaks/start', { type });
  }

  async endBreak(): Promise<AxiosResponse<ApiResponse<any>>> {
    return this.client.post('/attendance/breaks/end');
  }

  async getActiveBreak(): Promise<AxiosResponse<ApiResponse<any>>> {
    return this.client.get('/attendance/breaks/active');
  }

  async getAttendanceHistory(params?: {
    startDate?: string;
    endDate?: string;
    limit?: number;
    offset?: number;
  }): Promise<AxiosResponse<ApiResponse<AttendanceSession[]>>> {
    return this.client.get('/attendance/sessions', { params });
  }

  async getAttendanceAnalytics(params?: {
    period?: string;
    employeeId?: string;
  }): Promise<AxiosResponse<ApiResponse<any>>> {
    return this.client.get('/attendance/analytics', { params });
  }

  async getActiveSessions(): Promise<AxiosResponse<ApiResponse<any[]>>> {
    return this.client.get('/attendance/active-sessions');
  }

  // Health check
  async healthCheck(): Promise<AxiosResponse<ApiResponse>> {
    return this.client.get('/health', { baseURL: this.client.defaults.baseURL?.replace('/api', '') || 'http://localhost:3001' });
  }
}

export const apiClient = new ApiClient();
export default apiClient;