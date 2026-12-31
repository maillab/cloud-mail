import type { SettingVo } from '../entity/vo/setting';
import type { ServiceContext } from '../hono/context';
import s3Service from './s3-service';
import settingService from './setting-service';
import kvObjService from './kv-obj-service';
import { publicFileHeaders } from '../utils/att-headers';

// 文件存储渠道选择。

const r2Service = {

	// 识别当前存储渠道。
	async storageType(c: ServiceContext): Promise<SettingVo['storageType']> {

		const setting = await settingService.query(c);
		const { bucket, endpoint, s3AccessKey, s3SecretKey } = setting;

		if (!!(bucket && endpoint && s3AccessKey && s3SecretKey)) {
			return 'S3';
		}

		if (c.env.r2) {
			return 'R2';
		}

		return 'KV';
	},

	// 写入存储对象。
	async putObj(c: ServiceContext, key: string, content: string | ArrayBuffer | Uint8Array, metadata: R2HTTPMetadata): Promise<void> {

		const storageType = await this.storageType(c);

		if (storageType === 'KV') {
			await kvObjService.putObj(c, key, content, metadata);
		}

		if (storageType === 'R2') {
			await c.env.r2.put(key, content, {
				httpMetadata: { ...metadata }
			});
		}

		if (storageType === 'S3') {
			await s3Service.putObj(c, key, content, metadata);
		}

	},

	// 读取存储对象。
	async getObj(c: ServiceContext, key: string): Promise<Response | R2ObjectBody | null> {
		const storageType = await this.storageType(c);

		if (storageType === 'KV') {
			return await kvObjService.getObj(c, key);
		}

		if (storageType === 'R2') {
			return await c.env.r2.get(key);
		}

		return s3Service.getObj(c, key);
	},

	/**
	 * Always returns a Response (or null if missing) so HTTP handlers
	 * can serve KV / R2 / S3 the same way.
	 */
	// 生成文件响应。
	async toObjResp(c: ServiceContext, key: string): Promise<Response | null> {
		try {
			const storageType = await this.storageType(c);

			if (storageType === 'KV') {
				return await kvObjService.getObj(c, key);
			}

			if (storageType === 'R2') {
				const obj = await c.env.r2.get(key);
				if (!obj) {
					return null;
				}
				return new Response(obj.body, {
					headers: publicFileHeaders({
						contentType: obj.httpMetadata?.contentType,
						contentDisposition: obj.httpMetadata?.contentDisposition
					})
				});
			}

			if (storageType === 'S3') {
				return await s3Service.getObj(c, key);
			}

			return null;
		} catch (e) {
			if (!e || typeof e !== 'object') {
				throw e;
			}
			const failure = e as { $metadata?: { httpStatusCode?: number }; name?: string; Code?: string; code?: string };
			const status = failure.$metadata?.httpStatusCode;
			const code = failure.name || failure.Code || failure.code;
			if (status === 404 || code === 'NoSuchKey' || code === 'NotFound') {
				return null;
			}
			throw e;
		}
	},

	// 删除存储对象。
	async delete(c: ServiceContext, key: string | string[]): Promise<void> {

		const storageType = await this.storageType(c);

		if (storageType === 'KV') {
			await kvObjService.deleteObj(c, key);
		}

		if (storageType === 'R2') {
			await c.env.r2.delete(key);
		}

		if (storageType === 'S3'){
			await s3Service.deleteObj(c, key);
		}

	}

};
export default r2Service;
