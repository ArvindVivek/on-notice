import { describe, expect, it, vi } from 'vitest';
import { dupSafeEnqueue, isForgeDuplicateKey, type KitApi } from '../../src/platform/kit';

/** The error `@forge/sql` threw live on a repeated kit idempotency key (cg26-build, 2026-12-04). */
function forgeDupError(): Error {
  return Object.assign(new Error('Unknown SQL execution error'), {
    name: 'ForgeSQLError',
    code: 'SQL_EXECUTION_ERROR',
    context: {
      debug: {
        message: "ERROR 1062 (23000): Duplicate entry '?' for key 'kit_job.kit_job_idem'",
        code: 'ER_DUP_ENTRY',
        errno: 1062,
        sqlState: '23000',
      },
      queryType: 'INSERT',
    },
  });
}

describe('dupSafeEnqueue (shim for the kit duplicate-key bug)', () => {
  it('recognizes the live Forge SQL duplicate-key shape and nothing else', () => {
    expect(isForgeDuplicateKey(forgeDupError())).toBe(true);
    expect(isForgeDuplicateKey(new Error('Unknown SQL execution error'))).toBe(false);
    expect(isForgeDuplicateKey(null)).toBe(false);
  });

  it('returns the existing job when the kit throws on a repeated key', async () => {
    const inner = vi.fn<KitApi['enqueue']>().mockRejectedValue(forgeDupError());
    const findId = vi.fn().mockResolvedValue('job-existing');
    const enqueue = dupSafeEnqueue(inner, findId);
    await expect(enqueue('dz.screen', { issueId: '1' }, 'sweep:1:2026120408')).resolves.toEqual({ jobId: 'job-existing' });
    expect(findId).toHaveBeenCalledWith('sweep:1:2026120408');
  });

  it('rethrows other errors, and a duplicate whose job cannot be found', async () => {
    const other = new Error('boom');
    await expect(dupSafeEnqueue(vi.fn().mockRejectedValue(other), vi.fn())('t', {}, 'k')).rejects.toBe(other);
    const dup = forgeDupError();
    await expect(dupSafeEnqueue(vi.fn().mockRejectedValue(dup), vi.fn().mockResolvedValue(null))('t', {}, 'k')).rejects.toBe(dup);
  });

  it('passes a fresh enqueue through untouched', async () => {
    const inner = vi.fn<KitApi['enqueue']>().mockResolvedValue({ jobId: 'job-new' });
    const findId = vi.fn();
    await expect(dupSafeEnqueue(inner, findId)('t', { a: 1 }, 'k', { owner: 'u1' })).resolves.toEqual({ jobId: 'job-new' });
    expect(inner).toHaveBeenCalledWith('t', { a: 1 }, 'k', { owner: 'u1' });
    expect(findId).not.toHaveBeenCalled();
  });
});
