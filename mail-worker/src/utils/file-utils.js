const fileUtils = {
	getExtFileName(filename) {
		try {
			const index = filename.lastIndexOf('.');
			return index !== -1 ? filename.slice(index) : '';
		} catch (e) {
			return ''
		}
	},

	async getBuffHash(buff) {
		const hashBuffer = await crypto.subtle.digest('SHA-256', buff);
		const hashArray = Array.from(new Uint8Array(hashBuffer));
		return hashArray.slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
	},

	base64ToUint8Array(base64) {
		if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(base64);
		const binaryStr = atob(base64);
		const len = binaryStr.length;
		const bytes = new Uint8Array(len);
		for (let i = 0; i < len; i++) {
			bytes[i] = binaryStr.charCodeAt(i);
		}
		return bytes;
	},

	decodeDataUrl(base64Data) {
		const match = base64Data.match(/^data:(image|jpeg|video)\/([a-zA-Z0-9.+-]+);base64,/);
		if (!match) throw new Error('Invalid base64 data format');
		const [, type, ext] = match;
		const data = base64Data.slice(match[0].length);
		const bytes = this.base64ToUint8Array(data);
		return { name: type + '_' + Date.now() + '.' + ext, type: type + '/' + ext, bytes, data };
	}
};


export default fileUtils;

