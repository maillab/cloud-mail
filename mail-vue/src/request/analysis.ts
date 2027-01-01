import type { AnalysisDto } from '@entity/dto/analysis'
import type { AnalysisVo } from '@entity/vo/analysis'
import http from '@/axios/index'

export function analysisEcharts(timeZone: string) {
    return http.get<AnalysisVo>('/analysis/echarts',{params: {timeZone} satisfies AnalysisDto});
}