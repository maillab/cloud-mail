export interface InboxShare {
	id: number;
	address: string;
	createdAt: number;
	expiresAt: number;
	token: string;
}

export interface SharedInbox {
	address: string;
	expiresAt: number;
	messages: {
		sender: string;
		subject: string;
		created: string;
		code: string;
		body: string;
		links: string[];
	}[];
}
