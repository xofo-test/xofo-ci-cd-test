import { ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../backend/src/entities', () => ({ Employee: class Employee {}, WorkspaceUser: class WorkspaceUser {}, AuditLog: class AuditLog {} }));
import { EmployeesController, RoleGuard, TerminationsController } from '../backend/src/api';

const hr = { id: 'hr-1', email: 'hr@example.test', role: 'HR' as const };
const employeeRecord = (changes: Record<string, unknown> = {}) => ({
  id: 'employee-1', firstName: 'Maya', lastName: 'Chen', email: 'maya@example.test',
  department: 'Design', jobTitle: 'Designer', status: 'Onboarding', joiningDate: null,
  probationStartDate: null, probationEndDate: null, onboardingDetails: null,
  terminationDate: null, terminationType: null, terminationReason: null, ...changes,
});

function employeeRepo(employee: any) {
  return {
    findOneBy: vi.fn().mockResolvedValue(employee),
    save: vi.fn(async (record) => record),
  };
}

beforeEach(() => vi.useRealTimers());

describe('employee lifecycle', () => {
  it('moves an existing employee into probation and calculates three calendar months from completion', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-01-31T12:00:00Z'));
    const employee = employeeRecord();
    const employees = employeeRepo(employee);
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const controller = new EmployeesController(employees as never, audit as never);

    const result = await controller.onboard('employee-1', {
      joiningDate: '2025-02-03', department: 'Design', jobTitle: 'Senior designer',
      previousEmployer: 'Studio', streetAddress: '1 Main Street',
    }, { user: hr } as never);

    expect(result.status).toBe('Probation');
    expect(result.probationStartDate).toBe('2025-01-31');
    expect(result.probationEndDate).toBe('2025-04-30');
    expect(result.joiningDate).toBe('2025-02-03');
    expect(result.onboardingDetails).toMatchObject({ previousEmployer: 'Studio', streetAddress: '1 Main Street' });
    expect(audit.record).toHaveBeenCalledWith(hr, 'employee.onboarding_completed', 'employee-1', expect.any(Object));
  });

  it('does not allow terminated employee onboarding', async () => {
    const employees = employeeRepo(employeeRecord({ status: 'Terminated' }));
    const controller = new EmployeesController(employees as never, { record: vi.fn() } as never);
    await expect(controller.onboard('employee-1', {
      joiningDate: '2025-02-03', department: 'Design', jobTitle: 'Designer',
    }, { user: hr } as never)).rejects.toThrow('A terminated employee cannot be onboarded.');
    expect(employees.save).not.toHaveBeenCalled();
  });

  it('requires an extended review date later than the current one and records a valid extension', async () => {
    const employee = employeeRecord({ status: 'Probation', probationEndDate: '2025-04-30' });
    const employees = employeeRepo(employee);
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const controller = new EmployeesController(employees as never, audit as never);

    await expect(controller.probation('employee-1', { decision: 'extend', reviewDate: '2025-04-30' }, { user: hr } as never))
      .rejects.toThrow('Choose a revised review date later than the current review date.');
    expect(employees.save).not.toHaveBeenCalled();

    const result = await controller.probation('employee-1', { decision: 'extend', reviewDate: '2025-05-15' }, { user: hr } as never);
    expect(result.probationEndDate).toBe('2025-05-15');
    expect(audit.record).toHaveBeenCalledWith(hr, 'probation.extended', 'employee-1', { reviewDate: '2025-05-15' });
  });

  it('confirms probation and marks the employee active', async () => {
    const employees = employeeRepo(employeeRecord({ status: 'Probation', probationEndDate: '2025-04-30' }));
    const controller = new EmployeesController(employees as never, { record: vi.fn().mockResolvedValue(undefined) } as never);
    const result = await controller.probation('employee-1', { decision: 'confirm' }, { user: hr } as never);
    expect(result.status).toBe('Active');
    expect(result.probationEndDate).toBeNull();
  });

  it('records termination, while rejecting dates before joining and repeated termination', async () => {
    const employee = employeeRecord({ status: 'Active', joiningDate: '2025-02-01' });
    const employees = employeeRepo(employee);
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const controller = new TerminationsController(employees as never, audit as never);
    const request = { employeeId: 'employee-1', terminationDate: '2025-03-01', terminationType: 'Voluntary resignation', reason: 'Moving on' };

    await expect(controller.create({ ...request, terminationDate: '2025-01-31' }, { user: hr } as never))
      .rejects.toThrow('Termination date cannot be before the joining date.');
    expect(employees.save).not.toHaveBeenCalled();

    const result = await controller.create(request, { user: hr } as never);
    expect(result.status).toBe('Terminated');
    expect(result.terminationReason).toBe('Moving on');
    expect(audit.record).toHaveBeenCalledWith(hr, 'employee.terminated', 'employee-1', expect.any(Object));

    employee.status = 'Terminated';
    await expect(controller.create(request, { user: hr } as never)).rejects.toThrow('This employee is already terminated.');
  });

  it('rejects employee lifecycle actions for non-HR roles', () => {
    const guard = new RoleGuard({ getAllAndOverride: () => ['HR'] } as never);
    const context = {
      getHandler: () => ({}), getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => ({ user: { role: 'Admin' } }) }),
    } as never;
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
