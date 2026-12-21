// KV holds only model output. D1 controls visibility and allows immediate revocation
// even if a KV replica still has an older value.
export async function readTranslation({ db, kv }, id, target, fingerprint) {
	const row = await db.prepare(`SELECT cache_key FROM translation_cache
		WHERE email_id = ? AND target = ? AND expires > unixepoch() ORDER BY rowid DESC LIMIT 1`)
		.bind(id, target).first();
	if (!row) return;
	const item = await kv.get(row.cache_key, { type: 'json' });
	if (item?.fingerprint === fingerprint) return item.output;
}

export async function saveTranslation({ db, kv }, id, target, fingerprint, output, days) {
	const key = 'mail-translation:' + crypto.randomUUID();
	const ttl = days * 86400;
	await kv.put(key, JSON.stringify({ fingerprint, output }), { expirationTtl: ttl });
	const [, inserted] = await db.batch([
		db.prepare('UPDATE translation_cache SET expires = 0 WHERE email_id = ? AND target = ?').bind(id, target),
		db.prepare(`INSERT INTO translation_cache(cache_key, email_id, target, expires)
			SELECT ?, email_id, ?, unixepoch() + ? FROM email WHERE email_id = ?`).bind(key, target, ttl, id)
	]);
	if (!inserted.meta.changes) await kv.delete(key);
}

export async function cleanTranslations({ db, kv }) {
	try {
		const { results } = await db.prepare('SELECT cache_key FROM translation_cache WHERE expires <= unixepoch() LIMIT 25').all();
		if (!results.length) return;
		await Promise.all(results.map(row => kv.delete(row.cache_key)));
		await db.prepare('DELETE FROM translation_cache WHERE cache_key IN (SELECT value FROM json_each(?))')
			.bind(JSON.stringify(results.map(row => row.cache_key))).run();
	} catch {
		// A failed KV removal can be retried by the scheduled worker.
		console.warn('Translation cache cleanup deferred');
	}
}
