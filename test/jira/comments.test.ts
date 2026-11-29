import { beforeEach, describe, expect, it } from 'vitest';
import { fetchAllComments, postPublicReply } from '../../src/jira/comments';
import { JiraError, setJiraClient } from '../../src/platform/jira';
import { setupFakes, type Fakes } from '../fakes';

let f: Fakes;
beforeEach(() => {
  f = setupFakes({ now: '2026-12-17T15:00:00.000Z' });
  f.jira.addIssue({ key: 'SUP-1', description: 'hi', created: '2026-12-01T10:00:00.000Z' });
});

describe('fetchAllComments', () => {
  it('returns nothing for an issue with no comments, in one call', async () => {
    expect(await fetchAllComments('SUP-1')).toEqual([]);
    expect(f.jira.calls).toHaveLength(1);
  });

  it('pages until total is reached, oldest first', async () => {
    for (let i = 0; i < 101; i++) {
      f.jira.addComment('SUP-1', { text: `c${i}`, created: `2026-12-02T10:00:00.${String(i).padStart(3, '0')}Z` });
    }
    const all = await fetchAllComments('SUP-1');
    expect(all).toHaveLength(101);
    expect(all[0]!.created < all[100]!.created).toBe(true);
    expect(f.jira.calls).toHaveLength(2);
    expect(f.jira.calls[1]!.path).toContain('startAt=100&maxResults=100');
  });

  it('follows short pages from a server that caps maxResults', async () => {
    for (let i = 0; i < 5; i++) f.jira.addComment('SUP-1', { text: `c${i}`, created: `2026-12-02T10:0${i}:00.000Z` });
    // A server that returns at most 2 per page, whatever was asked.
    setJiraClient((req) => f.jira.client({ ...req, path: req.path.replace('maxResults=100', 'maxResults=2') }));
    expect((await fetchAllComments('SUP-1')).map((c) => c.id)).toHaveLength(5);
  });

  it('throws a JiraError for a missing issue', async () => {
    await expect(fetchAllComments('SUP-404')).rejects.toBeInstanceOf(JiraError);
  });
});

describe('postPublicReply', () => {
  it('posts a public comment as the user on the JSM route', async () => {
    const { commentId } = await postPublicReply('SUP-1', 'Could you tell us who took it?');
    const call = f.jira.calls.at(-1)!;
    expect(call).toEqual({
      as: 'user',
      method: 'POST',
      path: '/rest/servicedeskapi/request/SUP-1/comment',
      body: { body: 'Could you tell us who took it?', public: true },
    });
    const c = f.jira.issues[0]!.comments.find((x) => x.id === commentId)!;
    expect(c.jsdPublic).toBe(true);
    expect(c.author.accountId).toBe('user-1');
  });

  it('throws when Jira refuses', async () => {
    f.jira.failNextCommentWith = 403;
    await expect(postPublicReply('SUP-1', 'x')).rejects.toMatchObject({ name: 'JiraError', status: 403 });
  });
});
