# MonitorX Data Model

## Core Entities

### Employee
```typescript
interface Employee {
  id: string // Auto-generated unique identifier
  email: string // Unique email address
  phone: string // Unique phone number
  firstName: string
  lastName: string
  dateOfBirth: Date
  address: string
  profileImage?: string // Cloudinary URL

  // Family Information
  fatherName?: string
  fatherOccupation?: string
  motherName?: string
  motherOccupation?: string
  emergencyContactName: string
  emergencyContactPhone: string
  emergencyContactRelation: string

  // Professional Information
  role: EmployeeRole // admin, sales, developer
  departmentId: string
  teamId: string
  shiftId: string
  joiningDate: Date
  highestQualification?: string
  probationStatus: ProbationStatus
  isActive: boolean
  probationAgreementSigned: boolean

  // Financial Information
  bankName?: string
  bankAccountNumber?: string
  bankIfscCode?: string
  accountHolderName?: string
  upiId?: string
  qrCodeUrl?: string // Cloudinary URL

  // Metadata
  createdAt: Date
  updatedAt: Date
}
```

### Attendance Session
```typescript
interface AttendanceSession {
  id: string // Auto-generated unique identifier
  employeeId: string
  loginTime: Date // With timezone
  logoutTime?: Date // With timezone
  lastKnownState: SessionState // punched_in, on_break, punched_out
  breaks: BreakRecord[] // JSON array
  wasSharingScreen: boolean
  disconnectionGracePeriodEndsAt?: Date

  // Metadata
  createdAt: Date
  updatedAt: Date
}
```

### Break Record
```typescript
interface BreakRecord {
  id: string
  sessionId: string
  startTime: Date
  endTime?: Date
  breakType: BreakType // lunch, coffee, other
  duration?: number // Calculated in minutes
  isAutomatic: boolean // true if triggered by disconnection
}
```

### Screen Sharing Session
```typescript
interface ScreenSharingSession {
  id: string
  employeeId: string
  startTime: Date
  endTime?: Date
  isActive: boolean
  consentTimestamp: Date
  consentIpAddress: string
  requestingAdminId: string

  // Metadata
  createdAt: Date
  updatedAt: Date
}
```

### Task
```typescript
interface Task {
  id: string // Auto-generated unique identifier
  title: string // max 255 characters
  description?: string
  taskType: string // max 100 characters

  // Classification
  status: TaskStatus // assigned, in_progress, completed, cancelled
  priority: TaskPriority // low, medium, high, urgent
  dueDate: Date

  // Assignment
  assigneeId: string
  createdById: string

  // Additional Features
  subtasks: Subtask[] // JSON array
  imageUrls: string[] // Cloudinary URLs

  // Metadata
  createdAt: Date
  updatedAt: Date
}
```

### Subtask
```typescript
interface Subtask {
  id: string
  taskId: string
  text: string
  isCompleted: boolean
  order: number
}
```

### Department
```typescript
interface Department {
  id: string // Auto-generated unique identifier
  name: string

  // Metadata
  createdAt: Date
  updatedAt: Date
}
```

### Team
```typescript
interface Team {
  id: string // Auto-generated unique identifier
  name: string
  departmentId: string

  // Metadata
  createdAt: Date
  updatedAt: Date
}
```

### Shift
```typescript
interface Shift {
  id: string // Auto-generated unique identifier
  name: string // Morning, Evening, Night, etc.

  // Metadata
  createdAt: Date
  updatedAt: Date
}
```

## Enums

### Employee Role
```typescript
enum EmployeeRole {
  ADMIN = 'admin',
  SALES = 'sales',
  DEVELOPER = 'developer'
}
```

### Probation Status
```typescript
enum ProbationStatus {
  PROBATION = 'probation',
  CONFIRMED = 'confirmed',
  EXTENDED = 'extended'
}
```

### Session State
```typescript
enum SessionState {
  PUNCHED_IN = 'punched_in',
  ON_BREAK = 'on_break',
  PUNCHED_OUT = 'punched_out'
}
```

### Break Type
```typescript
enum BreakType {
  LUNCH = 'lunch',
  COFFEE = 'coffee',
  OTHER = 'other'
}
```

### Task Status
```typescript
enum TaskStatus {
  ASSIGNED = 'assigned',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled'
}
```

### Task Priority
```typescript
enum TaskPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  URGENT = 'urgent'
}
```

## Relationships

### One-to-Many Relationships
- Department → Team (one department has many teams)
- Department → Employee (one department has many employees)
- Team → Employee (one team has many employees)
- Shift → Employee (one shift has many employees)
- Employee → AttendanceSession (one employee has many sessions)
- AttendanceSession → BreakRecord (one session has many breaks)
- Employee → Task (one employee can be assigned many tasks)
- Employee → Task (one employee can create many tasks)
- Task → Subtask (one task has many subtasks)

### Many-to-Many Relationships (Potential)
- Employee ↔ Screen Sharing Session (through requestingAdminId)
- Task ↔ Employee (through assigneeId and createdById)

## Validation Rules

### Employee
- Email must be unique and valid format
- Phone must be unique and valid format
- Role must be one of: admin, sales, developer
- Department, Team, and Shift must exist
- Emergency contact information is required

### Attendance Session
- Only one active session per employee per day
- Login time cannot be in the future
- Logout time must be after login time
- Break records cannot overlap

### Task
- Title is required (max 255 characters)
- Task type is required (max 100 characters)
- Due date is required and cannot be in the past
- Assignee must be an active employee
- Creator must be an active employee

### Screen Sharing Session
- Employee consent is mandatory
- Only one active session per employee
- Session duration must be logged
- Admin access must be tracked

## State Transitions

### Attendance Session States
1. **punched_in** → **on_break**: When employee starts break
2. **on_break** → **punched_in**: When employee ends break
3. **punched_in** → **punched_out**: When employee ends workday
4. **on_break** → **punched_out**: When employee forgets to end break

### Task Status States
1. **assigned** → **in_progress**: When employee starts working on task
2. **in_progress** → **completed**: When task is finished
3. **in_progress** → **cancelled**: When task is cancelled
4. **assigned** → **cancelled**: When task is cancelled before starting

### Screen Sharing Session States
1. **inactive** → **active**: When employee grants consent
2. **active** → **inactive**: When session ends (employee or admin)

## Performance Considerations

### Indexing Strategy
- Employee: email, phone, departmentId, teamId, shiftId, isActive
- AttendanceSession: employeeId, loginTime, lastKnownState
- Task: assigneeId, createdById, status, priority, dueDate
- Department: name
- Team: name, departmentId
- Shift: name

### Query Optimization
- Attendance queries filtered by date ranges
- Task queries optimized by status and assignee
- Employee searches by name or email
- Real-time timer updates by employeeId

### Data Retention
- Attendance sessions: 7 years (compliance requirement)
- Screen sharing sessions: 1 year (privacy consideration)
- Tasks: 5 years (business requirement)
- Audit logs: 7 years (compliance requirement)

## Security Considerations

### Data Encryption
- Personal information encrypted at rest
- Financial information encrypted with additional key rotation
- Screen sharing recordings encrypted with limited access

### Access Controls
- Role-based access to sensitive employee data
- Audit trail for all data access
- Consent logging for screen sharing sessions

### Privacy Compliance
- Data minimization principles applied
- Right to deletion implemented
- Consent management system