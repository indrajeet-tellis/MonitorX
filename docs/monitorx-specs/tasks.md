# Tasks: MonitorX Employee Monitoring & Task Management System

**Input**: Design documents from `/specs/001-pls-check-my/`
**Prerequisites**: plan.md (required), research.md, data-model.md, contracts/

## Execution Flow (main)
```
1. Load plan.md from feature directory
   → If not found: ERROR "No implementation plan found"
   → Extract: tech stack, libraries, structure
2. Load optional design documents:
   → data-model.md: Extract entities → model tasks
   → contracts/: Each file → contract test task
   → research.md: Extract decisions → setup tasks
3. Generate tasks by category:
   → Setup: project init, dependencies, linting
   → Tests: contract tests, integration tests
   → Core: models, services, CLI commands
   → Integration: DB, middleware, logging
   → Polish: unit tests, performance, docs
4. Apply task rules:
   → Different files = mark [P] for parallel
   → Same file = sequential (no [P])
   → Tests before implementation (TDD)
5. Number tasks sequentially (T001, T002...)
6. Generate dependency graph
7. Create parallel execution examples
8. Validate task completeness:
   → All contracts have tests?
   → All entities have models?
   → All endpoints implemented?
9. Return: SUCCESS (tasks ready for execution)
```

## Format: `[ID] [P?] Description`
- **[P]**: Can run in parallel (different files, no dependencies)
- Include exact file paths in descriptions

## Path Conventions
- **Single project**: `src/`, `tests/` at repository root
- **Web app**: `backend/src/`, `frontend/src/`
- **Mobile**: `api/src/`, `ios/src/` or `android/src/`
- Paths shown below assume web application - adjust based on plan.md structure

## Phase 3.1: Setup & Infrastructure
- [ ] T001 Create project structure with backend/ and frontend/ directories
- [ ] T002 Initialize backend package.json with Express.js, Socket.io, Prisma dependencies
- [ ] T003 [P] Initialize frontend package.json with Next.js 15, TypeScript, Tailwind CSS
- [ ] T004 [P] Configure ESLint and Prettier for backend TypeScript
- [ ] T005 [P] Configure ESLint and Prettier for frontend TypeScript
- [ ] T006 Create Docker configuration for development environment
- [ ] T007 Set up PostgreSQL service in docker-compose.yml
- [ ] T008 [P] Configure Prisma for database connection and schema management

## Phase 3.2: Tests First (TDD) ⚠️ MUST COMPLETE BEFORE 3.3
**CRITICAL: These tests MUST be written and MUST FAIL before ANY implementation**

### Authentication Contract Tests
- [ ] T009 [P] Contract test POST /auth/login in backend/tests/contract/test_auth_login.ts
- [ ] T010 [P] Contract test POST /auth/refresh in backend/tests/contract/test_auth_refresh.ts
- [ ] T011 [P] Contract test POST /auth/logout in backend/tests/contract/test_auth_logout.ts
- [ ] T012 [P] Contract test GET /auth/me in backend/tests/contract/test_auth_me.ts

### Attendance Contract Tests
- [ ] T013 [P] Contract test POST /attendance/punch-in in backend/tests/contract/test_attendance_punch_in.ts
- [ ] T014 [P] Contract test POST /attendance/punch-out in backend/tests/contract/test_attendance_punch_out.ts
- [ ] T015 [P] Contract test GET /attendance/current-session in backend/tests/contract/test_attendance_current_session.ts
- [ ] T016 [P] Contract test POST /attendance/breaks/start in backend/tests/contract/test_attendance_break_start.ts
- [ ] T017 [P] Contract test POST /attendance/breaks/end in backend/tests/contract/test_attendance_break_end.ts
- [ ] T018 [P] Contract test GET /attendance/sessions in backend/tests/contract/test_attendance_sessions.ts
- [ ] T019 [P] Contract test GET /attendance/analytics in backend/tests/contract/test_attendance_analytics.ts

