import { describe, it, expect, vi, afterEach } from 'vitest';
import cryptoUtils from '../src/utils/crypto-utils.js';

const CHARSET_REGEX = /^[A-Za-z0-9]+$/;

afterEach(() => {
	vi.restoreAllMocks();
});

describe('cryptoUtils.genRandomPwd', () => {
	it('keeps the default length of 8 and the 62-character alphanumeric charset', () => {
		for (let i = 0; i < 50; i++) {
			const pwd = cryptoUtils.genRandomPwd();
			expect(pwd).toHaveLength(8);
			expect(pwd).toMatch(CHARSET_REGEX);
		}
	});

	it('honors a custom length', () => {
		expect(cryptoUtils.genRandomPwd(16)).toHaveLength(16);
		expect(cryptoUtils.genRandomPwd(32)).toMatch(CHARSET_REGEX);
		expect(cryptoUtils.genRandomPwd(32)).toHaveLength(32);
	});

	it('uses crypto.getRandomValues instead of Math.random', () => {
		const getRandomValues = vi.spyOn(crypto, 'getRandomValues');
		const mathRandom = vi.spyOn(Math, 'random');

		const pwd = cryptoUtils.genRandomPwd(16);

		expect(pwd).toHaveLength(16);
		expect(getRandomValues).toHaveBeenCalled();
		expect(mathRandom).not.toHaveBeenCalled();
	});

	it('does not produce a constant password when Math.random is constant', () => {
		vi.spyOn(Math, 'random').mockReturnValue(0);

		const passwords = new Set();
		for (let i = 0; i < 20; i++) {
			passwords.add(cryptoUtils.genRandomPwd(16));
		}

		expect(passwords.size).toBeGreaterThan(1);
		expect(passwords.has('AAAAAAAAAAAAAAAA')).toBe(false);
	});
});
