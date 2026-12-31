import { fireEvent, render, screen, within } from '@testing-library/react';
import { webcrypto } from 'crypto';
import { TextEncoder } from 'util';
import App from './App';

// Reset browser state before each test so cases do not affect one another.
beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState({}, '', '/');
  Object.defineProperty(window, 'crypto', { configurable: true, value: webcrypto });
  global.TextEncoder = TextEncoder;
});

// Creates a signed-in test player with optional account fields overridden.
function saveTestAccount(overrides = {}) {
  const account = {
    username: 'TestPlayer',
    passwordSalt: '00112233445566778899aabbccddeeff',
    passwordHash: '00'.repeat(32),
    profile: { name: 'Test Player', bio: 'Ready to play.', avatar: '👾', accent: '#00ff66' },
    ownedGames: [],
    badges: [],
    ...overrides,
  };
  window.localStorage.setItem('tadpole-demo-accounts', JSON.stringify({ testplayer: account }));
  window.localStorage.setItem('tadpole-active-user', 'testplayer');
  return account;
}

// Changes the query-string route and notifies React as a browser navigation would.
function navigateTo(search) {
  window.history.pushState({}, '', search || '/');
  fireEvent(window, new PopStateEvent('popstate'));
}

// Opens the cart route in tests that first add an item from the storefront.
function cartPage() {
  navigateTo('?cart');
}

function chooseGamePurchase(option = 'digital') {
  const dialog = screen.getByRole('dialog', { name: /how would you like to play/i });
  if (option !== 'digital') {
    fireEvent.click(within(dialog).getByRole('radio', { name: new RegExp(option === 'both' ? 'Both versions' : 'Physical copy') }));
  }
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add selected version to cart' }));
}

function addGameToCart(gameCard, option = 'digital') {
  fireEvent.click(within(gameCard).getByRole('button', { name: 'Add to Cart' }));
  chooseGamePurchase(option);
}

function fillShippingAddress() {
  const fields = {
    'FULL NAME': 'Test Player',
    'STREET ADDRESS': '123 Pixel Street',
    'POSTAL CODE': '12345',
  };
  Object.entries(fields).forEach(([label, value]) => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  });
  fireEvent.change(screen.getByLabelText('COUNTRY'), { target: { value: 'PH' } });
  fireEvent.change(screen.getByLabelText('STATE / PROVINCE / REGION'), { target: { value: '__other__' } });
  fireEvent.change(document.getElementById('shippingRegionManual'), { target: { value: 'Central District' } });
  fireEvent.change(screen.getByLabelText('CITY'), { target: { value: 'Arcadia' } });
}

// Storefront, account, checkout, wishlist, product, careers, and demo regressions.
test('renders the PixelPlay storefront and game library', () => {
  render(<App />);

  expect(screen.getByRole('heading', { name: /retro gaming/i })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /game library/i })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Towers VS Zombies' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'Towers VS Zombies artwork' }).querySelector('img')).toHaveAttribute(
    'src',
    '/images/towers-vs-zombies.png',
  );
  expect(screen.getByRole('heading', { name: 'Dragon Keep III' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Player profile' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '?auth');
  expect(screen.queryByRole('heading', { name: 'My Profile' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'My Games' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Wishlist' })).toHaveAttribute('href', '?wishlist');
  expect(screen.getByRole('link', { name: 'Shopping cart' })).toHaveAttribute('href', '?cart');
  expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '?notifications');
  expect(screen.getByRole('link', { name: 'About' })).toHaveAttribute('href', '?about');
  expect(screen.queryByRole('heading', { name: 'The Tadpole Hall of Fame' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /Build the next level/ })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Explore Open Roles' })).toHaveAttribute('href', '?careers');
  const mainNavigation = screen.getByRole('navigation', { name: 'Main navigation' });
  expect(within(mainNavigation).getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Games',
    'Hardware',
    'About',
    'Support',
  ]);
  expect(screen.queryByRole('button', { name: 'Get Console' })).not.toBeInTheDocument();
});

test('plays a short dinosaur jump animation when Start is pressed', () => {
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'PRESS START_' }));
  expect(screen.getByRole('img', { name: 'Dinosaur jumps over a cactus' })).toBeInTheDocument();
});

