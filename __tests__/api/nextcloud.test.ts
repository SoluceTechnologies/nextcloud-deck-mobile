import {
  exchangeOneTimeToken, fetchUserInfo, pollLoginFlow, revokeAppPassword, startLoginFlow, validateCredentials,
} from '../../src/services/nextcloud/nextcloud';
import { HttpError } from '../../src/services/shared/errors';
import type { Account } from '../../src/types';

const account: Account = {
  id: 'acc-1',
  displayName: 'Work',
  baseUrl: 'https://cloud.example.com',
  username: 'john',
  appPassword: 'xxxx-xxxx',
  davUserId: 'john',
};

const mockFetch = jest.fn();
(globalThis as any).fetch = mockFetch;

beforeEach(() => jest.clearAllMocks());

describe('fetchUserInfo', () => {
  it('returns the display name from OCS JSON response', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        ocs: {
          data: {
            displayname: 'John Doe',
          },
        },
      }),
    });

    const result = await fetchUserInfo(account);

    expect(result).toEqual({ displayName: 'John Doe' });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://cloud.example.com/ocs/v2.php/cloud/users/john',
      expect.objectContaining({
        headers: expect.objectContaining({
          'OCS-APIRequest': 'true',
          'Accept': 'application/json',
        }),
      })
    );
  });

  it('returns empty strings on network error', async () => {
    mockFetch.mockRejectedValue(new Error('network error'));
    const result = await fetchUserInfo(account);
    expect(result).toEqual({ displayName: '' });
  });

  it('returns empty strings on non-ok response', async () => {
    mockFetch.mockResolvedValue({ ok: false, json: async () => ({}) });
    const result = await fetchUserInfo(account);
    expect(result).toEqual({ displayName: '' });
  });

  it('returns empty strings when OCS data fields are missing', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ocs: { data: {} } }),
    });
    const result = await fetchUserInfo(account);
    expect(result).toEqual({ displayName: '' });
  });
});

describe('exchangeOneTimeToken', () => {
  const params = {
    baseUrl: 'https://cloud.example.com',
    username: 'john',
    oneTimeToken: 'one-time-abc',
  };

  it('trades the one-time token for a permanent app password', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ocs: { data: { apppassword: 'perm-xyz' } } }),
    });

    await expect(exchangeOneTimeToken(params)).resolves.toBe('perm-xyz');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://cloud.example.com/ocs/v2.php/core/getapppassword-onetime',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Basic ' + btoa('john:one-time-abc'),
          'OCS-APIRequest': 'true',
        }),
      })
    );
  });

  it('throws HttpError when the token is already used or expired', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 401,
      headers: { get: () => null },
      json: async () => ({}),
    });

    await expect(exchangeOneTimeToken(params)).rejects.toBeInstanceOf(HttpError);
  });

  it('throws when the response carries no app password', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ocs: { data: {} } }),
    });

    await expect(exchangeOneTimeToken(params)).rejects.toThrow(/apppassword/i);
  });
});

