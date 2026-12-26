import { translateProvider } from '../../const/translation-const';
import cloudflareAiProvider from './provider-cloudflare-ai';
import googleProvider from './provider-google';
import microsoftProvider from './provider-microsoft';
import deeplxProvider from './provider-deeplx';

const providers = {
	[translateProvider.CLOUDFLARE_AI]: cloudflareAiProvider,
	[translateProvider.GOOGLE]: googleProvider,
	[translateProvider.MICROSOFT]: microsoftProvider,
	[translateProvider.DEEPLX]: deeplxProvider
};

export function getTranslateProvider(providerId) {
	return providers[providerId] || null;
}

export {
	cloudflareAiProvider,
	googleProvider,
	microsoftProvider,
	deeplxProvider
};
