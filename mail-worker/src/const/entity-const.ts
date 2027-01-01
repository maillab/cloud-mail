export const timeSortConst = {
	DESC: 0,
	ASC: 1
} as const

export const userConst = {
	type: {
		ADMIN: 0
	},
	restoreType: {
		USER_ONLY: 0,
		WITH_MAIL: 1
	},
	status: {
		NORMAL: 0,
		BAN: 1
	}
} as const

export const accountConst = {
	allReceive: {
		CLOSE: 0,
		OPEN: 1
	}
} as const

export const roleConst = {
	isDefault: {
		CLOSE: 0,
		OPEN: 1
	},
	banEmailType: {
		ALL: 0,
		CONTENT: 1
	},
	sendType: {
		COUNT: 'count',
		DAY: 'day',
		INTERNAL: 'internal',
		BAN: 'ban'
	}
} as const

export const permConst = {
	type: {
		BUTTON: 2,
	}
} as const

export const emailConst = {
	TRASH: 2,
	type: {
		SEND: 1,
		RECEIVE: 0
	},
	status: {
		RECEIVE: 0,
		SENT: 1,
		DELIVERED: 2,
		BOUNCED: 3,
		COMPLAINED: 4,
		DELAYED: 5,
		NOONE: 7,
		FAILED: 8
	},
	isStar: {
		NO: 0,
		YES: 1
	},
	unread: {
		UNREAD: 0,
		READ: 1
	}
} as const

export const attConst = {
	status: {
		NORMAL: 0,
		UNUSED: 1
	},
	type: {
		ATT: 0,
		EMBED: 1
	}
} as const

export const verifyMode = {
	OPEN: 0,
	CLOSE: 1,
	COUNT: 2
} as const

export const settingConst = {
	autoRefresh: {
		OPEN: 2,
		CLOSE: 1
	},
	loginDomain: {
		SHOW: 0,
		HIDE: 1
	},
	notice: {
		OPEN: 0,
		CLOSE: 1
	},
	oauthSwitch: {
		OPEN: 0,
		CLOSE: 1
	},
	register: {
		OPEN: 0,
		CLOSE: 1,
	},
	regKey: {
		OPEN: 0,
		CLOSE: 1,
		OPTIONAL: 2,
	},
	receive: {
		OPEN: 0,
		CLOSE: 1,
	},
	send: {
		OPEN: 0,
		CLOSE: 1
	},
	addEmail: {
		OPEN: 0,
		CLOSE: 1
	},
	manyEmail: {
		OPEN: 0,
		CLOSE: 1,
	},
	registerVerify: verifyMode,
	loginVerify: verifyMode,
	addEmailVerify: verifyMode,
	forwardStatus: {
		OPEN: 0,
		CLOSE: 1,
	},
	tgBotStatus: {
		OPEN: 0,
		CLOSE: 1,
	},
	webhookStatus: {
		OPEN: 0,
		CLOSE: 1,
	},
	ruleType: {
		ALL: 0,
		RULE: 1
	},
	noRecipient: {
		OPEN: 0,
		CLOSE: 1,
	},
	kvStorage: {
		OPEN: 0,
		CLOSE: 1
	},
	forcePathStyle: {
		OPEN: 0,
		CLOSE: 1
	},
	aiCode: {
		OPEN: 0,
		CLOSE: 1
	},
	syncDelete: {
		OPEN: 0,
		CLOSE: 1
	},
	authRefresh: {
		OPEN: 1,
		CLOSE: 0
	}
} as const

export const verifyRecordType = {
	REG: 0,
	ADD: 1,
	LOGIN: 2,
} as const


export const isDel = {
	DELETE: 1,
	NORMAL: 0
} as const
