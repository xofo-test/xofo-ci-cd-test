// @vitest-environment jsdom
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../frontend/src/App';

const admin = { id: 'admin-1', email: 'admin@example.test', role: 'Admin', active: true };
const auditEntries = [
  { id: '1', actorEmail: 'hr@example.test', action: 'employee.onboarding_completed', subjectId: 'a4123456-1234-1234-1234-123456789abc', createdAt: '2025-04-07T16:08:00Z' },
  { id: '2', actorEmail: 'hr@example.test', action: 'probation.extended', subjectId: 'b9876543-1234-1234-1234-123456789abc', createdAt: '2025-04-08T11:16:00Z' },
  { id: '3', actorEmail: 'admin@example.test', action: 'user.created', subjectId: 'user-12345678', createdAt: '2025-04-08T14:42:00Z' },
];

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Admin audit history', () => {
  it('loads persisted activity for Admins and filters by category', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path.endsWith('/auth/login')) return json({ accessToken: 'session-token', user: admin });
      if (path.endsWith('/auth/me')) return json(admin);
      if (path.endsWith('/users')) return json([admin]);
      if (path.endsWith('/audit')) return json(auditEntries);
      throw new Error(`Unexpected request: ${init?.method || 'GET'} ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    fireEvent.change(screen.getByLabelText('Work email'), { target: { value: admin.email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Peopledesk' }));
    fireEvent.click(await screen.findByRole('link', { name: /Audit log/ }));

    expect(await screen.findByText('Onboarding completed')).toBeInTheDocument();
    expect(screen.getByText('Probation extended')).toBeInTheDocument();
    expect(screen.getByText('Workspace account created')).toBeInTheDocument();
    expect(screen.getAllByText('Record · a4123456')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/audit', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer session-token' }) }));

    fireEvent.change(screen.getByLabelText('Filter audit actions'), { target: { value: 'probation' } });
    expect(screen.getByText('Probation extended')).toBeInTheDocument();
    expect(screen.queryByText('Onboarding completed')).not.toBeInTheDocument();
    expect(screen.queryByText('Workspace account created')).not.toBeInTheDocument();
    expect(screen.getByText('1', { selector: '.count-pill' })).toBeInTheDocument();
  });

  it('does not expose audit navigation to HR accounts', async () => {
    const hr = { id: 'hr-1', email: 'hr@example.test', role: 'HR', active: true };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path.endsWith('/auth/login')) return json({ accessToken: 'hr-token', user: hr });
      if (path.endsWith('/auth/me')) return json(hr);
      if (path.endsWith('/employees')) return json([]);
      throw new Error(`Unexpected request: ${path}`);
    }));
    render(<App />);

    fireEvent.change(screen.getByLabelText('Work email'), { target: { value: hr.email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Peopledesk' }));

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Employee directory' })).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: /Audit log/ })).not.toBeInTheDocument();
  });
});

function json(body: unknown) {
  return Promise.resolve({ ok: true, json: async () => body } as Response);
}
