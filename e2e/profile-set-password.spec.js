import { test, expect } from '@playwright/test';
import { mockSignedIn, USER } from './fixtures/mockApi.js';

const PROFILE = {
  consentAt: '2026-11-01T00:00:00Z',
  persona: 'working',
  goal90d: 'side_income',
  hoursPerWeek: 10,
  industries: ['Medical'],
};

function json(status, body) {
  return {
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  };
}

async function mockAccountApis(page, user, { savedPassword = { value: '' } } = {}) {
  await page.route('**/api/me/profile', (route) => route.fulfill(json(200, {
    success: true, message: 'OK', data: PROFILE,
  })));
  await page.route('**/api/me/referral', (route) => route.fulfill(json(200, {
    success: true, message: 'OK', data: { code: 'ASHA1234' },
  })));
  await page.route('**/api/auth/logout', (route) => route.fulfill(json(200, {
    success: true, message: 'Signed out.', data: null,
  })));
  await page.route('**/api/auth/password', async (route) => {
    const body = route.request().postDataJSON() || {};
    if (!body.password) {
      return route.fulfill(json(400, {
        success: false, message: 'Password is required.', errorCode: 'AUTH_VALIDATION_FAILED',
      }));
    }
    if (body.password !== body.confirmPassword) {
      return route.fulfill(json(400, {
        success: false, message: 'Passwords do not match.', errorCode: 'AUTH_PASSWORD_MISMATCH',
      }));
    }
    if (user.hasPassword) {
      return route.fulfill(json(409, {
        success: false, message: 'This account already has a password.', errorCode: 'AUTH_PASSWORD_ALREADY_SET',
      }));
    }
    savedPassword.value = body.password;
    user.hasPassword = true;
    return route.fulfill(json(200, {
      success: true,
      message: 'Password saved. You can sign in with email and password.',
      data: { ...user, hasPassword: true },
    }));
  });
  await page.route('**/api/auth/login', async (route) => {
    const body = route.request().postDataJSON() || {};
    const email = String(body.EmailId || body.email || '').trim().toLowerCase();
    const password = String(body.Password || body.password || '');
    if (!user.hasPassword || email !== user.email.toLowerCase() || password !== savedPassword.value) {
      return route.fulfill(json(401, {
        success: false, message: 'Invalid email or password', errorCode: 'AUTH_INVALID_CREDENTIALS',
      }));
    }
    return route.fulfill(json(200, {
      success: true,
      message: 'Signed in successfully.',
      data: { ...user, hasPassword: true },
    }));
  });
}

async function openAccountMenu(page) {
  await page.getByRole('button', { name: 'Account' }).click();
}

test.describe('profile set password', () => {
  test('signed-out profile asks to sign in', async ({ page }) => {
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Sign in to see your profile' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Set a password' })).toHaveCount(0);
  });

  test('password accounts do not see the set-password form', async ({ page }) => {
    await mockSignedIn(page, { profile: PROFILE });
    await mockAccountApis(page, { ...USER });
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Referral' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Set a password' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Delete profile data' }).click();
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Type DELETE to confirm')).toHaveCount(0);
  });

  test('Google accounts can set a password from profile', async ({ page }) => {
    const user = { ...USER, hasPassword: false };
    const savedPassword = { value: '' };
    await mockSignedIn(page, { user, profile: PROFILE });
    await mockAccountApis(page, user, { savedPassword });

    const passwordPosts = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/api/auth/password')) {
        passwordPosts.push(request.postDataJSON());
      }
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Set a password' })).toBeVisible();
    await expect(page.getByText('You signed in with Google')).toBeVisible();
    await expect(page.getByText(user.email)).toBeVisible();
    await expect(page.locator('#profile-new-password')).toHaveAttribute('autocomplete', 'new-password');
    await expect(page.locator('#profile-confirm-password')).toHaveAttribute('autocomplete', 'new-password');
    await expect(page.getByText('Use 8+ characters with a letter and a number.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show password' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show confirm password' })).toBeVisible();

    await page.getByRole('button', { name: 'Delete profile data' }).click();
    await expect(page.getByLabel('Type DELETE to confirm')).toBeVisible();
    await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByRole('alert')).toHaveText('Password is required.');
    expect(passwordPosts).toHaveLength(0);

    await page.locator('#profile-new-password').fill('short');
    await page.locator('#profile-confirm-password').fill('short');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByRole('alert')).toHaveText('Password must be at least 8 characters.');
    expect(passwordPosts).toHaveLength(0);

    await page.locator('#profile-new-password').fill('password');
    await page.locator('#profile-confirm-password').fill('password');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByRole('alert')).toHaveText('Password must include at least one letter and one number.');
    expect(passwordPosts).toHaveLength(0);

    await page.locator('#profile-new-password').fill('Secret123');
    await page.locator('#profile-confirm-password').fill('Secret999');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByRole('alert')).toHaveText('Passwords do not match.');
    await expect(page.getByRole('heading', { name: 'Set a password' })).toBeVisible();
    expect(passwordPosts).toHaveLength(0);

    await page.locator('#profile-confirm-password').fill('Secret123');
    await page.locator('#profile-confirm-password').press('Enter');
    await expect(page.getByText('Password saved. You can sign in with email and password, or keep using Google.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Set a password' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Your answers' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Referral' })).toBeVisible();
    expect(passwordPosts).toEqual([{ password: 'Secret123', confirmPassword: 'Secret123' }]);
    expect(savedPassword.value).toBe('Secret123');

    await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Type DELETE to confirm')).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Your answers' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Set a password' })).toHaveCount(0);
  });

  test('Google user can sign in with email and password after setting one', async ({ page }) => {
    const user = { ...USER, hasPassword: false };
    const savedPassword = { value: '' };
    await mockSignedIn(page, { user, profile: PROFILE });
    await mockAccountApis(page, user, { savedPassword });

    await page.goto('/profile');
    await page.locator('#profile-new-password').fill('Secret123');
    await page.locator('#profile-confirm-password').fill('Secret123');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByText('Password saved. You can sign in with email and password, or keep using Google.')).toBeVisible();

    await openAccountMenu(page);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in to see your profile' })).toBeVisible();

    await page.getByRole('button', { name: 'Sign in' }).first().click();
    await page.locator('#login-email').fill(user.email);
    await page.locator('#current-password').fill('Wrong999');
    await page.locator('#current-password').press('Enter');
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password');

    await page.locator('#current-password').fill('Secret123');
    await page.locator('#current-password').press('Enter');
    await expect(page.getByRole('button', { name: 'Account' })).toBeVisible();
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Your answers' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Set a password' })).toHaveCount(0);
  });
});
