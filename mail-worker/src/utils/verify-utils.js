const verifyUtils = {
	isEmail(str) {
		if (typeof str !== 'string' || str.length > 254) return false;
		return /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]+@([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(str);
	},
	isDomain(str) {
		if (typeof str !== 'string' || str.length > 253) return false;
		return /^(?!:\/\/)([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(str);
	}
}

export default  verifyUtils
