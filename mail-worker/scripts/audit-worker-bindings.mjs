// Read-only audit of how the deployed Worker stores its credentials.
//
// Prints each binding's NAME and TYPE only. It never prints a value: for a
// plain-text variable the Cloudflare API does return the value, so this script
// discards it before output. Run it before and after rotating, then keep the
// output (it is safe to share) with the rotation record.
//
//   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... WORKER_NAME=cloud-mail \
//     node scripts/audit-worker-bindings.mjs
//
// The token needs only "Workers Scripts: Read".

const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const worker = process.env.WORKER_NAME || 'cloud-mail';
if (!token || !account) {
	console.error('Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.');
	process.exit(2);
}

const SENSITIVE = /secret|password|token|key|credential/i;
const response = await fetch(
	`https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${encodeURIComponent(worker)}/settings`,
	{ headers: { authorization: `Bearer ${token}` } }
);
const body = await response.json();
if (!response.ok || !body.success) {
	console.error(`Cloudflare API error (${response.status}).`);
	process.exit(1);
}

let exposed = 0;
for (const binding of body.result.bindings ?? []) {
	if (!['plain_text', 'secret_text', 'json'].includes(binding.type)) continue;
	const looksSensitive = SENSITIVE.test(binding.name);
	const plain = binding.type !== 'secret_text';
	const flag = plain && looksSensitive ? 'EXPOSED (plain text, sensitive name)' : plain ? 'plain text' : 'encrypted secret';
	if (plain && looksSensitive) exposed++;
	console.log(`${binding.name.padEnd(28)} ${binding.type.padEnd(12)} ${flag}`);
}
console.log(exposed ? `\n${exposed} sensitive binding(s) are stored as plain text: rotate them.` : '\nNo sensitive plain-text bindings found.');
process.exit(exposed ? 3 : 0);
