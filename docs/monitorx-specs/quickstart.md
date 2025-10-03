# MonitorX Quick Start Guide

## Overview
MonitorX is a comprehensive employee monitoring and task management system that provides real-time attendance tracking, optional screen sharing, task management, and organizational hierarchy management.

## Prerequisites
- Docker and Docker Compose installed
- Node.js 20+ (for local development)
- PostgreSQL client tools (optional)

## Installation

### 1. Clone and Setup
```bash
git clone <repository-url>
cd monitorx
```

### 2. Environment Configuration
```bash
cp .env.example .env
# Edit .env with your configuration
```

### 3. Start Services with Docker Compose
```bash
docker-compose up -d
```

### 4. Database Setup
```bash
# Run database migrations
docker-compose exec backend npm run prisma:migrate:deploy

# Seed initial data (optional)
docker-compose exec backend npm run prisma:seed
```

## Initial Setup

### 1. Access Applications
- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8000
- **Database**: localhost:5432 (PostgreSQL)

### 2. Create Admin Account
```bash
# Use the seed script or create manually
docker-compose exec backend npm run create-admin
```

### 3. Login as Administrator
1. Navigate to http://localhost:3000
2. Login with admin credentials
3. Complete initial organization setup

## Core Workflows

### Employee Daily Workflow

#### 1. Employee Login and Punch In
```bash
# Employee logs into web application
# Click "Punch In" button to start work session
# System automatically starts tracking work time
```

**Expected Result**:
- New attendance session created
- Timer starts counting work time
- Employee appears in admin dashboard as "punched in"

#### 2. Taking Breaks
```bash
# Employee clicks "Start Break" button
# Select break type (lunch, coffee, other)
# Work timer pauses, break timer starts
```

**Expected Result**:
- Session state changes to "on_break"
- Work timer pauses
- Break timer starts
- Admins see employee as "on break"

#### 3. Ending Break
```bash
# Employee clicks "End Break" button
# Break timer stops, work timer resumes
```

**Expected Result**:
- Break record created with duration
- Session state changes back to "punched_in"
- Work timer resumes
- Break data saved to attendance session

#### 4. End of Day - Punch Out
```bash
# Employee clicks "Punch Out" button
# All timers stop
# Session data finalized
```

**Expected Result**:
- Session marked as "punched_out"
- Total work time calculated
- Break times summarized
- Session data available for reporting

### Administrator Workflow

#### 1. Monitor Real-time Dashboard
```bash
# Admin logs into system
# View real-time employee status dashboard
# See who is working, on break, or offline
```

**Expected Result**:
- Real-time list of all employees
- Current status indicators
- Timer displays for each employee
- Connection status indicators

#### 2. Request Screen Sharing
```bash
# Admin clicks "Request Screen" for an employee
# System sends consent request to employee
# Employee must grant explicit consent
```

**Expected Result**:
- Employee receives consent request
- Employee can approve or deny
- If approved, screen sharing begins
- All actions logged for audit

#### 3. Manage Tasks
```bash
# Admin creates new task
# Assigns task to employee
# Sets priority and due date
# Adds subtasks if needed
```

**Expected Result**:
- Employee receives task notification
- Task appears in employee dashboard
- Employee can update task status
- Progress tracked in real-time

#### 4. View Reports
```bash
# Admin navigates to reports section
# Select date range and filters
# View attendance analytics
# Export reports if needed
```

**Expected Result**:
- Comprehensive attendance data
- Work time summaries
- Break time analysis
- Punctuality metrics

### HR Workflow

#### 1. Employee Onboarding
```bash
# HR creates new employee profile
# Enters personal and professional information
# Assigns to department and team
# Sets shift and role
```

**Expected Result**:
- Employee record created
- Welcome email sent with credentials
- Employee appears in organization charts
- Proper permissions assigned

#### 2. Organizational Management
```bash
# HR creates departments
# Creates teams within departments
# Defines work shifts
# Assigns employees appropriately
```

