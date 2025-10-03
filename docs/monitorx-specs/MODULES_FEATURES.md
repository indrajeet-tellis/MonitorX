# Core Modules - Detailed Features Documentation

## 1. Attendance & Time Tracking System

### 1.1 Session Management

#### Punch In/Out System
- **Punch In**: Employees can clock in at the start of their workday
  - Creates a new session record with login timestamp
  - Validates one session per day (prevents multiple punch-ins)
  - Sets initial state to "punched_in"
  - Returns session ID for subsequent operations
  
- **Punch Out**: Employees can clock out at the end of their workday
  - Records logout timestamp
  - Updates session state to "punched_out"
  - Prevents punch-out without valid session
  - Calculates total work duration

#### Session Tracking
- **Session Records**: Each session contains:
  - Session ID (auto-generated)
  - Agent/Employee ID
  - Login time (with timezone)
  - Logout time (with timezone)
  - Break records (stored as JSON array)
  - Last known state (punched_in, on_break, punched_out)
  - Creation timestamp

- **Session History**: 
  - View complete session history per employee
  - Sessions ordered by most recent first
  - Filter sessions by date range
  - Access break details within each session

### 1.2 Break Management

#### Manual Break Control
- **Take Break**: Employees can manually start a break
  - Records break start timestamp
  - Updates session state to "on_break"
  - Stores break in session's breaks array
  - Supports multiple breaks per session
  - Optional break type classification (lunch, coffee, other)

- **End Break**: Resume work after break
  - Records break end timestamp
  - Calculates break duration
  - Updates session state back to "punched_in"
  - Updates the last break record in session

#### Automatic Break System
- **Auto Break on Disconnect**: System automatically starts break when:
  - Employee was actively sharing screen
  - Employee disconnects unexpectedly
  - Session is still active (not punched out)
  - Prevents work time inflation during disconnections

#### Break Tracking Features
- Break types: Lunch, Coffee, Other
- Individual break start/end timestamps
- Total break time calculation per session
- Break history stored in session record
- Real-time break status updates

### 1.3 Screen Sharing & Monitoring

#### Screen Sharing Status
- **Start Sharing**: Employee initiates screen sharing
  - Registers employee in active sharing list
  - Notifies all connected administrators
  - Enables admin monitoring capabilities
  - Tracks sharing session duration

- **Stop Sharing**: Employee ends screen sharing
  - Removes from active sharing list
  - Notifies administrators
  - Maintains session continuity

#### Admin Monitoring Features
- **Real-time Agent List**:
  - View all online employees
  - See which employees are sharing screens
  - Access employee timer information
  - Monitor connection status

- **Agent Screen Request**:
  - Admins can request specific agent's screen
  - Requires agent to be actively sharing
  - Real-time screen stream delivery
  - Screen sharing permission management

### 1.4 Timer System

#### Work Timer
- **Automatic Time Tracking**:
  - Tracks active work time from punch-in
  - Pauses during breaks
  - Resumes after break ends
  - Real-time timer updates to administrators

- **Timer States**:
  - Active: Currently tracking work time
  - On Break: Timer paused, tracking break time
  - Inactive: Session ended or not started

#### Real-time Timer Broadcasts
- **Agent Timer Updates**: Broadcast to all admins every update
  - Total work time
  - Total break time
  - Current state (working/on break)
  - Timer active status
  - Last update timestamp

- **Timer State Changes**:
  - Immediate broadcast on state transitions
  - Break start/end notifications
  - Work resume notifications
  - Timer pause/resume events

### 1.5 Reconnection Management

#### Disconnect Handling
- **5-Minute Grace Period**:
  - Tracks disconnection timestamp
  - Stores last known state
  - Preserves timer data
  - Tracks if agent was sharing screen

- **Reconnection Detection**:
  - Identifies reconnection within 5 minutes
  - Sends "re-connected: true" event
  - Allows session recovery
  - Prevents duplicate break creation

