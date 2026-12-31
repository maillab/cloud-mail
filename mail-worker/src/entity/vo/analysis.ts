// 仪表盘的总量、趋势与发件人分布。
export interface DayCountVo {
	date: string;
	total: number;
}

export interface AnalysisVo {
	numberCount: {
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
	};
	userDayCount: DayCountVo[];
	receiveRatio: { nameRatio: { name: string; total: number }[] };
	emailDayCount: { receiveDayCount: DayCountVo[]; sendDayCount: DayCountVo[] };
	daySendTotal: number;
}