**Expected Result**:
- Hierarchical organization structure
- Proper reporting lines
- Work schedule assignments
- Team-based task allocation

## Validation Tests

### Test 1: Complete Employee Workflow
1. **Setup**: Create test employee account
2. **Login**: Employee logs in successfully
3. **Punch In**: Employee starts work session
4. **Break**: Employee takes lunch break
5. **End Break**: Employee resumes work
6. **Punch Out**: Employee ends work session
7. **Validation**: Check attendance data accuracy

**Expected Result**: Complete session with accurate time tracking

### Test 2: Screen Sharing Consent Flow
1. **Setup**: Admin and test employee logged in
2. **Request**: Admin requests screen sharing
3. **Consent**: Employee grants consent
4. **Session**: Screen sharing works properly
5. **End**: Session ends appropriately
6. **Audit**: Check consent logs

**Expected Result**: Proper consent workflow with audit trail

### Test 3: Task Management
1. **Setup**: Create test task
2. **Assignment**: Assign to employee
3. **Notification**: Employee receives notification
4. **Progress**: Employee updates task status
5. **Completion**: Task marked complete
6. **Reporting**: Task appears in reports

**Expected Result**: Complete task lifecycle with tracking

### Test 4: Real-time Updates
1. **Setup**: Multiple users logged in
2. **Action**: Employee changes status
3. **Broadcast**: Update sent to all admins
4. **Display**: Real-time dashboard updates
5. **Latency**: Updates under 100ms

**Expected Result**: Real-time synchronization across all clients

## Troubleshooting

### Common Issues

#### 1. Employee Cannot Punch In
**Symptoms**: Punch in button not working or error message
**Solutions**:
- Check if employee already has active session
- Verify employee account is active
- Check system time synchronization
- Review error logs for specific issues

#### 2. Screen Sharing Not Working
**Symptoms**: Screen sharing request fails or doesn't connect
**Solutions**:
- Verify employee consent was granted
- Check WebSocket connection status
- Ensure both users have stable internet
- Review browser permissions

#### 3. Real-time Updates Not Working
**Symptoms**: Dashboard not updating in real-time
**Solutions**:
- Check WebSocket connection
- Verify Redis service is running
- Review Socket.io configuration
- Check browser console for errors

#### 4. Database Connection Issues
**Symptoms**: Application cannot connect to database
**Solutions**:
- Verify PostgreSQL container is running
- Check database connection string
- Review database credentials
- Ensure database is properly initialized

### Performance Issues

#### 1. Slow Dashboard Loading
**Symptoms**: Dashboard takes more than 2 seconds to load
**Solutions**:
- Check database query performance
- Review indexing strategy
- Optimize real-time data fetching
- Consider pagination for large employee lists

#### 2. High Memory Usage
**Symptoms**: Application using excessive memory
**Solutions**:
- Review WebSocket connection management
- Check for memory leaks in real-time features
- Optimize database connection pooling
- Monitor garbage collection patterns

## Security Considerations

### Employee Privacy
- All monitoring requires explicit consent
- Comprehensive audit trails maintained
- Data access controlled by role permissions
- Employees can access their own data

### Data Protection
- All data encrypted at rest and in transit
- Regular security audits required
- Backup encryption implemented
- Access logging for all sensitive operations

## Support

### Documentation
- Complete API documentation available at `/docs`
- User guides in the application help section
- Technical documentation in the repository

### Contact
- For technical issues: support@company.com
- For security concerns: security@company.com
- For feature requests: product@company.com

## Next Steps

1. **Customization**: Adjust settings to match your organization
2. **Training**: Train administrators and employees
3. **Policies**: Establish monitoring and usage policies
4. **Integration**: Connect with existing HR systems
5. **Monitoring**: Set up system monitoring and alerting

---

**Note**: This quickstart guide covers the essential workflows for MonitorX. For detailed configuration options, advanced features, and customization, refer to the complete documentation.