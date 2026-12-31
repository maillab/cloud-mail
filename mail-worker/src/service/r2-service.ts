import { env } from '../hono/context';
import type { SettingVo } from '../entity/vo/setting';
import s3Service from './s3-service';
import settingService from './setting-service';
import kvObjService from './kv-obj-service';
import { publicFileHeaders } from '../utils/att-headers';

// 文件存储渠道选择。

function bucket() {
	const r2 = env().r2;
	if (!r2) throw new Error('R2 binding is not available');
	return r2;
}

const r2Service = {

	// 识别当前存储渠道。
	async storageType(): Promise<SettingVo['storageType']> {

		const setting = await settingService.query();
		const { bucket, endpoint, s3AccessKey, s3SecretKey } = setting;

		if (!!(bucket && endpoint && s3AccessKey && s3SecretKey)) {
			return 'S3';
		}

		if (env().r2) {
			return 'R2';
		}

		return 'KV';
	},

	// 写入存储对象。
	async putObj(key: string, content: string | ArrayBuffer | Uint8Array, metadata: R2HTTPMetadata): Promise<void> {

		const storageType = await this.storageType();

		if (storageType === 'KV') {
			await kvObjService.putObj(key, content, metadata);
		}

		if (storageType === 'R2') {
			await bucket().put(key, content, {
				httpMetadata: { ...metadata }
			});
		}

		if (storageType === 'S3') {
			await s3Service.putObj(key, content, metadata);
		}

	},

	// 读取存储对象。
	async getObj(key: string): Promise<Response | R2ObjectBody | null> {
		const storageType = await this.storageType();

		if (storageType === 'KV') {
			return await kvObjService.getObj(key);
		}

		if (storageType === 'R2') {
			return await bucket().get(key);
		}

		return s3Service.getObj(key);
	},

	/**
	 * Always returns a Response (or null if missing) so HTTP handlers
	 * can serve KV / R2 / S3 the same way.
	 */
	// 生成文件响应。
	async toObjResp(key: string): Promise<Response | null> {
		try {
			const storageType = await this.storageType();

			if (storageType === 'KV') {
				return await kvObjService.getObj(key);
			}

			if (storageType === 'R2') {
				const obj = await bucket().get(key);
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
				return await s3Service.getObj(key);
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
	async delete(key: string | string[]): Promise<void> {

		const storageType = await this.storageType();

		if (storageType === 'KV') {
			await kvObjService.deleteObj(key);
		}

		if (storageType === 'R2') {
			await bucket().delete(key);
		}

		if (storageType === 'S3'){
			await s3Service.deleteObj(key);
		}

	}

};
export default r2Service;
