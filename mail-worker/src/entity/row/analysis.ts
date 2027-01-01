// D1 汇总查询和按日分组的结果。
export interface DayCountRow {
	date: string;
	total: number;
}

export interface NumberCountRow {
	receiveTotal: number;
	sendTotal: number;
	delReceiveTotal: number;
	delSendTotal: number;
	normalReceiveTotal: number;
	normalSendTotal: number;
	userTotal: number;
	normalUserTotal: number;
	delUserTotal: number;
	accountTotal: number;
	normalAccountTotal: number;
	delAccountTotal: number;
}