- **Late Reconnection**:
  - Detects reconnection after 5 minutes
  - Sends "re-connected: false" event
  - May require new punch-in
  - Clears disconnection tracking data

### 1.6 Attendance Data & Analytics

#### Session Retrieval
- **Get Agent Sessions**:
  - Fetch all sessions for specific employee
  - Ordered by most recent first
  - Includes break details
  - Includes login/logout times

- **Get Agent Attendance**:
  - Comprehensive attendance data
  - Session records
  - Idle time records
  - Screenshot records
  - Working app records
  - Parallel data fetching for performance

#### Attendance Metrics
- Total work hours per session
- Total break time per session
- Session count per day/week/month
- Punctuality tracking
- Average daily work hours
- Break frequency analysis

---

## 2. Team & Department Management

### 2.1 Department Management

#### Department Structure
- **Department Entity**:
  - Unique department ID (auto-generated)
  - Department name
  - Creation timestamp
  - Last update timestamp

#### Department Operations
- Create new departments
- Update department information
- View department list
- Track department members
- Department-based filtering

### 2.2 Team Management

#### Team Structure
- **Team Entity**:
  - Unique team ID (auto-generated)
  - Team name
  - Creation timestamp
  - Last update timestamp

#### Team Operations
- Create new teams
- Update team information
- View team list
- Assign employees to teams
- Team-based task assignment
- Team performance tracking

### 2.3 Shift Management

#### Shift Structure
- **Shift Entity**:
  - Unique shift ID (auto-generated)
  - Shift name (Morning, Evening, Night, etc.)
  - Creation timestamp
  - Last update timestamp

#### Shift Operations
- Create multiple shift types
- Assign shifts to employees
- View shift schedules
- Shift-based reporting
- Shift rotation support

### 2.4 Employee (Agent) Management

#### Employee Profile
- **Personal Information**:
  - Employee ID (unique identifier)
  - First name and last name
  - Email address (unique)
  - Phone number (unique)
  - Date of birth
  - Physical address
  - Profile image/avatar

- **Family Information**:
  - Father's name and occupation
  - Mother's name and occupation
  - Emergency contact name
  - Emergency contact number
  - Emergency contact relation

- **Professional Information**:
  - Role (admin, sales, developer)
  - Department assignment
  - Team assignment
  - Shift assignment
  - Joining date
  - Highest qualification
  - Probation status
  - Active/Inactive status
  - Probation agreement signed status

- **Financial Information**:
  - Bank name
  - Bank account number
  - Bank IFSC code
  - Account holder name
  - UPI ID
  - QR code for payments

#### Employee Operations
- **Create Employee**:
  - Auto-generate employee ID
  - Hash password for security
  - Send onboarding email with credentials
  - Assign to department, team, and shift
  - Set role and permissions

- **Update Employee**:
  - Modify personal information
  - Update department/team/shift
  - Change role and permissions
  - Update profile image
  - Modify financial details

- **Employee Listing**:
  - View all active employees
  - Filter by role (admin, sales, developer)
  - Filter by department
  - Filter by team
  - Search by name or email
  - Get employee by ID

- **Specialized Listings**:
  - Get all developers
  - Get all sales agents
  - Get all administrators
  - Filter by active status

### 2.5 User Roles & Permissions

#### Role Types
- **Admin**: Full system access
  - Manage all employees
  - View all attendance data
  - Monitor all agents
  - Access all reports
  - Manage departments and teams

- **Sales**: Lead management and sales
  - Access assigned leads
  - Log call activities
  - Update lead status
  - View personal attendance
  - Access team chat

- **Developer**: Development tasks
  - Access development tasks
  - Track time on projects
  - Submit work updates
  - View personal attendance
  - Collaborate with team

#### Role-Based Access
- Role-based route protection
- Feature access control
- Data visibility restrictions
- Operation permissions
- Report access levels

