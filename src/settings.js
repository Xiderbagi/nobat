// Website-wide switches the owner sets in the admin screen.
export const getSetting = (db, key, fallback = null) => db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key)?.value ?? fallback;
export const setSetting = (db, key, value) => db.prepare('INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));

// Salons, barbers and spa can stay off the public website until they launch (clinics first).
export const salonsOn = (db) => getSetting(db, 'salons_on', '1') === '1';
