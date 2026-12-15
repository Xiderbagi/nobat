// Website-wide switches the owner sets in the admin screen.
export const getSetting = (db, key, fallback = null) => db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key)?.value ?? fallback;
export const setSetting = (db, key, value) => db.prepare('INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));

// Clinics launch first; "Salons and barbers" and "Spa and wellness" each go live with their own switch.
export const salonsOn = (db) => getSetting(db, 'salons_on', '1') === '1';
// Before spa had its own switch, "salons off" also meant spa off, so that stays the starting point.
export const spaOn = (db) => getSetting(db, 'spa_on', salonsOn(db) ? '1' : '0') === '1';
export const launch = (db) => ({ salons: salonsOn(db), spa: spaOn(db) });

// Whether a search category is live: clinic ones always; spa with the spa switch; the other salon ones with the salons switch.
export const categoryLive = (key, kind, live) => kind === 'clinic' || (key === 'spa' ? live.spa : live.salons);
// Whether a business shows in search: a spa shows when spa is live, any other salon or barber when salons are live.
export const businessLive = (kind, categories, live) => kind === 'clinic'
  || (live.spa && categories.includes('spa'))
  || (live.salons && (!categories.length || categories.some((c) => c !== 'spa')));
