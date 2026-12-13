
import * as echarts from 'echarts/core';

import { BarChart,PieChart,LineChart,GaugeChart} from 'echarts/charts';
// 引入標題，提示框，直角座標系，資料集，內置資料轉換器組件，組件後綴都為 Component
import {
    TooltipComponent,
    GridComponent,
} from 'echarts/components';
// 標籤自動佈局、全局過渡動畫等特性
// 引入 Canvas 渲染器，注意引入 CanvasRenderer 或者 SVGRenderer 是必須的一步
import { CanvasRenderer } from 'echarts/renderers';
import { LegendComponent } from 'echarts/components';
// 註冊必須的組件
echarts.use([
    GaugeChart,
    LegendComponent,
    PieChart,
    TooltipComponent,
    GridComponent,
    BarChart,
    LineChart,
    CanvasRenderer
]);

export default echarts