### 2.6 Onboarding System

#### Email Notifications
- **Welcome Email**: Sent to new employees
  - Login credentials
  - Platform access link
  - Security guidelines
  - Password change instructions
  - Support contact information

- **Email Template**: Professional HTML format
  - Company branding
  - Formatted credentials
  - Security warnings
  - Call-to-action buttons
  - Contact information

---

## 3. Task Management System

### 3.1 Task Structure

#### Task Entity
- **Basic Information**:
  - Task ID (auto-generated)
  - Title (required, max 255 characters)
  - Description (optional, text)
  - Task type (required, max 100 characters)
  
- **Task Classification**:
  - Status: assigned, in_progress, completed, cancelled
  - Priority: low, medium, high, urgent
  - Due date (required timestamp)

- **Assignment**:
  - Assignee (required, employee identifier)
  - Created by (task creator identifier)

- **Additional Features**:
  - Subtasks (array of checkbox items)
  - Images (array of image URLs)
  - Creation timestamp
  - Last update timestamp

### 3.2 Task Operations

#### Create Task
- **Input Validation**:
  - Required fields: title, taskType, assignee, dueDate
  - Optional fields: description, status, priority
  - Default status: "assigned"
  - Default priority: "medium"

- **Image Upload Support**:
  - Multiple image attachments
  - Cloudinary integration
  - Image URL storage
  - Pre-uploaded URL support
  - Direct file upload support
  - Automatic image optimization (800x800 max)

- **Subtask Management**:
  - Array of subtask items
  - Checkbox-style subtasks
  - JSON string storage
  - Nested task structure

#### Update Task
- **Editable Fields**:
  - Title, description
  - Status, priority
  - Due date
  - Assignee
  - Subtasks
  - Images

- **Update Process**:
  - Validation of required fields
  - Image upload handling
  - Subtask processing
  - Timestamp update
  - Return updated task

#### Delete Task
- **Deletion Features**:
  - Soft delete support
  - Hard delete capability
  - Cascade delete options
  - Deletion confirmation
  - Audit trail

#### Retrieve Tasks
- **List All Tasks**:
  - Paginated results
  - Sorted by creation date
  - Include all task details
  - Image URLs included
  - Subtask data parsed

- **Get Task by ID**:
  - Fetch specific task
  - Full task details
  - Related subtasks
  - Attached images
  - Assignment information

- **Filter Tasks**:
  - By status (assigned, in_progress, completed, cancelled)
  - By priority (low, medium, high, urgent)
  - By assignee
  - By creator
  - By due date range
  - By task type

### 3.3 Subtask Management

#### Subtask Structure
- Subtask text/title
- Completion status (checkbox)
- Order/sequence
- Parent task reference

#### Subtask Operations
- Add subtasks to task
- Update subtask status
- Remove subtasks
- Reorder subtasks
- Track completion percentage

### 3.4 Task Assignment & Collaboration

#### Assignment Features
- **Assign to Employee**:
  - Assign by employee ID
  - Team-based assignment
  - Multi-person assignment support
  - Reassignment capability

- **Task Notifications**:
  - Assignment notifications
  - Due date reminders
  - Status change alerts
  - Comment notifications

#### Collaboration
- Task comments/discussion
- File attachments
- Activity history
- Change tracking
- Collaboration notifications

### 3.5 Task Status Workflow

#### Status Progression
1. **Assigned**: Task created and assigned
   - Initial state
   - Awaiting acceptance
   - Visible to assignee

2. **In Progress**: Active work on task
   - Work started
   - Progress tracking
   - Time logging active

3. **Completed**: Task finished
   - Work completed
   - Pending verification
   - Marked by assignee

4. **Cancelled**: Task cancelled
   - Reason required
   - Can be reopened
   - Audit logged

### 3.6 Priority Management

