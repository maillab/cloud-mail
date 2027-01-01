const result = {
	ok<T = null>(data?: T) {
		return { code: 200, message: 'success', data: data ? data : null };
	},
	fail(message: string, code = 500) {
		return { code, message };
	}
};
export default result;
