// Iterate lazily instead of retaining matches and promises for a whole HTML document.
export async function replaceAsync(input, regex, replace, batchSize = 16) {
	let cursor = 0;
	let result = '';
	const batch = [];
	async function flush() {
		const values = await Promise.all(batch.map(match => replace(...match)));
		for (let i = 0; i < batch.length; i++) {
			const match = batch[i];
			if (values[i] === match[0]) continue;
			result += input.slice(cursor, match.index) + values[i];
			cursor = match.index + match[0].length;
		}
		batch.length = 0;
	}
	for (const match of input.matchAll(regex)) {
		batch.push(match);
		if (batch.length === batchSize) await flush();
	}
	if (batch.length) await flush();
	return cursor ? result + input.slice(cursor) : input;
}