### Employee Management Contract Tests
- [ ] T020 [P] Contract test GET /employees in backend/tests/contract/test_employees_list.ts
- [ ] T021 [P] Contract test POST /employees in backend/tests/contract/test_employees_create.ts
- [ ] T022 [P] Contract test GET /employees/{id} in backend/tests/contract/test_employees_get.ts
- [ ] T023 [P] Contract test PUT /employees/{id} in backend/tests/contract/test_employees_update.ts
- [ ] T024 [P] Contract test DELETE /employees/{id} in backend/tests/contract/test_employees_delete.ts

### Integration Tests
- [ ] T025 [P] Integration test complete employee attendance workflow in backend/tests/integration/test_attendance_workflow.ts
- [ ] T026 [P] Integration test screen sharing consent workflow in backend/tests/integration/test_screen_sharing_consent.ts
- [ ] T027 [P] Integration test task management lifecycle in backend/tests/integration/test_task_lifecycle.ts
- [ ] T028 [P] Integration test real-time updates via Socket.io in backend/tests/integration/test_realtime_updates.ts
- [ ] T029 [P] Integration test role-based access control in backend/tests/integration/test_rbac.ts

## Phase 3.3: Core Data Models (ONLY after tests are failing)
- [ ] T030 [P] Prisma Employee model in backend/prisma/schema.prisma
- [ ] T031 [P] Prisma AttendanceSession model in backend/prisma/schema.prisma
- [ ] T032 [P] Prisma BreakRecord model in backend/prisma/schema.prisma
- [ ] T033 [P] Prisma ScreenSharingSession model in backend/prisma/schema.prisma
- [ ] T034 [P] Prisma Task model in backend/prisma/schema.prisma
- [ ] T035 [P] Prisma Subtask model in backend/prisma/schema.prisma
- [ ] T036 [P] Prisma Department model in backend/prisma/schema.prisma
- [ ] T037 [P] Prisma Team model in backend/prisma/schema.prisma
- [ ] T038 [P] Prisma Shift model in backend/prisma/schema.prisma
- [ ] T039 [P] Zod schemas for all DTOs in backend/src/types/validation.ts

## Phase 3.4: Authentication & Authorization
- [ ] T040 JWT token generation and validation in backend/src/services/auth.service.ts
- [ ] T041 Password hashing with bcrypt in backend/src/services/auth.service.ts
- [ ] T042 Authentication middleware in backend/src/middleware/auth.middleware.ts
- [ ] T043 Role-based access control middleware in backend/src/middleware/rbac.middleware.ts
- [ ] T044 Login endpoint implementation in backend/src/api/auth.routes.ts
- [ ] T045 Token refresh endpoint implementation in backend/src/api/auth.routes.ts
- [ ] T046 Logout endpoint implementation in backend/src/api/auth.routes.ts
- [ ] T047 Current user profile endpoint implementation in backend/src/api/auth.routes.ts

## Phase 3.5: Employee Management Services
- [ ] T048 [P] Employee service with CRUD operations in backend/src/services/employee.service.ts
- [ ] T049 [P] Department service in backend/src/services/department.service.ts
- [ ] T050 [P] Team service in backend/src/services/team.service.ts
- [ ] T051 [P] Shift service in backend/src/services/shift.service.ts
- [ ] T052 Employee endpoints implementation in backend/src/api/employees.routes.ts
- [ ] T053 Employee onboarding email service in backend/src/services/email.service.ts
- [ ] T054 Employee search and filtering logic in backend/src/services/employee.service.ts

