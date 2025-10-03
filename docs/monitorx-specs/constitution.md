<!-- Sync Impact Report -->
<!-- Version change: None → 1.0.0 (initial constitution) -->
<!-- Modified principles: None (initial creation) -->
<!-- Added sections: All sections (initial creation) -->
<!-- Removed sections: None -->
<!-- Templates updated: ✅ plan-template.md, ✅ tasks-template.md -->
<!-- Follow-up TODOs: None -->

# MonitorX Constitution

## Core Principles

### I. Employee Privacy & Compliance First
All monitoring features MUST prioritize employee privacy and comply with labor regulations. Screen sharing requires explicit employee consent, data collection must be transparent, and all monitoring activities must be clearly documented and communicated to employees. Access logs must be maintained for audit purposes.

### II. Real-time Synchronous Architecture
All time tracking, monitoring, and attendance features MUST operate in real-time using Socket.io. Timer updates, screen sharing status, break notifications, and agent state changes MUST be immediately broadcast to relevant administrators. No delayed or batched updates are permitted for core monitoring features.

### III. Test-Driven Development (NON-NEGOTIABLE)
TDD is mandatory for all features. Tests MUST be written and MUST fail before implementation. Red-Green-Refactor cycle MUST be strictly enforced. All features MUST include comprehensive unit tests, integration tests, and end-to-end validation before deployment.

### IV. Type Safety & Schema Validation
TypeScript MUST be used across the entire codebase. All data transfer objects MUST use Zod for runtime validation. Database models MUST be type-safe through Prisma. No implicit any types or unvalidated data structures are permitted in the system.

### V. Observability & Audit Trail
All user actions, system events, and monitoring activities MUST be logged with structured logging. Comprehensive audit trails MUST be maintained for attendance records, task assignments, and administrative actions. Performance metrics MUST be tracked and alerting configured for critical system health indicators.

## Technology Standards

### Required Technology Stack
- **Frontend**: Next.js 15 with TypeScript, App Router, and Server Actions
- **Backend**: Express.js with TypeScript and Socket.io for real-time features
- **Database**: PostgreSQL with Prisma ORM
- **Validation**: Zod schemas for all DTOs and API contracts
- **Deployment**: Docker and Docker Compose for container orchestration
- **File Storage**: Cloudinary for image and file attachments

### Architectural Patterns
- **Real-time Communication**: Socket.io for all live updates and notifications
- **API Design**: RESTful endpoints with JSON request/response format
- **State Management**: Server-side state with TanStack Query for client caching
- **Security**: Role-based access control, password hashing with bcrypt, and input sanitization

## Development Workflow

### Feature Development Process
1. **Specification**: Clear user stories and acceptance criteria MUST be defined
2. **Planning**: Technical approach and architecture MUST be documented
3. **Testing**: All tests MUST be written and MUST fail before implementation
4. **Implementation**: Features MUST be developed to make tests pass
5. **Validation**: End-to-end testing and performance verification MUST pass

### Code Quality Standards
- **TypeScript**: Strict mode enabled, no implicit any types
- **Testing**: Minimum 80% code coverage required for all modules
- **Documentation**: All public APIs MUST have comprehensive JSDoc comments
- **Linting**: ESLint and Prettier MUST be configured and enforced
- **Security**: OWASP Top 10 vulnerabilities MUST be addressed in all code

### Deployment Requirements
- **Containers**: All services MUST run in Docker containers
- **Environment**: Development, staging, and production environments MUST be separate
- **Monitoring**: Application performance monitoring and error tracking MUST be configured
- **Backups**: Automated database backups with retention policies MUST be implemented

## Governance

### Amendment Process
- Constitution amendments require documentation, team approval, and migration planning
- All changes MUST be backward compatible or include clear migration paths
- Version numbers MUST follow semantic versioning (MAJOR.MINOR.PATCH)
- All team members MUST be notified of constitutional changes

### Compliance Requirements
- All PRs and code reviews MUST verify constitutional compliance
- Complexity MUST be justified and documented
- Security and privacy considerations MUST be addressed in all features
- Performance and scalability MUST be considered in architectural decisions

### Enforcement
- Constitution supersedes all other development practices and guidelines
- Deviations from constitutional principles require explicit justification and team approval
- Regular compliance reviews MUST be conducted to ensure ongoing adherence
- Use `/memory/constitution.md` for runtime development guidance

**Version**: 1.0.0 | **Ratified**: 2025-10-03 | **Last Amended**: 2025-10-03