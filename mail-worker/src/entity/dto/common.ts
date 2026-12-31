// 查询字符串中的数字在进入业务层后按需转换。
export type QueryNumber = number | string;

export interface PageDto {
	num?: QueryNumber;
	size?: QueryNumber;
}