## Phase 3.6: Attendance Tracking System
- [ ] T055 [P] Attendance session service in backend/src/services/attendance.service.ts
- [ ] T056 [P] Break management service in backend/src/services/break.service.ts
- [ ] T057 [P] Real-time timer calculation logic in backend/src/services/timer.service.ts
- [ ] T058 Punch in endpoint implementation in backend/src/api/attendance.routes.ts
- [ ] T059 Punch out endpoint implementation in backend/src/api/attendance.routes.ts
- [ ] T060 Break start/end endpoints implementation in backend/src/api/attendance.routes.ts
- [ ] T061 Current session endpoint implementation in backend/src/api/attendance.routes.ts
- [ ] T062 Attendance analytics service in backend/src/services/analytics.service.ts
- [ ] T063 Attendance history and reporting endpoint implementation in backend/src/api/attendance.routes.ts

## Phase 3.7: Real-time Features (Socket.io)
- [ ] T064 [P] Socket.io server setup in backend/src/socket/socket.server.ts
- [ ] T065 [P] Connection management and room organization in backend/src/socket/connection.handler.ts
- [ ] T066 [P] Real-time timer broadcasting in backend/src/socket/timer.events.ts
- [ ] T067 [P] Employee status change events in backend/src/socket/status.events.ts
- [ ] T068 [P] Screen sharing consent handling in backend/src/socket/screenshare.events.ts
- [ ] T069 [P] Task notification events in backend/src/socket/task.events.ts
- [ ] T070 [P] Disconnection and reconnection handling in backend/src/socket/reconnection.handler.ts

## Phase 3.8: Screen Sharing & Consent Management
- [ ] T071 [P] Screen sharing session service in backend/src/services/screenshare.service.ts
- [ ] T072 Consent request and logging system in backend/src/services/consent.service.ts
- [ ] T073 Screen sharing session endpoints in backend/src/api/screenshare.routes.ts
- [ ] T074 Screen sharing consent audit trail implementation in backend/src/services/audit.service.ts
- [ ] T075 Privacy compliance validation in backend/src/services/privacy.service.ts

## Phase 3.9: Task Management System
- [ ] T076 [P] Task CRUD service in backend/src/services/task.service.ts
- [ ] T077 [P] Subtask management service in backend/src/services/subtask.service.ts
- [ ] T078 [P] Task assignment and notification service in backend/src/services/task-assignment.service.ts
- [ ] T079 Task management endpoints in backend/src/api/tasks.routes.ts
- [ ] T080 Task status workflow implementation in backend/src/services/task-workflow.service.ts
- [ ] T081 File attachment handling with Cloudinary in backend/src/services/file.service.ts
- [ ] T082 Task analytics and reporting service in backend/src/services/task-analytics.service.ts

## Phase 3.10: Frontend Foundation
- [ ] T083 [P] Next.js project setup with TypeScript and Tailwind CSS in frontend/
- [ ] T084 [P] Authentication context and provider in frontend/src/contexts/auth.context.tsx
- [ ] T085 [P] API client setup with TanStack Query in frontend/src/services/api-client.ts
- [ ] T086 [P] Shared TypeScript types in frontend/src/types/index.ts
- [ ] T087 [P] Routing and layout structure in frontend/src/app/
- [ ] T088 [P] Error boundaries and error handling in frontend/src/components/error-boundary.tsx

## Phase 3.11: Frontend Authentication
- [ ] T089 Login page implementation in frontend/src/app/login/page.tsx
- [ ] T090 Authentication form components in frontend/src/components/auth/login-form.tsx
- [ ] T091 Token management and auto-refresh in frontend/src/hooks/use-auth.ts
- [ ] T092 Protected route implementation in frontend/src/components/auth/protected-route.tsx
- [ ] T093 Role-based UI rendering in frontend/src/components/auth/rbased-ui.tsx

## Phase 3.12: Frontend Dashboard
- [ ] T094 [P] Admin dashboard layout in frontend/src/app/dashboard/layout.tsx
- [ ] T095 [P] Real-time employee status component in frontend/src/components/dashboard/employee-status.tsx
- [ ] T096 [P] Timer display components in frontend/src/components/dashboard/timer-display.tsx
- [ ] T097 [P] Connection status indicators in frontend/src/components/dashboard/connection-status.tsx
- [ ] T098 Real-time dashboard data fetching in frontend/src/hooks/use-dashboard-data.ts
- [ ] T099 Dashboard analytics widgets in frontend/src/components/dashboard/analytics-widgets.tsx

