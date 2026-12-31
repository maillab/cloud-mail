// 分页结果与用户维度的聚合计数。
export interface PageVo<T> {
	list: T[];
	total: number;
}

export interface UserCountVo {
	userId: number;
	count: number;
}
