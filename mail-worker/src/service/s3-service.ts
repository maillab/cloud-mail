import { type PutObjectCommandInput, S3Client, PutObjectCommand, DeleteObjectsCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import settingService from './setting-service';
import domainUtils from '../utils/domain-uitls';
import { settingConst } from '../const/entity-const';
import { publicFileHeaders } from '../utils/att-headers';

// S3 文件存储。

const s3Service = {

	// 写入文件和元数据。
	async putObj(key: string, content: string | ArrayBuffer | Uint8Array, metadata: R2HTTPMetadata): Promise<void> {

		const client = await this.client();

		const { bucket } = await settingService.query();

		const obj: PutObjectCommandInput = { Bucket: bucket, Key: key, Body: content instanceof ArrayBuffer ? new Uint8Array(content) : content,
			CacheControl: metadata.cacheControl
		}

		if (metadata.cacheControl) {
			obj.CacheControl = metadata.cacheControl
		}

		if (metadata.contentDisposition) {
			obj.ContentDisposition = metadata.contentDisposition
		}

		if (metadata.contentType) {
			obj.ContentType = metadata.contentType
		}

		await client.send(new PutObjectCommand(obj))
	},

	// 批量删除文件。
	async deleteObj(keys: string | string[]): Promise<void> {

		if (typeof keys === 'string') {
			keys = [keys];
		}

		if (keys.length === 0) {
			return;
		}

		const client = await this.client();
		const { bucket } = await settingService.query();


		client.middlewareStack.add(
			(next) => async (args) => {

				const request = args.request as { body: string; headers: Record<string, string> };
				const body = request.body;

				// 计算 MD5 校验和并转换为 Base64 编码
				const encoder = new TextEncoder();
				const data = encoder.encode(body);

				// 使用 Web Crypto API 计算 MD5 校验和
				const hashBuffer = await crypto.subtle.digest('MD5', data);
				const hashArray = new Uint8Array(hashBuffer);
				const contentMD5 = btoa(String.fromCharCode(...hashArray));

				request.headers["Content-MD5"] = contentMD5;

				return next(args);
			},
			{ step: "build", name: "inspectRequestMiddleware" }
		);


		await client.send(
			new DeleteObjectsCommand({
				Bucket: bucket,
				Delete: {
					Objects: keys.map(key => ({ Key: key }))
				}
			})
		);
	},

	// 构建文件下载响应。
	async getObj(key: string): Promise<Response> {
		const client = await this.client();
		const { bucket } = await settingService.query();
		const result = await client.send(new GetObjectCommand({
			Bucket: bucket,
			Key: key
		}));

		return new Response(result.Body, {
			headers: publicFileHeaders({
				contentType: result.ContentType,
				contentDisposition: result.ContentDisposition
			})
		});
	},


	// 创建存储客户端。
	async client(): Promise<S3Client> {
		const { region, endpoint, s3AccessKey, s3SecretKey, forcePathStyle } = await settingService.query();
		return new S3Client({
			region: region || 'auto',
			endpoint: domainUtils.toOssDomain(endpoint) || undefined,
			forcePathStyle: forcePathStyle === settingConst.forcePathStyle.OPEN,
			credentials: {
				accessKeyId: s3AccessKey,
				secretAccessKey: s3SecretKey,
			}
		});
	}
}

export default s3Service
