// User and Authentication Types
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'ADMIN' | 'SALES' | 'DEVELOPER';
  departmentId: string;
  teamId: string;
  shiftId: string;
  profileImage?: string | null;
  isActive: boolean;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthResponse {
  success: boolean;
  data?: {
    accessToken: string;
    refreshToken: string;
    user: User;
  };
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

// Employee Types
export interface Employee extends User {
  phone: string;
  dateOfBirth: Date;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelation: string;
  joiningDate: Date;
  probationStatus: 'PROBATION' | 'CONFIRMED' | 'EXTENDED';
  probationAgreementSigned: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Department {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Team {
  id: string;
  name: string;
  departmentId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Shift {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

// Task Types
export interface Task {
  id: string;
  title: string;
  description?: string;
  taskType: string;
  status: 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  dueDate: Date;
  assigneeId: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
  assignee?: Employee;
  createdBy?: Employee;
  subtasks?: Subtask[];
}

export interface Subtask {
  id: string;
  taskId: string;
  text: string;
  isCompleted: boolean;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

// Attendance Types
export interface AttendanceSession {
  id: string;
  employeeId: string;
  loginTime: Date;
  logoutTime?: Date;
  lastKnownState: 'PUNCHED_IN' | 'ON_BREAK' | 'PUNCHED_OUT';
  wasSharingScreen: boolean;
  disconnectionGracePeriodEndsAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface BreakRecord {
  id: string;
  sessionId: string;
  startTime: Date;
  endTime?: Date;
  breakType: 'LUNCH' | 'COFFEE' | 'OTHER';
  duration?: number;
  isAutomatic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// API Response Types
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

// Form Types
export interface CreateTaskForm {
  title: string;
  description?: string;
  priority: Task['priority'];
  assigneeId?: string;
  dueDate?: string;
}

export interface UpdateTaskForm extends Partial<CreateTaskForm> {
  status?: Task['status'];
}

// Component Props Types
export interface TimerDisplayProps {
  isActive: boolean;
  currentTime: number;
  sessionState: AttendanceSession['lastKnownState'];
}

export interface EmployeeStatusProps {
  employee: Employee;
  currentSession?: AttendanceSession;
  isOnline: boolean;
}

// Dashboard Types
export interface DashboardStats {
  totalEmployees: number;
  activeEmployees: number;
  onBreakEmployees: number;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
}

export interface RecentActivity {
  id: string;
  type: 'punch_in' | 'punch_out' | 'break_start' | 'break_end' | 'task_created' | 'task_completed';
  employeeId: string;
  employeeName: string;
  timestamp: Date;
  details?: string;
}