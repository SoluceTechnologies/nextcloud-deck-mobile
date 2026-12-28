import i18n from '../../src/utils/i18n';

describe('i18n instance', () => {
  afterAll(async () => {
    await i18n.changeLanguage('en');
  });

  it('initializes with English and resolves a known key', () => {
    expect(i18n.t('setup.connect')).toBe('Connect');
  });

  it('switches to French when changeLanguage is called', async () => {
    await i18n.changeLanguage('fr');
    expect(i18n.t('setup.connect')).toBe('Se connecter');
  });

  it('switches to Japanese and resolves plural and interpolated keys', async () => {
    await i18n.changeLanguage('ja');
    expect(i18n.t('setup.connect')).toBe('接続');
    expect(i18n.t('boards.count', { count: 1 })).toBe('ボード 1件');
    expect(i18n.t('boards.count', { count: 3 })).toBe('ボード 3件');
    expect(i18n.t('board.cardCount', { count: 1 })).toBe('カード 1件');
    expect(i18n.t('board.cardCount', { count: 5 })).toBe('カード 5件');
    expect(i18n.t('today.overdueBanner', { count: 2 })).toBe('期限超過 2件');
    expect(i18n.t('setup.errors.connect', { msg: 'timeout' })).toBe('接続できませんでした: timeout');
  });

  it('interpolates variables', async () => {
    await i18n.changeLanguage('en');
    expect(i18n.t('setup.errors.connect', { msg: 'timeout' })).toBe('Could not connect: timeout');
  });

  it('falls back to English for a missing key in another language', async () => {
    await i18n.changeLanguage('fr');
    expect(i18n.t('settings.about.name')).toBe('Nextcloud Deck');
  });
});