describe('validateCredentials davUserId discovery', () => {
  const creds = { baseUrl: 'https://cloud.example.com', username: 'jdoe', appPassword: 'xxxx' };

  const principalXml = (href: string) =>
    `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/remote.php/dav/</d:href><d:propstat><d:prop>` +
    `<d:current-user-principal><d:href>${href}</d:href></d:current-user-principal>` +
    `</d:prop></d:propstat></d:response></d:multistatus>`;

  it('derives davUserId from the principal href for an LDAP-UUID account, in a single PROPFIND', async () => {
    const uuid = '143A944C-B602-469F-BB9D-F4241F188524';
    mockFetch.mockResolvedValueOnce({
      status: 207,
      ok: true,
      text: async () => principalXml('/remote.php/dav/principals/users/' + uuid + '/'),
    });

    const res = await validateCredentials(creds);

    expect(res.davUserId).toBe(uuid);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe('https://cloud.example.com/remote.php/dav/');
  });

  it('returns the login name unchanged for a database account', async () => {
    mockFetch.mockResolvedValueOnce({
      status: 207,
      ok: true,
      text: async () => principalXml('/remote.php/dav/principals/users/jdoe/'),
    });

    const res = await validateCredentials(creds);

    expect(res.davUserId).toBe('jdoe');
  });

  it('falls back to the login name when current-user-principal is not advertised', async () => {
    mockFetch
      .mockResolvedValueOnce({ status: 207, ok: true, text: async () => '<d:multistatus xmlns:d="DAV:"></d:multistatus>' })
      .mockResolvedValueOnce({ status: 207, ok: true, text: async () => '' });

    const res = await validateCredentials(creds);

    expect(res.davUserId).toBe('jdoe');
    expect(mockFetch.mock.calls[1][0]).toBe('https://cloud.example.com/remote.php/dav/principals/users/jdoe/');
  });

  it('resolves the principal discovery URL against a subdirectory install, in a single PROPFIND', async () => {
    const uuid = 'ABCDEF';
    mockFetch.mockResolvedValueOnce({
      status: 207,
      ok: true,
      text: async () => principalXml('/nextcloud/remote.php/dav/principals/users/' + uuid + '/'),
    });

    const res = await validateCredentials({ ...creds, baseUrl: 'https://cloud.example.com/nextcloud' });

    expect(res.davUserId).toBe(uuid);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe('https://cloud.example.com/nextcloud/remote.php/dav/');
  });
});

describe('revokeAppPassword', () => {
  it('revokes the app password the account signs in with', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });

    await expect(revokeAppPassword(account)).resolves.toBeUndefined();
    expect(mockFetch).toHaveBeenCalledWith(
      'https://cloud.example.com/ocs/v2.php/core/apppassword',
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({
          Authorization: 'Basic ' + btoa('john:xxxx-xxxx'),
          'OCS-APIRequest': 'true',
        }),
      })
    );
  });

  it('rejects when the server refuses the revocation', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 403, headers: { get: () => null }, json: async () => ({}) });

    await expect(revokeAppPassword(account)).rejects.toMatchObject({ status: 403 });
  });
});

describe('startLoginFlow', () => {
  it('starts the flow anonymously and returns the login URL and poll token', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        poll: { token: 'poll-token', endpoint: 'http://internal/login/v2/poll' },
        login: 'https://cloud.example.com/login/v2/flow/abc',
      }),
    });

    await expect(startLoginFlow('https://cloud.example.com')).resolves.toEqual({
      loginUrl: 'https://cloud.example.com/login/v2/flow/abc',
      pollToken: 'poll-token',
    });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://cloud.example.com/index.php/login/v2',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'User-Agent': 'Nextcloud Deck (iOS)' }),
      })
    );
    expect(mockFetch.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
  });

  it('rejects with the HTTP status when the server has no login flow', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) });

    await expect(startLoginFlow('https://cloud.example.com')).rejects.toMatchObject({ status: 404 });
    await expect(startLoginFlow('https://cloud.example.com')).rejects.toBeInstanceOf(HttpError);
  });

  it('rejects when the response carries no poll token', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ login: 'https://cloud.example.com/login/v2/flow/abc' }),
    });

    await expect(startLoginFlow('https://cloud.example.com')).rejects.toThrow(/startLoginFlow/);
  });
});

describe('pollLoginFlow', () => {
  const flow = { baseUrl: 'https://cloud.example.com', pollToken: 'poll+token' };

  it('polls the base URL rather than the endpoint the server returned', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) });

    await expect(pollLoginFlow(flow)).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledWith(
      'https://cloud.example.com/index.php/login/v2/poll',
      expect.objectContaining({
        method: 'POST',
        body: 'token=poll%2Btoken',
        headers: expect.objectContaining({ 'Content-Type': 'application/x-www-form-urlencoded' }),
      })
    );
  });

  it('returns the login name and app password once granted', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ server: 'http://internal', loginName: 'alice', appPassword: 'app-pw' }),
    });

    await expect(pollLoginFlow(flow)).resolves.toEqual({ loginName: 'alice', appPassword: 'app-pw' });
  });

  it('rejects on any other status', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 500, headers: { get: () => null }, json: async () => ({}) });

    await expect(pollLoginFlow(flow)).rejects.toMatchObject({ status: 500 });
  });
});
