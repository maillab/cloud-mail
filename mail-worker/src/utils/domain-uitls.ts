const domainUtils = {
	toOssDomain(domain?: string | null): string {

		if (!domain) {
			return '';
		}

		if (!domain.startsWith('http')) {
			return 'https://' + domain;
		}

		if (domain.endsWith("/")) {
			domain = domain.slice(0, -1);
		}

		return domain;
	}
}

export default domainUtils;