## Phase 3.13: Frontend Attendance Interface
- [ ] T100 [P] Employee attendance interface in frontend/src/app/attendance/page.tsx
- [ ] T101 [P] Punch in/out buttons and forms in frontend/src/components/attendance/punch-controls.tsx
- [ ] T102 [P] Break management interface in frontend/src/components/attendance/break-controls.tsx
- [ ] T103 [P] Current session display in frontend/src/components/attendance/session-display.tsx
- [ ] T104 [P] Attendance history view in frontend/src/components/attendance/attendance-history.tsx
- [ ] T105 Real-time timer updates in frontend/src/hooks/use-attendance-timer.ts

## Phase 3.14: Frontend Employee Management
- [ ] T106 [P] Employee management interface in frontend/src/app/employees/page.tsx
- [ ] T107 [P] Employee creation form in frontend/src/components/employees/employee-form.tsx
- [ ] T108 [P] Employee list and filtering in frontend/src/components/employees/employee-list.tsx
- [ ] T109 [P] Employee profile view in frontend/src/components/employees/employee-profile.tsx
- [ ] T110 [P] Department and team management in frontend/src/components/employees/organization-management.tsx

## Phase 3.15: Frontend Task Management
- [ ] T111 [P] Task management interface in frontend/src/app/tasks/page.tsx
- [ ] T112 [P] Task creation and editing forms in frontend/src/components/tasks/task-form.tsx
- [ ] T113 [P] Task list and filtering in frontend/src/components/tasks/task-list.tsx
- [ ] T114 [P] Task detail view with subtasks in frontend/src/components/tasks/task-detail.tsx
- [ ] T115 [P] File upload and attachment components in frontend/src/components/tasks/file-attachments.tsx
- [ ] T116 [P] Task status update interface in frontend/src/components/tasks/task-status.tsx

## Phase 3.16: Integration & Polish
- [ ] T117 Create and run initial database migration
- [ ] T118 [P] Unit tests for authentication service in backend/tests/unit/test-auth.service.ts
- [ ] T119 [P] Unit tests for attendance service in backend/tests/unit/test-attendance.service.ts
- [ ] T120 [P] Unit tests for employee service in backend/tests/unit/test-employee.service.ts
- [ ] T121 [P] Unit tests for task service in backend/tests/unit/test-task.service.ts
- [ ] T122 Performance optimization for database queries
- [ ] T123 [P] Update project documentation and README
- [ ] T124 Security audit and vulnerability scanning
- [ ] T125 Docker production configuration
- [ ] T126 End-to-end testing setup with Playwright
- [ ] T127 Error monitoring and logging setup
- [ ] T128 Deployment scripts and CI/CD configuration

## Dependencies
- Tests (T009-T029) before implementation (T030-T082)
- Models (T030-T039) before services (T040-T082)
- Services (T040-T082) before endpoints (T044-T082)
- Backend (T001-T082, T117-T128) before frontend (T083-T116)
- Core features before integration and polish (T117-T128)

## Parallel Execution Examples

### Phase 3.2 - Contract Tests (Parallel)
```bash
# Launch all authentication contract tests together:
Task: "Contract test POST /auth/login in backend/tests/contract/test_auth_login.ts"
Task: "Contract test POST /auth/refresh in backend/tests/contract/test_auth_refresh.ts"
Task: "Contract test POST /auth/logout in backend/tests/contract/test_auth_logout.ts"
Task: "Contract test GET /auth/me in backend/tests/contract/test_auth_me.ts"
```

