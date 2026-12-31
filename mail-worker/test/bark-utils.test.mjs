import test from 'node:test';
import assert from 'node:assert/strict';
import {
	buildBarkEmailMessage,
	buildBarkTestMessage,
	normalizeBarkPushUrl,
	parseBarkPushUrls
} from '../src/utils/bark-utils.js';

test('normalizes full Bark push URLs copied from the app', () => {
	assert.equal(
		normalizeBarkPushUrl(' https://api.day.app/device-key-one/ '),
		'https://api.day.app/device-key-one'
	);
	assert.equal(
		normalizeBarkPushUrl('https://bark.example.com:18001/self-key-two/'),
		'https://bark.example.com:18001/self-key-two'
	);
	assert.equal(
		normalizeBarkPushUrl('https://bark.example.com/base/key-one'),
		'https://bark.example.com/base/key-one'
	);
	assert.throws(() => normalizeBarkPushUrl('http://api.day.app/key'), /barkInvalidPushUrl/);
	assert.throws(() => normalizeBarkPushUrl('https://user:pass@api.day.app/key'), /barkInvalidPushUrl/);
	assert.throws(() => normalizeBarkPushUrl('https://api.day.app/key?group=test'), /barkInvalidPushUrl/);
	assert.throws(() => normalizeBarkPushUrl('https://api.day.app/key#fragment'), /barkInvalidPushUrl/);
	assert.throws(() => normalizeBarkPushUrl('https://api.day.app/'), /barkInvalidPushUrl/);
	assert.throws(() => normalizeBarkPushUrl('https://api.day.app/push'), /barkInvalidPushUrl/);
});

test('parses multiple full Bark push URLs', () => {
	assert.deepEqual(
		parseBarkPushUrls('https://api.day.app/key-one/\nhttps://bark.example.com:18001/key-two,https://api.day.app/key-one'),
		['https://api.day.app/key-one', 'https://bark.example.com:18001/key-two']
	);
	assert.throws(() => parseBarkPushUrls('  '), /barkPushUrlsRequired/);
	assert.throws(
		() => parseBarkPushUrls(Array.from({ length: 21 }, (_, i) => `https://api.day.app/key-${i}`)),
		/barkPushUrlsInvalid/
	);
});

test('builds a privacy-preserving Bark email notification', () => {
	const message = buildBarkEmailMessage({
		subject: '  Your   login code ',
		toEmail: 'me@example.com',
		sendEmail: 'noreply@example.com',
		name: 'Example',
		text: 'private body',
		code: '123456'
	});
	assert.equal(message.title, 'Your login code');
	assert.equal(message.body, 'To: me@example.com\nFrom: Example <noreply@example.com>');
	assert.doesNotMatch(JSON.stringify(message), /123456|private body/);
	assert.equal(buildBarkTestMessage().title, 'Cloud Mail');
});