test('shows the Tadpole Hall of Fame with the credited team photos and roles', () => {
  window.history.replaceState({}, '', '/?about');
  render(<App />);

  const aboutSection = document.querySelector('#about');
  const websiteDescription = within(aboutSection).getByText(
    'Tadpole brings together original arcade-inspired adventures and lovingly rebuilt classics, made to be played, shared, and collected.',
  );
  const hallOfFame = within(aboutSection).getByRole('heading', { name: 'The Tadpole Hall of Fame' });
  expect(websiteDescription).toBeInTheDocument();
  expect(websiteDescription.compareDocumentPosition(hallOfFame) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Chrysgel Abesamis' })).toHaveAttribute(
    'src',
    '/images/team/chrysgel-abesamis.jpg',
  );
  expect(screen.getByText('CEO of ARCTOAD / Lead Developer')).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'Lioneil Fergus Alarcon' })).toHaveAttribute(
    'src',
    '/images/team/lioneil-fergus-alarcon.jpg',
  );
  expect(screen.getByText('Head of Staff / Frontend Developer')).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'Lanily Vacunawa' })).toHaveAttribute(
    'src',
    '/images/team/lanily-vacunawa.jpg',
  );
  expect(screen.getByText('Lead Designer / Frontend Developer')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Games' })).toHaveAttribute('href', '/#games');
  expect(screen.queryByRole('link', { name: 'Explore Open Roles' })).not.toBeInTheDocument();
});

test('signed-in players receive an automatic demo owner notification after applying', () => {
  saveTestAccount();
  window.history.replaceState({}, '', '/?careers&role=game-developer');
  render(<App />);

  expect(screen.getByRole('heading', { name: 'Join the Tadpole crew' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Open Roles' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Game Developer' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Frontend Developer' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Software Engineer' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Game Designer' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Community & Support Specialist' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Store Operations Administrator' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Apply: Game Developer' })).toBeInTheDocument();
  expect(screen.getByText(/no real hiring decision or email is sent/i)).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('YOUR NAME'), { target: { value: 'Pixel Player' } });
  fireEvent.change(screen.getByLabelText('EMAIL ADDRESS'), { target: { value: 'player@example.com' } });
  fireEvent.change(screen.getByLabelText('INTRODUCTION'), { target: { value: 'I build fun games.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Application' }));

  expect(screen.getByRole('status')).toHaveTextContent(
    'Application submitted! Your demo owner acceptance message and one-time staff invitation are ready in Notifications.',
  );
  expect(screen.getByRole('link', { name: 'View your notification' })).toHaveAttribute('href', '?notifications');
  expect(JSON.parse(window.localStorage.getItem('tadpole-job-applications'))[0]).toMatchObject({
    roleId: 'game-developer',
    roleTitle: 'Game Developer',
    name: 'Pixel Player',
    email: 'player@example.com',
    coverNote: 'I build fun games.',
    status: 'accepted',
  });
  const application = JSON.parse(window.localStorage.getItem('tadpole-job-applications'))[0];
  expect(JSON.parse(window.localStorage.getItem('tadpole-application-tracks'))).toEqual([
    { applicationId: application.id, username: 'testplayer' },
  ]);
  expect(JSON.parse(window.localStorage.getItem('tadpole-staff-invitations'))[0]).toMatchObject({
    applicationId: application.id,
    code: expect.stringMatching(/^STAFF-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/),
  });
  navigateTo('?notifications');
  expect(screen.getByText('Owner message (Demo): You’re accepted as Game Developer')).toBeInTheDocument();
  expect(screen.getByText(/MESSAGE FROM THE TADPOLE OWNER · DEMO/)).toBeInTheDocument();
  expect(screen.getByText(/simulated owner message for the prototype/i)).toBeInTheDocument();
});

test('requires player sign-in before applying so the demo notification has an inbox', () => {
  window.history.replaceState({}, '', '/?careers&role=game-developer');
  render(<App />);
  fireEvent.change(screen.getByLabelText('YOUR NAME'), { target: { value: 'Pixel Player' } });
  fireEvent.change(screen.getByLabelText('EMAIL ADDRESS'), { target: { value: 'player@example.com' } });
  fireEvent.change(screen.getByLabelText('INTRODUCTION'), { target: { value: 'I build fun games.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Application' }));

  expect(screen.getByRole('status')).toHaveTextContent(/sign in before applying/i);
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '?auth');
  expect(window.localStorage.getItem('tadpole-job-applications')).toBeNull();
  expect(window.localStorage.getItem('tadpole-staff-invitations')).toBeNull();
});