#### Priority Levels
- **Low**: Non-urgent tasks
  - Flexible deadlines
  - Background work
  - Nice-to-have features

- **Medium**: Standard priority (default)
  - Regular workflow tasks
  - Scheduled work
  - Normal deadlines

- **High**: Important tasks
  - Critical features
  - Important deadlines
  - Business priorities

- **Urgent**: Critical tasks
  - Immediate attention
  - Blocking issues
  - Emergency fixes
  - Top priority handling

### 3.7 Task Analytics & Reporting

#### Task Metrics
- Total tasks by status
- Completion rate
- Average completion time
- Overdue tasks count
- Tasks per employee
- Priority distribution

#### Performance Tracking
- Employee task completion rate
- Average task duration
- On-time delivery rate
- Task backlog size
- Productivity metrics

### 3.8 File & Image Management

#### Cloudinary Integration
- **Image Upload**:
  - Multiple image support
  - Automatic optimization
  - Size constraints (800x800)
  - Folder organization (task-images)
  - Secure URL generation

- **Storage**:
  - Cloud-based storage
  - CDN delivery
  - URL-based access
  - Array storage in database

#### Image Operations
- Upload multiple images
- Remove images
- Replace images
- View full-size images
- Thumbnail generation

---

## Integration Features

### Real-time Updates (Socket.io)
- Task assignment notifications
- Status change broadcasts
- Timer updates
- Screen sharing status
- Agent online/offline events
- Message delivery
- Break notifications

### API Endpoints
- RESTful API design
- JSON request/response
- Error handling
- Input validation
- Authentication required
- Role-based access

### Database Architecture
- PostgreSQL database
- Prisma ORM
- Relational data structure
- Foreign key constraints
- Cascade delete rules
- Timestamp tracking
- Transaction support

### Security Features
- Password hashing (bcrypt)
- Session management
- Role-based access control
- Input sanitization
- SQL injection prevention
- XSS protection
- CORS configuration

## Recommended Technology Stack

### Frontend
- **Next.js 15 (TypeScript)**: App Router, Server Actions, and edge-ready rendering support responsive, AI-assisted workflows.
- **Tailwind CSS + shadcn/ui**: Rapidly build consistent, accessible interfaces with composable design tokens and component primitives.
- **TanStack Query / Table**: Manage real-time agent data, optimistic updates, and complex tabular insights without manual cache plumbing.
- **Zod**: Share schema-driven validation between client and server for AI-generated form submissions.

### Backend
- **Express.js (TypeScript)**: Lightweight API layer for attendance, task, and monitoring services with Socket.io integration.
- **Prisma ORM with PostgreSQL**: Type-safe data layer, relation tooling, and migration workflows tuned for the system's relational models.
- **Zod-powered DTOs**: Guarantee runtime validation of AI-authored payloads before persisting or acting on them.

### Infrastructure & Dev Experience
- **Docker & Docker Compose**: Orchestrate Next.js, Express, and PostgreSQL services in isolated containers for local and CI parity.
- **PostgreSQL (Dockerized)**: Durable transactional store with extensions (PGVector optional) for AI agent telemetry and embeddings.
- **Background Workers / Message Queue (optional)**: Plug in workflows (e.g., BullMQ) for AI agent task automation and monitoring summarization.

### AI Agent Enablement
- Shared TypeScript models across front/back powered by Zod and Prisma accelerate agent-generated code correctness.
- TanStack Query hooks expose structured endpoints for autonomous agents to reason about task state and workforce metrics.
- Dockerized environments let AI agents spin up repeatable sandboxes to run integration and monitoring routines safely.

### Engineering Practices
- **TypeScript Everywhere**: Enforce a single TypeScript codebase across frontend, backend, shared libraries, and infrastructure scripts for static safety and AI agent clarity.
- **Test-Driven Development (TDD)**: Require red-green-refactor workflows with automated unit, integration, and end-to-end suites to preserve module reliability.
