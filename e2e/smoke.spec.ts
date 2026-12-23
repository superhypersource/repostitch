import { expect, test } from '@playwright/test';

test.describe('RepoStitch smoke journeys', () => {
  test('renders landing page and navigates to workspace canvas', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const workspaceLink = page.locator('a[href="/workspace"]').first();
    await expect(workspaceLink).toBeVisible();
    await workspaceLink.click();

    await expect(page).toHaveURL(/\/workspace/);
    await expect(page.getByRole('button', { name: /Inspect /i }).first()).toBeVisible();
  });

  test('opens repository inspector modal from workspace sidebar', async ({ page }) => {
    await page.goto('/workspace');

    const inspectButton = page.getByRole('button', { name: /Inspect .+ linked on canvas/i }).first();
    await expect(inspectButton).toBeVisible();
    await inspectButton.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('renders templates route cleanly', async ({ page }) => {
    await page.goto('/templates');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});
