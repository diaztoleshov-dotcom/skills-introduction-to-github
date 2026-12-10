const env = process.env;

export function createGoogleAuth() {
  const config = {
    apiKey: env.FIREBASE_API_KEY || '',
    authDomain: env.FIREBASE_AUTH_DOMAIN || '',
    projectId: env.FIREBASE_PROJECT_ID || '',
    appId: env.FIREBASE_APP_ID || '',
    storageBucket: env.FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: env.FIREBASE_MESSAGING_SENDER_ID || '',
    measurementId: env.FIREBASE_MEASUREMENT_ID || '',
  };
  const configured = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);

  async function verifyIdToken(idToken) {
    if (!configured) throw new Error('FIREBASE_NOT_CONFIGURED');
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(config.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!response.ok) throw new Error('GOOGLE_TOKEN_INVALID');
    const data = await response.json().catch(() => ({}));
    const account = data.users?.[0];
    if (!account) throw new Error('GOOGLE_TOKEN_INVALID');
    const providers = (account.providerUserInfo || []).map((p) => p.providerId);
    if (!providers.includes('google.com')) throw new Error('GOOGLE_PROVIDER_REQUIRED');
    return account;
  }

  const publicConfig = () => ({
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    appId: config.appId,
    ...(config.storageBucket ? { storageBucket: config.storageBucket } : {}),
    ...(config.messagingSenderId ? { messagingSenderId: config.messagingSenderId } : {}),
    ...(config.measurementId ? { measurementId: config.measurementId } : {}),
  });

  return { configured, publicConfig, verifyIdToken };
}

export function googleProfile(account) {
  const email = String(account.email || '').trim().toLowerCase();
  return {
    googleId: account.localId,
    email,
    name: String(account.displayName || email.split('@')[0] || 'Гость KokTaxi').trim(),
    photo: account.photoUrl || null,
  };
}
