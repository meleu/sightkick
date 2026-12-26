import { expect, fakeEnchor, test } from './support';

test('opens on an empty Library that points to searching Enchor', async ({
  page,
  press,
}) => {
  const errors: Error[] = [];

  page.on('pageerror', (error) => errors.push(error));
  await fakeEnchor(page);
  await page.goto('./');

  await expect(page.getByText('Your Library is empty.')).toBeVisible();
  await expect(page.getByText('Select folder')).toHaveCount(0);

  await press(page.getByRole('button', { name: 'Search Enchor' }));

  await expect(page.getByText('Master of Puppets')).toBeVisible();
  await expect(page.getByText('Roxanne')).toBeVisible();
  expect(errors).toEqual([]);
});

test('finds Songs on Enchor by name', async ({ page, press }) => {
  await fakeEnchor(page);
  await page.goto('./');
  await press(page.getByTestId('mode-online'));
  await page.getByTestId('song-search').fill('roxanne');

  await expect(page.getByText('1 results')).toBeVisible();
  await expect(page.getByText('Roxanne')).toBeVisible();
  await expect(page.getByText('Master of Puppets')).toHaveCount(0);
});

test('says that searching needs a connection when offline', async ({
  page,
  context,
  press,
}) => {
  // Enchor isn't faked here: a faked response would still arrive offline.
  await page.goto('./');
  await expect(page.getByText('Your Library is empty.')).toBeVisible();
  await context.setOffline(true);

  await press(page.getByRole('button', { name: 'Search Enchor' }));

  await expect(
    page.getByText('Searching Enchor needs an internet connection.'),
  ).toBeVisible();
  await expect(page.getByText('No songs match your filter.')).toHaveCount(0);
});

test('offers no settings for features the browser lacks', async ({
  page,
  press,
}) => {
  await page.goto('./');
  await press(page.getByTestId('settings-trigger'));

  await expect(page.getByRole('button', { name: 'Discord' })).toBeVisible();
  await expect(page.getByTestId('setup-input')).toHaveCount(0);
  await expect(page.getByText('Stem splitter')).toHaveCount(0);
  await expect(page.getByText('Select folder')).toHaveCount(0);
});