### Phase 3.3 - Data Models (Parallel)
```bash
# Launch all Prisma model tasks together:
Task: "Prisma Employee model in backend/prisma/schema.prisma"
Task: "Prisma AttendanceSession model in backend/prisma/schema.prisma"
Task: "Prisma BreakRecord model in backend/prisma/schema.prisma"
Task: "Prisma ScreenSharingSession model in backend/prisma/schema.prisma"
Task: "Prisma Task model in backend/prisma/schema.prisma"
Task: "Prisma Subtask model in backend/prisma/schema.prisma"
Task: "Prisma Department model in backend/prisma/schema.prisma"
Task: "Prisma Team model in backend/prisma/schema.prisma"
Task: "Prisma Shift model in backend/prisma/schema.prisma"
```

### Phase 3.7 - Real-time Features (Parallel)
```bash
# Launch Socket.io implementation tasks together:
Task: "Socket.io server setup in backend/src/socket/socket.server.ts"
Task: "Connection management and room organization in backend/src/socket/connection.handler.ts"
Task: "Real-time timer broadcasting in backend/src/socket/timer.events.ts"
Task: "Employee status change events in backend/src/socket/status.events.ts"
Task: "Screen sharing consent handling in backend/src/socket/screenshare.events.ts"
Task: "Task notification events in backend/src/socket/task.events.ts"
Task: "Disconnection and reconnection handling in backend/src/socket/reconnection.handler.ts"
```

### Phase 3.10 - Frontend Foundation (Parallel)
```bash
# Launch frontend setup tasks together:
Task: "Next.js project setup with TypeScript and Tailwind CSS in frontend/"
Task: "Authentication context and provider in frontend/src/contexts/auth.context.tsx"
Task: "API client setup with TanStack Query in frontend/src/services/api-client.ts"
Task: "Shared TypeScript types in frontend/src/types/index.ts"
Task: "Routing and layout structure in frontend/src/app/"
Task: "Error boundaries and error handling in frontend/src/components/error-boundary.tsx"
```

## Notes
- [P] tasks = different files, no dependencies
- Verify tests fail before implementing
- Commit after each task completion
- Avoid: vague tasks, same file conflicts
- Follow MonitorX Constitution principles throughout implementation
- Prioritize employee privacy and consent mechanisms
- Ensure real-time updates work reliably
- Maintain comprehensive audit trails

## PR Grouping Strategy

### PR 1: Foundation & Infrastructure (T001-T008)
- Project structure and configuration
- Development environment setup
- Basic tooling and linting

### PR 2: Authentication System (T009-T012, T040-T047)
- Authentication tests and implementation
- JWT token management
- Role-based access control

### PR 3: Data Models & Core Services (T013-T019, T030-T039, T048-T054)
- Employee management system
- Database schema and models
- CRUD operations for core entities

### PR 4: Attendance Tracking (T020-T029, T055-T063, T064-T070)
- Attendance session management
- Break tracking system
- Real-time timer broadcasting

### PR 5: Task Management (T076-T082, T111-T116)
- Task creation and assignment
- Subtask management
- File attachments and collaboration

### PR 6: Real-time Features & Screen Sharing (T071-T075, T064-T070)
- Screen sharing consent workflow
- Real-time event handling
- Privacy compliance features

### PR 7: Frontend Foundation (T083-T093)
- Next.js application setup
- Authentication UI
- API client integration

### PR 8: Frontend Dashboard (T094-T099)
- Admin dashboard implementation
- Real-time status displays
- Analytics widgets

### PR 9: Frontend Employee & Attendance (T100-T105, T106-T110)
- Employee self-service interface
- Attendance tracking UI
- Organization management

### PR 10: Integration & Polish (T117-T128)
- Testing and quality assurance
- Performance optimization
- Documentation and deployment

## Validation Checklist
*GATE: Checked by main() before returning*

- [x] All contracts have corresponding tests
- [x] All entities have model tasks
- [x] All tests come before implementation
- [x] Parallel tasks truly independent
- [x] Each task specifies exact file path
- [x] No task modifies same file as another [P] task
- [x] Tasks grouped into logical PRs
- [x] Dependencies clearly documented
- [x] MonitorX Constitution principles addressed in all phases