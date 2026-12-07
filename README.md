# Peopledesk — Employee Management System

Peopledesk is a responsive React employee workspace backed by a NestJS API and PostgreSQL. It provides HR employee records, onboarding and probation workflows, termination records, Admin-managed workspace accounts, JWT authentication, server-side role checks, validation, consistent API errors, and lifecycle audit records.

## Requirements

- Node.js 20 or newer and npm
- PostgreSQL 14 or newer

## Local setup

1. Create a PostgreSQL database named `peopledesk` (or configure another URL).
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and a unique `JWT_SECRET` of at least 24 characters. For a first Admin account, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to a unique password of at least 10 characters.
3. Install dependencies from the repository root with `npm install`.
4. Provision the first Admin account once with `npm run seed --workspace backend`.
5. Start the API and frontend in separate terminals with `npm run start:dev --workspace backend` and `npm run dev --workspace frontend` (from `frontend`, run `npm run dev`; from `backend`, run `npm run start:dev`). The frontend's Vite proxy forwards `/api` requests to `http://localhost:3001`.

The API listens on port 3001 by default. The frontend is served by Vite on port 5173. To point the React app at another API, set `VITE_API_URL` in the frontend environment (for example `http://localhost:3001/api`). Set `PORT` and `FRONTEND_ORIGIN` for API deployment. PostgreSQL schema synchronization runs automatically outside production; production deployments should provision schema migrations explicitly and keep synchronization disabled.

## Roles and lifecycle

- **Admin** can list, create, update, disable and remove workspace accounts, and view audit entries. User creation sets an initial password directly; the application does not send invitations or email.
- **HR** can create, edit, search, filter and delete employee records; complete onboarding; decide probation outcomes; and complete terminations. Admin is not authorized to perform HR actions.
- Completing onboarding sets probation status and a review date three calendar months after onboarding is completed. HR can confirm an employee or select a later review date to extend probation.
- Termination changes the employee status to `Terminated` but preserves the employee in the directory. Employee deletion remains a separate permanent action.
- Lifecycle operations are recorded with actor, action, subject and timestamp. Admins can read them through `GET /api/audit`.

## API overview

- `POST /api/auth/login`, `GET /api/auth/me`
- `GET|POST /api/employees`, `GET|PATCH|DELETE /api/employees/:id`
- `POST /api/employees/:id/onboarding`, `PATCH /api/employees/:id/probation`
- `GET|POST /api/terminations`
- `GET|POST /api/users`, `PATCH|DELETE /api/users/:id` (Admin only)
- `GET /api/audit` (Admin only)

Requests and responses use JSON. Authenticated requests send `Authorization: Bearer <accessToken>`. Validation errors use a consistent JSON shape containing `statusCode`, `message`, `path` and `timestamp`.

## Checks

Install dependencies from the repository root with `npm install`. Run the automated suite with `npm test`; it covers lifecycle rules, access control, and the Admin audit experience. Run `npm run typecheck` and `npm run build` for workspace type checks and production builds.