test('automatic demo owner notification provides a one-time invitation for previewing staff signup', async () => {
  saveTestAccount();
  window.history.replaceState({}, '', '/?careers&role=game-developer');
  render(<App />);
  fireEvent.change(screen.getByLabelText('YOUR NAME'), { target: { value: 'Pixel Player' } });
  fireEvent.change(screen.getByLabelText('EMAIL ADDRESS'), { target: { value: 'player@example.com' } });
  fireEvent.change(screen.getByLabelText('INTRODUCTION'), { target: { value: 'I build fun games.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Application' }));

  navigateTo('?notifications');
  expect(JSON.parse(window.localStorage.getItem('tadpole-application-tracks'))[0]).toMatchObject({
    username: 'testplayer',
  });
  const notificationTitle = await screen.findByText('Owner message (Demo): You’re accepted as Game Developer');
  const notificationCard = notificationTitle.closest('details');
  expect(notificationCard).toHaveClass('notification-card--unread');
  expect(screen.getByRole('link', { name: 'Notifications, 1 unread' })).toBeInTheDocument();
  fireEvent.click(notificationTitle);
  expect(notificationCard).not.toHaveClass('notification-card--unread');
  expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
  const application = JSON.parse(window.localStorage.getItem('tadpole-job-applications'))[0];
  expect(JSON.parse(window.localStorage.getItem('tadpole-demo-accounts')).testplayer.readNotificationIds)
    .toContain(`application-${application.id}-accepted`);
  expect(screen.getByText(/simulated owner message for the prototype/i)).toBeInTheDocument();
  expect(screen.getByText('MESSAGE FROM THE TADPOLE OWNER · DEMO')).toBeInTheDocument();
  expect(screen.getByText('YOUR ONE-TIME STAFF INVITATION KEY')).toBeInTheDocument();
  const code = JSON.parse(window.localStorage.getItem('tadpole-staff-invitations'))[0].code;
  expect(screen.getByText(code)).toBeInTheDocument();
  const onboardingSteps = screen.getByRole('list', { name: 'Staff onboarding steps' });
  expect(within(onboardingSteps).getAllByRole('listitem')).toHaveLength(5);
  expect(onboardingSteps).toHaveTextContent(/Staff Portal.*page footer/);
  expect(onboardingSteps).not.toHaveTextContent(/demo/i);
  const invitationLink = screen.getByRole('link', { name: 'Create Your Staff Account' });
  expect(invitationLink).toHaveAttribute('href', '?admin&join');
  navigateTo('?admin&join');
  expect(await screen.findByRole('heading', { name: 'Enter your invitation key' })).toBeInTheDocument();
  expect(screen.queryByLabelText('WORKER USERNAME')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('STAFF INVITATION KEY'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify Code' }));
  expect(await screen.findByRole('heading', { name: 'Create your staff account' })).toBeInTheDocument();
  expect(screen.getByLabelText('WORKER USERNAME')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('WORKER USERNAME'), { target: { value: 'pixelplayer' } });
  fireEvent.change(screen.getByLabelText('PASSWORD'), { target: { value: 'worker-demo-pass' } });
  fireEvent.change(screen.getByLabelText('CONFIRM PASSWORD'), { target: { value: 'worker-demo-pass' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Staff Account' }));
  expect(await screen.findByText('Pixel Player / worker')).toBeInTheDocument();
  expect(JSON.parse(window.localStorage.getItem('tadpole-staff-invitations'))[0].usedBy).toBe('pixelplayer');
});

test('admin panel sections show activity and publish games to the storefront', async () => {
  window.history.replaceState({}, '', '/?admin');
  render(<App />);
  fireEvent.change(screen.getByLabelText('ADMIN NAME'), { target: { value: 'Studio Admin' } });
  fireEvent.change(screen.getByLabelText('ADMIN USERNAME'), { target: { value: 'studioadmin' } });
  fireEvent.change(screen.getByLabelText('PASSWORD'), { target: { value: 'secure-demo-pass' } });
  fireEvent.change(screen.getByLabelText('CONFIRM PASSWORD'), { target: { value: 'secure-demo-pass' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Admin Account' }));
  expect(await screen.findByText('STAFF CONSOLE')).toBeInTheDocument();

  const gamesButton = screen.getAllByRole('button', { name: /Games & Uploads/ }).find((button) => button.querySelector('.admin-nav-count'));
  fireEvent.click(gamesButton);
  fireEvent.change(screen.getByLabelText('GAME TITLE'), { target: { value: 'Moonlit Marsh' } });
  fireEvent.change(screen.getByLabelText('DEVELOPER'), { target: { value: 'Pixel Player' } });
  fireEvent.change(screen.getByLabelText('PRICE (USD)'), { target: { value: '12' } });
  fireEvent.change(screen.getByLabelText('RELEASE YEAR'), { target: { value: '2026' } });
  fireEvent.change(screen.getByLabelText('DESCRIPTION'), { target: { value: 'A new pixel adventure.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Publish Game' }));
  expect(screen.getByRole('status')).toHaveTextContent('Moonlit Marsh is published in the storefront.');
  expect(JSON.parse(window.localStorage.getItem('tadpole-uploaded-games'))[0]).toMatchObject({
    title: 'Moonlit Marsh',
    developer: 'Pixel Player',
    status: 'published',
  });
  navigateTo('');
  expect(await screen.findByRole('heading', { name: 'Moonlit Marsh' })).toBeInTheDocument();
});

test('revenue monitor reports yearly company and developer gross sales', async () => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const recentOrderDate = new Date(now.getTime() - (10 * 24 * 60 * 60 * 1000));
  const olderOrderDate = new Date(now.getTime() - (45 * 24 * 60 * 60 * 1000));
  window.localStorage.setItem('tadpole-demo-orders', JSON.stringify([
    {
      id: 'order-current',
      username: 'pixelplayer',
      items: [
        { name: 'Moonlit Marsh', gameId: 'uploaded-moonlit-marsh', developer: 'Pixel Player', category: 'Platformer', price: 12, quantity: 3 },
        { name: 'Controller', category: 'Hardware', price: 38, quantity: 1 },
      ],
      total: 74,
      paymentMethod: 'PayPal',
      createdAt: recentOrderDate.toISOString(),
      status: 'completed',
    },
    {
      id: 'order-older',
      username: 'pixelplayer',
      items: [{ name: 'Towers VS Zombies', gameId: 'neon-drift', developer: 'Tadpole Studio', category: 'Strategy', price: 10, quantity: 1 }],
      total: 10,
      paymentMethod: 'Visa',
      createdAt: olderOrderDate.toISOString(),
      status: 'completed',
    },
    {
      id: 'order-previous',
      username: 'pixelplayer',
      items: [{ name: 'Towers VS Zombies', gameId: 'neon-drift', developer: 'Tadpole Studio', category: 'Strategy', price: 34, quantity: 1 }],
      total: 34,
      paymentMethod: 'Visa',
      createdAt: `${currentYear - 1}-05-10T12:00:00.000Z`,
      status: 'completed',
    },
  ]));
  window.history.replaceState({}, '', '/?admin');
  render(<App />);
  fireEvent.change(screen.getByLabelText('ADMIN NAME'), { target: { value: 'Studio Admin' } });
  fireEvent.change(screen.getByLabelText('ADMIN USERNAME'), { target: { value: 'studioadmin' } });
  fireEvent.change(screen.getByLabelText('PASSWORD'), { target: { value: 'secure-demo-pass' } });
  fireEvent.change(screen.getByLabelText('CONFIRM PASSWORD'), { target: { value: 'secure-demo-pass' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Admin Account' }));
  expect(await screen.findByText('STAFF CONSOLE')).toBeInTheDocument();

  const revenueButton = screen.getAllByRole('button', { name: /Revenue Monitor/ }).find((button) => button.querySelector('.admin-nav-count'));
  fireEvent.click(revenueButton);
  expect(screen.getByText('Demo sales from completed checkouts only. No real payments are processed.')).toBeInTheDocument();
  expect(screen.getByText('$118.00')).toBeInTheDocument();
  expect(screen.getByText('Average order value').parentElement).toHaveTextContent('$74.00');
  expect(within(screen.getByRole('table', { name: 'Developer sales' })).getByText('Pixel Player')).toBeInTheDocument();
  expect(within(screen.getByRole('table', { name: 'Company sales by category' })).getByText('Hardware')).toBeInTheDocument();
  expect(screen.getAllByText(`${currentYear - 1}`)).toHaveLength(2);

  const dateRange = screen.getByLabelText('Date range');
  fireEvent.change(dateRange, { target: { value: 'last-7-days' } });
  expect(screen.getByText('Selected-period gross sales').parentElement).toHaveTextContent('$0.00');

  fireEvent.change(dateRange, { target: { value: 'last-6-months' } });
  expect(screen.getByText('Selected-period gross sales').parentElement).toHaveTextContent('$84.00');
  expect(within(screen.getByRole('table', { name: 'Developer sales' })).getByText('Tadpole Studio')).toBeInTheDocument();

  fireEvent.change(dateRange, { target: { value: String(currentYear - 1) } });
  expect(screen.getByText('Selected-period gross sales').parentElement).toHaveTextContent('$34.00');

  fireEvent.change(dateRange, { target: { value: 'all' } });
  expect(screen.getByText('Selected-period gross sales').parentElement).toHaveTextContent('$118.00');
});

test('player support reports appear in admin triage and can be resolved', async () => {
  window.history.replaceState({}, '', '/?support');
  render(<App />);
  fireEvent.change(screen.getByLabelText('YOUR NAME'), { target: { value: 'Concerned Player' } });
  fireEvent.change(screen.getByLabelText('EMAIL ADDRESS'), { target: { value: 'player@example.com' } });
  fireEvent.change(screen.getByLabelText('WHAT IS THIS ABOUT?'), { target: { value: 'Account access' } });
  fireEvent.change(screen.getByLabelText('DETAILS'), { target: { value: 'I need help signing in.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send Report' }));
  expect(screen.getByRole('status')).toHaveTextContent('Your report has been saved for the Tadpole team');

  navigateTo('?admin');
  fireEvent.change(screen.getByLabelText('ADMIN NAME'), { target: { value: 'Studio Admin' } });
  fireEvent.change(screen.getByLabelText('ADMIN USERNAME'), { target: { value: 'studioadmin' } });
  fireEvent.change(screen.getByLabelText('PASSWORD'), { target: { value: 'secure-demo-pass' } });
  fireEvent.change(screen.getByLabelText('CONFIRM PASSWORD'), { target: { value: 'secure-demo-pass' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Admin Account' }));
  await screen.findByText('STAFF CONSOLE');
  const reportsButton = screen.getAllByRole('button', { name: /Player Reports/ }).find((button) => button.querySelector('.admin-nav-count'));
  fireEvent.click(reportsButton);
  expect(screen.getByText(/I need help signing in\./)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));
  expect(JSON.parse(window.localStorage.getItem('tadpole-player-reports'))[0].status).toBe('resolved');
});

test('filters games by category', () => {
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'RPG' }));

  expect(screen.getByRole('heading', { name: 'Dragon Keep III' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Towers VS Zombies' })).not.toBeInTheDocument();
});

test('searches games by name and combines search with category filters', () => {
  render(<App />);

  const search = screen.getByRole('searchbox', { name: 'Search games' });
  fireEvent.change(search, { target: { value: 'dRaGoN' } });

  expect(screen.getByRole('heading', { name: 'Dragon Keep III' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Towers VS Zombies' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Strategy' }));
  expect(screen.getByText(/No games found/)).toBeInTheDocument();

  fireEvent.change(search, { target: { value: '' } });
  expect(screen.getByRole('heading', { name: 'Towers VS Zombies' })).toBeInTheDocument();
});

test('adds digital and physical copies separately with their correct prices and contents', () => {
  const { unmount } = render(<App />);

  const gameCard = screen.getByRole('heading', { name: 'Towers VS Zombies' }).closest('article');
  fireEvent.click(within(gameCard).getByRole('button', { name: 'Add to Cart' }));
  expect(screen.getByRole('dialog', { name: /how would you like to play towers vs zombies/i })).toBeInTheDocument();
  expect(screen.getByText(/Digital copies cost \$34\.00\. Physical copies cost \$39\.00/)).toBeInTheDocument();
  const physicalContents = screen.getByRole('list', { name: 'Physical copy contents' });
  expect(within(physicalContents).getAllByRole('listitem')).toHaveLength(5);
  expect(within(physicalContents).getByText(/Foldout game-world poster/)).toBeInTheDocument();
  expect(within(physicalContents).getByText(/Sticker sheet and collector art card/)).toBeInTheDocument();
  chooseGamePurchase('both');

  expect(screen.getByText('Towers VS Zombies digital and physical copies added to your cart.')).toBeInTheDocument();
  const savedCart = JSON.parse(window.localStorage.getItem('retroCart'));
  expect(savedCart).toHaveLength(2);
  expect(savedCart.map((item) => item.copyFormat)).toEqual(['digital', 'physical']);
  expect(savedCart.map((item) => item.price)).toEqual([34, 39]);
  cartPage();
  expect(screen.getByRole('heading', { name: 'Shopping Cart' })).toBeInTheDocument();
  expect(screen.getByText('Digital version')).toBeInTheDocument();
  expect(screen.getByText('Physical copy')).toBeInTheDocument();
  expect(screen.getByText('$34.00')).toBeInTheDocument();
  expect(screen.getByText('$39.00')).toBeInTheDocument();
  expect(screen.getByText('$73.00')).toBeInTheDocument();

  unmount();
  window.history.replaceState({}, '', '/?cart');
  render(<App />);
  expect(screen.getByText('Digital version')).toBeInTheDocument();
  expect(screen.getByText('Physical copy')).toBeInTheDocument();
  expect(screen.getByText('$39.00')).toBeInTheDocument();
  expect(screen.getByText('$73.00')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Increase Towers VS Zombies digital quantity' }));
  expect(screen.getByText('$107.00')).toBeInTheDocument();
});

test('refreshes saved Tower Defense names in existing cart and wishlist data', () => {
  window.localStorage.setItem('retroCart', JSON.stringify([{
    gameId: 'neon-drift',
    name: 'Tower Defense',
    price: 34,
    category: 'Strategy',
    quantity: 1,
  }]));
  window.localStorage.setItem('tadpole-wishlist', JSON.stringify([{
    gameId: 'neon-drift',
    name: 'Tower Defense',
    price: 34,
    category: 'Strategy',
    quantity: 1,
  }]));
  window.history.replaceState({}, '', '/?cart');
  render(<App />);

  expect(screen.getByRole('heading', { name: 'Towers VS Zombies' })).toBeInTheDocument();
  navigateTo('?wishlist');
  expect(screen.getByRole('heading', { name: 'Towers VS Zombies' })).toBeInTheDocument();
});

test('adds purchased games to My Games after checkout', () => {
  saveTestAccount();
  const { unmount } = render(<App />);

  const gameCard = screen.getByRole('heading', { name: 'Towers VS Zombies' }).closest('article');
  addGameToCart(gameCard);
  cartPage();
  fireEvent.click(screen.getByRole('radio', { name: 'PayPal' }));
  fireEvent.click(screen.getByRole('button', { name: 'Proceed to Checkout' }));

  expect(screen.getByText(/Demo order complete with PayPal\. No payment was processed\./)).toBeInTheDocument();
  expect(JSON.parse(window.localStorage.getItem('tadpole-demo-accounts')).testplayer.ownedGames).toContain('neon-drift');
  expect(JSON.parse(window.localStorage.getItem('tadpole-demo-orders'))[0].items[0]).toMatchObject({
    gameId: 'neon-drift',
    developer: 'Tadpole Studio',
  });
  expect(window.localStorage.getItem('retroCart')).toBe('[]');

  unmount();
  window.history.replaceState({}, '', '/?profile');
  render(<App />);
  expect(within(document.querySelector('.profile-page')).getByRole('heading', { name: 'Towers VS Zombies' })).toBeInTheDocument();
});

test('shows purchased hardware in the player profile collection', () => {
  saveTestAccount();
  render(<App />);
  const controller = screen.getByRole('heading', { name: 'Controller' }).closest('article');
  fireEvent.click(within(controller).getByRole('button', { name: 'Add to Cart' }));
  cartPage();
  fireEvent.click(screen.getByRole('radio', { name: 'PayPal' }));
  expect(screen.getByRole('heading', { name: 'Shipping Address' })).toBeInTheDocument();
  fillShippingAddress();
  fireEvent.click(screen.getByRole('button', { name: 'Proceed to Checkout' }));
  expect(screen.getByText(/Demo order complete with PayPal/)).toBeInTheDocument();

  navigateTo('?profile');
  const hardwareSection = document.querySelector('.my-hardware');
  expect(within(hardwareSection).getByRole('heading', { name: 'My Hardware' })).toBeInTheDocument();
  expect(within(hardwareSection).getByRole('heading', { name: 'Controller' })).toBeInTheDocument();
  expect(within(hardwareSection).getByText('1 owned')).toBeInTheDocument();
  expect(within(hardwareSection).queryByRole('heading', { name: 'Gaming Console' })).not.toBeInTheDocument();
});

test('requires a shipping address for physical games and saves it with the order', () => {
  saveTestAccount();
  render(<App />);
  const gameCard = screen.getByRole('heading', { name: 'Towers VS Zombies' }).closest('article');
  addGameToCart(gameCard, 'physical');
  cartPage();

  expect(screen.queryByRole('heading', { name: 'Shipping Address' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Visa' }));
  expect(screen.getByRole('heading', { name: 'Shipping Address' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Proceed to Checkout' }));
  expect(screen.getByText(/Complete your name, street address, city, state or province, postal code, and country/)).toBeInTheDocument();
  expect(window.localStorage.getItem('retroCart')).toContain('"copyFormat":"physical"');

  fillShippingAddress();
  fireEvent.click(screen.getByRole('button', { name: 'Proceed to Checkout' }));
  expect(screen.getByText(/Demo order complete with Visa/)).toBeInTheDocument();
  expect(JSON.parse(window.localStorage.getItem('tadpole-demo-orders'))[0].shippingAddress).toMatchObject({
    fullName: 'Test Player',
    street: '123 Pixel Street',
    city: 'Arcadia',
    region: 'Central District',
    postalCode: '12345',
    country: 'Philippines',
  });
});

test('location dropdowns follow country and region selections and allow manual locations', async () => {
  saveTestAccount();
  render(<App />);
  const gameCard = screen.getByRole('heading', { name: 'Towers VS Zombies' }).closest('article');
  addGameToCart(gameCard, 'physical');
  cartPage();
  fireEvent.click(screen.getByRole('radio', { name: 'Visa' }));

  const locationFields = Array.from(document.querySelectorAll('.shipping-address__grid > label'));
  expect(locationFields.slice(0, 4).map((field) => field.htmlFor)).toEqual([
    'shippingFullName',
    'shippingPhone',
    'shippingCountry',
    'shippingStreet',
  ]);
  fireEvent.change(screen.getByLabelText('COUNTRY'), { target: { value: 'US' } });
  const california = screen.getByRole('option', { name: 'California' });
  fireEvent.change(screen.getByLabelText('STATE / PROVINCE / REGION'), { target: { value: california.value } });
  await screen.findByRole('option', { name: 'Los Angeles' });
  fireEvent.change(screen.getByLabelText('CITY'), { target: { value: 'Los Angeles' } });

  fireEvent.change(screen.getByLabelText('COUNTRY'), { target: { value: 'PH' } });
  expect(screen.getByLabelText('STATE / PROVINCE / REGION')).toHaveValue('');
  expect(screen.getByRole('option', { name: 'Cebu' })).toBeInTheDocument();
  expect(screen.getByLabelText('CITY')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('STATE / PROVINCE / REGION'), { target: { value: '__other__' } });
  expect(document.getElementById('shippingRegionManual')).toBeInTheDocument();
  expect(screen.getByLabelText('CITY').tagName).toBe('INPUT');
});

test('wishlist saves games and hardware and moves items into the cart', () => {
  const { unmount } = render(<App />);
  const gameCard = screen.getByRole('heading', { name: 'Towers VS Zombies' }).closest('article');
  fireEvent.click(within(gameCard).getByRole('button', { name: '♥ Wishlist' }));
  expect(window.localStorage.getItem('tadpole-wishlist')).toContain('neon-drift');

  const hardwareCard = screen.getByRole('heading', { name: 'Controller' }).closest('article');
  fireEvent.click(within(hardwareCard).getByRole('button', { name: '♥ Add to Wishlist' }));
  unmount();
  navigateTo('?wishlist');
  render(<App />);

  expect(screen.getByRole('heading', { name: 'Wishlist' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Towers VS Zombies' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Controller' })).toBeInTheDocument();
  const gameWishlistItem = screen.getByRole('heading', { name: 'Towers VS Zombies' }).closest('article');
  fireEvent.click(within(gameWishlistItem).getByRole('button', { name: 'Add to Cart' }));
  chooseGamePurchase();
  expect(window.localStorage.getItem('retroCart')).toContain('neon-drift');
  expect(window.localStorage.getItem('retroCart')).toContain('"copyFormat":"digital"');
  expect(window.localStorage.getItem('tadpole-wishlist')).not.toContain('neon-drift');
});

test('opens a hardware detail page with specifications', () => {
  const { unmount } = render(<App />);
  expect(screen.getByRole('link', { name: 'Gaming Console' })).toHaveAttribute('href', '?hardware=gaming-console');
  unmount();
  navigateTo('?hardware=gaming-console');
  render(<App />);

  expect(screen.getByRole('heading', { name: 'Gaming Console' })).toBeInTheDocument();
  expect(screen.getByText('4.3-inch color LCD')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Ratings & Reviews' })).toBeInTheDocument();
  expect(screen.getByText(/product artwork is an illustration/i)).toBeInTheDocument();
});

test('submits hardware ratings and comments and calculates the average', () => {
  window.history.replaceState({}, '', '/?hardware=controller');
  const { unmount } = render(<App />);

  fireEvent.change(screen.getByLabelText('YOUR NAME'), { target: { value: 'ArcadeFan' } });
  fireEvent.click(screen.getByRole('radio', { name: '5 stars' }));
  fireEvent.change(screen.getByLabelText('YOUR REVIEW'), { target: { value: 'Comfortable and responsive.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Post Review' }));

  expect(screen.getByText('Thanks! Your review has been posted on this browser.')).toBeInTheDocument();
  expect(screen.getByText(/5\.0 out of 5 based on 1 review/)).toBeInTheDocument();
  expect(screen.getByText('Comfortable and responsive.')).toBeInTheDocument();
  expect(JSON.parse(window.localStorage.getItem('tadpole-hardware-reviews-controller'))[0]).toMatchObject({
    name: 'ArcadeFan',
    rating: 5,
    comment: 'Comfortable and responsive.',
  });

  unmount();
  render(<App />);
  expect(screen.getByText('Comfortable and responsive.')).toBeInTheDocument();
  expect(screen.getByText(/5\.0 out of 5 based on 1 review/)).toBeInTheDocument();
});

test('checkout requires a payment selection and preserves cart when signed out', () => {
  render(<App />);
  const gameCard = screen.getByRole('heading', { name: 'Towers VS Zombies' }).closest('article');
  addGameToCart(gameCard);
  cartPage();

  expect(screen.queryByRole('link', { name: '← Continue Shopping' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Tadpole home' })).toHaveAttribute('href', '/');
  fireEvent.click(screen.getByRole('button', { name: 'Proceed to Checkout' }));
  expect(screen.getByText('Select a payment method to continue.')).toBeInTheDocument();
  expect(window.localStorage.getItem('retroCart')).toContain('neon-drift');
  fireEvent.click(screen.getByRole('radio', { name: 'Visa' }));
  expect(screen.queryByRole('heading', { name: 'Shipping Address' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Proceed to Checkout' }));
  expect(window.location.search).toBe('?auth');
  expect(window.localStorage.getItem('retroCart')).toContain('neon-drift');
});

test('saves a customizable player profile', () => {
  saveTestAccount();
  window.history.replaceState({}, '', '/?profile');
  render(<App />);

  expect(screen.queryByRole('link', { name: '← Back to Store' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Tadpole home' })).toHaveAttribute('href', '/');
  expect(screen.getByText('PLAYER ID')).toBeInTheDocument();
  expect(screen.getByText('TestPlayer')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
  fireEvent.change(screen.getByLabelText('PLAYER NAME'), { target: { value: 'Pixel Frog' } });
  fireEvent.change(screen.getByLabelText('DESCRIPTION'), { target: { value: 'High score hunter.' } });
  fireEvent.click(screen.getByRole('radio', { name: '🚀' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Neon blue' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

  expect(screen.getByRole('heading', { name: 'Pixel Frog' })).toBeInTheDocument();
  expect(screen.getByText('High score hunter.')).toBeInTheDocument();
  const savedAccount = JSON.parse(window.localStorage.getItem('tadpole-demo-accounts')).testplayer;
  expect(savedAccount.profile).toMatchObject({
    name: 'Pixel Frog',
    bio: 'High score hunter.',
    avatar: '🚀',
    accent: '#4cc9f0',
  });
});

test('shows earned game badges in the profile showcase', () => {
  saveTestAccount({ badges: ['demo-lost-caves'] });
  window.history.replaceState({}, '', '/?profile');
  render(<App />);

  const profile = document.querySelector('.profile-page');
  expect(within(profile).getByRole('heading', { name: 'Cave Scout' })).toBeInTheDocument();
  expect(within(profile).getByText('1 BADGE')).toBeInTheDocument();
});

test('opens the demo page from the game query parameter', () => {
  saveTestAccount();
  window.history.replaceState({}, '', '/?game=lost-caves');
  render(<App />);

  expect(screen.getByRole('heading', { name: 'Lost Caves' })).toBeInTheDocument();
  expect(screen.getByText(/precision platformer with procedural cave systems/i)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Comments' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Start Demo' }));
  expect(screen.getByRole('button', { name: 'Achievement Earned' })).toBeDisabled();
  expect(JSON.parse(window.localStorage.getItem('tadpole-demo-accounts')).testplayer.badges).toContain('demo-lost-caves');
});

test('loads Towers VS Zombies in its responsive game window', () => {
  saveTestAccount();
  window.history.replaceState({}, '', '/?game=neon-drift');
  render(<App />);

  const gameFrame = screen.getByTitle('Towers VS Zombies playable demo');
  expect(gameFrame).toHaveAttribute('src', '/games/tower-defense/index.html');
  expect(gameFrame).toHaveAttribute('allowfullscreen');
  expect(gameFrame.parentElement).toHaveClass('arcade-screen--playable');
  expect(screen.queryByText('COMING SOON')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Earn Sample Badge' }));
  expect(screen.getByRole('button', { name: 'Achievement Earned' })).toBeDisabled();
  expect(JSON.parse(window.localStorage.getItem('tadpole-demo-accounts')).testplayer.badges).toContain('demo-neon-drift');
});

test('creates an account, signs out, and signs back in', async () => {
  const oldApplication = {
    id: 'old-application',
    roleId: 'game-developer',
    roleTitle: 'Game Developer',
    name: 'Old Player',
    email: 'old@example.com',
    coverNote: 'I build fun games.',
    submittedAt: '2026-01-01T12:00:00.000Z',
    status: 'accepted',
    reviewedAt: '2026-01-02T12:00:00.000Z',
  };
  window.localStorage.setItem('tadpole-job-applications', JSON.stringify([oldApplication]));
  window.localStorage.setItem(
    'tadpole-application-tracks',
    JSON.stringify([{ applicationId: oldApplication.id }]),
  );
  window.history.replaceState({}, '', '/?auth');
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'Create one' }));
  fireEvent.change(screen.getByLabelText('USERNAME'), { target: { value: 'NewPlayer' } });
  fireEvent.change(screen.getByLabelText('PASSWORD'), { target: { value: 'correct-horse-1' } });
  fireEvent.change(screen.getByLabelText('CONFIRM PASSWORD'), { target: { value: 'correct-horse-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

  const profileLink = await screen.findByRole('link', { name: 'Player profile' });
  expect(profileLink).toHaveAttribute('href', '?profile');
  const accounts = JSON.parse(window.localStorage.getItem('tadpole-demo-accounts'));
  expect(accounts.newplayer.passwordHash).not.toContain('correct-horse-1');
  expect(accounts.newplayer.passwordSalt).toHaveLength(32);
  expect(accounts.newplayer.createdAt).toBeTruthy();
  expect(window.localStorage.getItem('tadpole-active-user')).toBe('newplayer');

  navigateTo('?notifications');
  const welcomeTitle = screen.getByText('Welcome to Tadpole!');
  expect(welcomeTitle).toBeInTheDocument();
  expect(screen.queryByText('Owner message (Demo): You’re accepted as Game Developer')).not.toBeInTheDocument();
  const welcomeCard = welcomeTitle.closest('details');
  expect(welcomeCard).toHaveClass('notification-card--unread');
  expect(screen.getByRole('link', { name: 'Notifications, 1 unread' })).toBeInTheDocument();
  fireEvent.click(welcomeTitle);
  expect(welcomeCard).not.toHaveClass('notification-card--unread');
  expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();

  navigateTo('?profile');
  fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
  expect(screen.queryByRole('link', { name: 'Player profile' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Sign In' })).toBeInTheDocument();
  expect(window.localStorage.getItem('tadpole-active-user')).toBeNull();

  navigateTo('?auth');
  fireEvent.change(screen.getByLabelText('USERNAME'), { target: { value: 'newplayer' } });
  fireEvent.change(screen.getByLabelText('PASSWORD'), { target: { value: 'incorrect-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
  expect(await screen.findByText('Username or password is incorrect.')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('PASSWORD'), { target: { value: 'correct-horse-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

  expect(await screen.findByRole('link', { name: 'Player profile' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
});
