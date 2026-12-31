import { DrizzleQueryError } from 'drizzle-orm/errors';

// 只取第一行，避免把 Drizzle 的 params 和多行邮件正文写入 Workers Logs。
function safeMessage(error) {
	const message = typeof error === 'string' ? error : error?.message;
	if (typeof message !== 'string') return undefined;
	return message.split(/[\r\n]/, 1)[0]
		.replace(/\b(?:params?|authorization|cookie|password|token|secret|api[_-]?key|subject|body|content|验证码)\s*[:=].*/i, '[redacted]')
		.replace(/https?:\/\/\S+|\S+@\S+|Bearer\s+\S+|[\w-]{32,}/gi, '[redacted]')
		.replace(/'(?:''|[^'])*'/g, "'?'")
		.slice(0, 1024);
}

export function errorDetails(error) {
	// stack 的异常正文也可能包含 SQL 参数，只保留带源码位置的调用帧。
	const stack = typeof error?.stack === 'string' ? error.stack.split('\n')
		.filter(line => /^\s*at (?:async )?(?:[\w.$<>]+ \()?(?:[\w./-]+\.m?js:\d+:\d+\)?|Promise\.all \(index \d+\))\s*$/.test(line))
		.slice(0, 20).join('\n') : undefined;
	return {
		name: error instanceof DrizzleQueryError ? 'DrizzleQueryError' : error?.name || 'Error',
		message: safeMessage(error) || 'Unknown error',
		cause: safeMessage(error?.cause),
		rootCause: safeMessage(error?.cause?.cause),
		stack
	};
}
