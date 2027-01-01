import { kv } from '../hono/context';
import { publicFileHeaders } from '../utils/att-headers';

// KV 对象存储。

const kvObjService = {

	// 保存文件和元数据。
	async putObj(key: string, content: string | ArrayBuffer | Uint8Array, metadata: R2HTTPMetadata): Promise<void> {
		await kv().put(key, content, { metadata: metadata });
	},

	// 批量移除文件。
	async deleteObj(keys: string | string[]): Promise<void> {

		if (typeof keys === 'string') {
			keys = [keys];
		}

		if (keys.length === 0) {
			return;
		}

		await Promise.all(keys.map( key => kv().delete(key)));
	},

	// 读取文件与响应头。
	async getObj(key: string): Promise<Response | null> {
		const obj = await kv().getWithMetadata<R2HTTPMetadata>(key, { type: "arrayBuffer"});
		if (!obj.value) {
			return null;
		}

		return new Response(obj.value, {
			headers: publicFileHeaders({
				contentType: obj.metadata?.contentType,
				contentDisposition: obj.metadata?.contentDisposition
			})
		});
	},

	// 构建文件响应。
	async toObjResp(key: string): Promise<Response | null> {

		return await this.getObj(key);

	}

};

export default kvObjService;
