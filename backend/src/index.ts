import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';

// Load environment variables
dotenv.config();

// Import routes
import authRoutes from './api/auth/auth.routes';
import employeeRoutes from './api/employees/employees.routes';
import attendanceRoutes from './api/attendance/attendance.routes';

// Import utilities
import { ResponseUtil } from './utils/response.util';

// Create Express app
const app = express();
const PORT = process.env.PORT || 3001;

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
}));

// CORS configuration
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests from this IP, please try again later.',
    },
  },
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(limiter);

// Health check endpoint
app.get('/health', (req, res) => {
  ResponseUtil.success(res, {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version || '1.0.0',
    environment: process.env.NODE_ENV || 'development',
  });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/attendance', attendanceRoutes);

// API info endpoint
app.get('/api', (req, res) => {
  ResponseUtil.success(res, {
    name: 'MonitorX API',
    version: '1.0.0',
    description: 'Employee Monitoring & Task Management System API',
    endpoints: {
      auth: {
        login: 'POST /api/auth/login',
        refresh: 'POST /api/auth/refresh',
        logout: 'POST /api/auth/logout',
        me: 'GET /api/auth/me',
        verifyEmail: 'POST /api/auth/verify-email',
        forgotPassword: 'POST /api/auth/forgot-password',
        resetPassword: 'POST /api/auth/reset-password',
        changePassword: 'POST /api/auth/change-password',
      },
      employees: {
        list: 'GET /api/employees',
        search: 'GET /api/employees/search',
        statistics: 'GET /api/employees/statistics',
        recentJoiners: 'GET /api/employees/recent-joiners',
        getById: 'GET /api/employees/:id',
        create: 'POST /api/employees',
        update: 'PUT /api/employees/:id',
        delete: 'DELETE /api/employees/:id',
        deactivate: 'POST /api/employees/:id/deactivate',
        updateProbation: 'POST /api/employees/:id/probation-status',
        bulkUpdate: 'POST /api/employees/bulk-update',
        profileCompletion: 'GET /api/employees/:id/profile-completion',
        sendEmail: 'POST /api/employees/:id/send-email',
      },
      attendance: {
        punchIn: 'POST /api/attendance/punch-in',
        punchOut: 'POST /api/attendance/punch-out',
        currentSession: 'GET /api/attendance/current-session',
        sessions: 'GET /api/attendance/sessions',
        analytics: 'GET /api/attendance/analytics',
        summary: 'GET /api/attendance/summary',
        startBreak: 'POST /api/attendance/breaks/start',
        endBreak: 'POST /api/attendance/breaks/end',
        activeBreak: 'GET /api/attendance/breaks/active',
        breakHistory: 'GET /api/attendance/breaks/history',
        breakAnalytics: 'GET /api/attendance/breaks/analytics',
        timerAlerts: 'GET /api/attendance/timer/alerts',
        timerState: 'GET /api/attendance/timer/state',
        activeSessions: 'GET /api/attendance/active-sessions',
        complianceReport: 'GET /api/attendance/compliance-report',
        breakComplianceReport: 'GET /api/attendance/breaks/compliance-report',
      },
      // Add more endpoints as they are implemented
    },
  });
});

// 404 handler
app.use('*', (req, res) => {
  ResponseUtil.notFound(res, `Route ${req.method} ${req.originalUrl} not found`);
});

// Global error handler
app.use((error: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled error:', error);

  if (error.name === 'ValidationError') {
    ResponseUtil.handlePrismaValidationError(res, error);
    return;
  }

  if (error.name === 'PrismaClientKnownRequestError') {
    ResponseUtil.handleDatabaseError(res, error);
    return;
  }

  // Default error response
  ResponseUtil.internalError(res, 'An unexpected error occurred');
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 MonitorX API Server running on port ${PORT}`);
  console.log(`📖 API Documentation: http://localhost:${PORT}/api`);
  console.log(`🏥 Health Check: http://localhost:${PORT}/health`);
  console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully');
  process.exit(0);
});

export default app;