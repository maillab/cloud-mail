class BizError extends Error {
	constructor(message, code) {
		const translate = typeof message === 'function' ? message : null;
		super(translate ? translate() : message);
		this.translate = translate;
		this.code = code ? code : 501;
		this.name = 'BizError';
	}
}

export default BizError;
