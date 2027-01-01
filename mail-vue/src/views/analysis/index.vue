<template>
  <div v-if="analysisLoading" class="analysis-loading">
    <loading/>
  </div>
  <el-scrollbar v-else class="analysis-scroll" style="height: 100%;">
    <div class="analysis" :key="boxKey">
      <header class="dashboard-heading"><h1>{{ $t('analytics') }}</h1><p>{{ locale === 'zh' ? '邮件与用户动态，一目了然。' : 'A clear view of your mail activity and community.' }}</p></header>
      <div class="number">
        <div class="number-item">
          <div class="top">
            <div class="left">
              <div>{{ $t('totalReceived') }}</div>
              <div>
                <el-statistic :formatter="Math.round" :value="receiveData"/>
              </div>
            </div>
          </div>
          <div class="delete-ratio">
            <div>{{ $t('active') }} <span class="normal">{{ numberCount.normalReceiveTotal }}</span></div>
            <div>{{ $t('deleted') }} <span class="deleted">{{ numberCount.delReceiveTotal }}</span></div>
          </div>
        </div>
        <div class="number-item">
          <div class="top">
            <div class="left">
              <div>{{ $t('totalSent') }}</div>
              <div>
                <el-statistic :formatter="Math.round" :value="sendData"/>
              </div>
            </div>
          </div>
          <div class="delete-ratio">
            <div>{{ $t('active') }} <span class="normal">{{ numberCount.normalSendTotal }}</span></div>
            <div>{{ $t('deleted') }} <span class="deleted">{{ numberCount.delSendTotal }}</span></div>
          </div>
        </div>
        <div class="number-item">
          <div class="top">
            <div class="left">
              <div>{{ $t('totalMailboxes') }}</div>
              <div>
                <el-statistic :formatter="Math.round" :value="accountData"/>
              </div>
            </div>
          </div>
          <div class="delete-ratio">
            <div>{{ $t('active') }} <span class="normal">{{ numberCount.normalAccountTotal }}</span></div>
            <div>{{ $t('deleted') }} <span class="deleted">{{ numberCount.delAccountTotal }}</span></div>
          </div>
        </div>
        <div class="number-item">
          <div class="top">
            <div class="left">
              <div>{{ $t('totalUsers') }}</div>
              <div>
                <el-statistic :formatter="Math.round" :value="userData"/>
              </div>
            </div>
          </div>
          <div class="delete-ratio">
            <div>{{ $t('active') }} <span class="normal">{{ numberCount.normalUserTotal }}</span></div>
            <div>{{ $t('deleted') }} <span class="deleted">{{ numberCount.delUserTotal }}</span></div>
          </div>
        </div>
      </div>
      <div class="picture">
        <div class="picture-item">
          <div class="title" style="display: flex;justify-content: space-between;">
            <span>{{ $t('emailSource') }}</span>
            <span class="source-button" v-if="false">
              <el-radio-group v-model="checkedSourceType">
                <el-radio-button label="发件人" value="sender"/>
                <el-radio-button label="邮箱" value="email"/>
              </el-radio-group>
            </span>
          </div>
          <div class="sender-pie">

          </div>
        </div>
        <div class="picture-item">
          <div class="title">{{ $t('userGrowth') }}</div>
          <div class="increase-line">

          </div>
        </div>
      </div>
      <div class="picture-cs">
        <div class="picture-cs-item">
          <div class="title">{{ $t('emailGrowth') }}</div>
          <div class="email-column"></div>
        </div>
        <div class="picture-cs-item">
          <div class="title">{{ $t('sentToday') }}</div>
          <div class="send-count"></div>
        </div>
      </div>
    </div>
  </el-scrollbar>
</template>

<script setup lang="ts">
import {useTransition} from "@vueuse/core";
import {defineOptions, nextTick, onBeforeUnmount, onActivated, onDeactivated, onMounted, reactive, ref, watch, computed} from "vue";
import echarts from "@/echarts/index";
import dayjs from "dayjs";
import {analysisEcharts} from "@/request/analysis";
import {useUiStore} from "@/store/ui";
import {debounce} from "lodash-es";
import loading from "@/components/loading/index.vue";
import {useRoute} from "vue-router";
import {useI18n} from 'vue-i18n';

type Chart = ReturnType<typeof echarts.init>
type TooltipItem = {marker: string; name: string; value: number; percent: number; seriesName: string}

defineOptions({
  name: 'analysis'
})

const {t, locale} = useI18n();
const route = useRoute();
const uiStore = useUiStore()
const checkedSourceType = ref('sender')
const receiveTotal = ref(0)
const sendTotal = ref(0)
const accountTotal = ref(0)
const userTotal = ref(0)
const analysisLoading = ref(true)

const numberCount = reactive({
  normalReceiveTotal: 0,
  normalSendTotal: 0,
  normalAccountTotal: 0,
  normalUserTotal: 0,
  delReceiveTotal: 0,
  delSendTotal: 0,
  delAccountTotal: 0,
  delUserTotal: 0
})


const receiveData = useTransition(receiveTotal, {
  duration: 1500,
})

const sendData = useTransition(sendTotal, {
  duration: 1500,
})

const accountData = useTransition(accountTotal, {
  duration: 1500,
})

const userData = useTransition(userTotal, {
  duration: 1500,
})

const senderData = ref<{name: string; value: number}[]>([])
const userLineData = reactive({
  xdata: [] as string[],
  sdata: [] as number[]
})

const emailColumnData = {
  receiveData: [] as number[],
  sendData: [] as number[],
  daysData: [] as string[]
}

const topic = computed(() => {
  const dark = uiStore.dark
  return {
    color: dark ? '#e6eaf2' : '#20232b',
    background: dark ? '#202630' : '#ffffff',
    borderColor: dark ? '#202630' : '#ffffff',
    scaleLineColor: dark ? '#363e4b' : '#e4e8ef',
    crossColor: dark ? '#97a4ba' : '#a0aabd',
    axisColor: dark ? '#a7b2c5' : '#727b8b',
    splitLineColor: dark ? '#363e4b' : '#edf0f5',
    gaugeSplitLine: dark ? '#a7b2c5' : '#727b8b',
    containerBackground: dark ? '#363e4b' : '#edf1f7',
    accent: dark ? '#9bbcff' : '#2563eb',
    secondary: dark ? '#70c6b4' : '#329b87',
    areaStart: dark ? 'rgba(155,188,255,0.18)' : 'rgba(37,99,235,0.14)',
    areaEnd: dark ? 'rgba(155,188,255,0.01)' : 'rgba(37,99,235,0.01)',
    palette: dark ? ['#9bbcff', '#70c6b4', '#dfb574', '#df9ea7', '#b4a6e0', '#99a9bf'] : ['#2563eb', '#329b87', '#c99643', '#c77281', '#9275c8', '#8192aa'],
  }
})
let daySendTotal = 0
let leaveWidth = 0
let senderPie: Chart | null = null
let increaseLine: Chart | null = null
let emailColumn: Chart | null = null
let sendGauge: Chart | null = null
let first = true
let boxKey = ref(0)
let analysisDark = uiStore.dark

onMounted(() => {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  analysisEcharts(timeZone).then(data => {
    receiveTotal.value = data.numberCount.receiveTotal
    sendTotal.value = data.numberCount.sendTotal
    accountTotal.value = data.numberCount.accountTotal
    userTotal.value = data.numberCount.userTotal
    numberCount.normalReceiveTotal = data.numberCount.normalReceiveTotal
    numberCount.normalSendTotal = data.numberCount.normalSendTotal
    numberCount.normalAccountTotal = data.numberCount.normalAccountTotal
    numberCount.normalUserTotal = data.numberCount.normalUserTotal
    numberCount.delReceiveTotal = data.numberCount.delReceiveTotal
    numberCount.delSendTotal = data.numberCount.delSendTotal
    numberCount.delAccountTotal = data.numberCount.delAccountTotal
    numberCount.delUserTotal = data.numberCount.delUserTotal
    senderData.value = data.receiveRatio.nameRatio.map(item => {
      return {
        name: item.name || ' ',
        value: item.total
      }
    })

    userLineData.xdata = data.userDayCount.map(item => dayjs(item.date).format("M.D"));
    userLineData.sdata = data.userDayCount.map(item => item.total)

    emailColumnData.daysData = data.emailDayCount.receiveDayCount.map(item => dayjs(item.date).format("M.D"))
    emailColumnData.receiveData = data.emailDayCount.receiveDayCount.map(item => item.total)
    emailColumnData.sendData = data.emailDayCount.sendDayCount.map(item => item.total)
    daySendTotal = data.daySendTotal
    analysisLoading.value = false
    initPicture();
    first = false
  })

})

const widthChange = debounce(initPicture, 500, {
  leading: false,
  trailing: true
})


watch(() => [uiStore.asideShow, uiStore.asideCollapse], () => {
  if (window.innerWidth > 1024) {
    widthChange()
  }
})

onActivated(() => {
  if (first) return
  if (window.innerWidth !== leaveWidth && leaveWidth !== 0) {
    widthChange()
  } else if (!senderPie) {
    widthChange()
  } else if (analysisDark !== uiStore.dark) {
    initPicture()
    analysisDark = uiStore.dark
  }
})

onDeactivated(() => {
  leaveWidth = window.innerWidth
})

function handleResize() {
  widthChange()
}
window.addEventListener('resize', handleResize)
onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  widthChange.cancel()
  chartVersion++
  ;[senderPie, increaseLine, emailColumn, sendGauge].forEach(chart => chart?.dispose())
})

watch(() => uiStore.dark, () => {
  if (route.name !== 'analysis') return
  analysisDark = uiStore.dark
  initPicture()
})

let chartVersion = 0
async function initPicture() {
  if (route.name !== 'analysis') return
  const version = ++chartVersion
  boxKey.value++
  await nextTick()
  if (version !== chartVersion || route.name !== 'analysis' || !document.querySelector('.sender-pie')) return
  createSenderPie()
  createIncreaseLine()
  createEmailColumnChart()
  createSendGauge()
}

const measureCtx = document.createElement('canvas').getContext('2d');
if (measureCtx) measureCtx.font = '12px sans-serif';

function truncateTextByWidth(text: string, maxWidth = 140) {
  if (!measureCtx) return text

  let width = measureCtx.measureText(text).width;
  if (width <= maxWidth) return text;

  let result = '';
  for (let i = 0; i < text.length; i++) {
    result += text[i];
    if (measureCtx.measureText(result + '…').width > maxWidth) {
      return result.slice(0, -1) + '…';
    }
  }
  return text;
}

function createSenderPie() {

  if (senderPie) {
    senderPie.dispose()
  }
  const container = document.querySelector<HTMLElement>(".sender-pie")
  if (!container) return
  const narrow = container.clientWidth < 360
  senderPie = echarts.init(container)
  let option = {
    tooltip: {
      trigger: 'item',
      textStyle: {
        color: topic.value.color
      },
      backgroundColor: topic.value.background,
      formatter: (params: TooltipItem) => {
        return `${params.marker} ${params.name}： ${params.value} (${params.percent}%)`;
      }
    },
    legend: {
      type: 'scroll',
      orient: narrow ? 'horizontal' : 'vertical',
      left: narrow ? 'center' : 16,
      top: narrow ? undefined : 'middle',
      bottom: narrow ? 10 : undefined,
      textStyle: {
        color: topic.value.color
      },
      formatter: function (name: string) {
        return truncateTextByWidth(name, narrow ? 80 : 120)
      }
    },
    series: [
      {
        data: senderData.value,
        name: '',
        type: 'pie',
        radius: narrow ? ['35%', '60%'] : ['40%', '64%'],
        center: narrow ? ['50%', '42%'] : ['68%', '48%'],
        avoidLabelOverlap: false,
        itemStyle: {
          borderRadius: 4,
          borderColor: topic.value.borderColor,
          borderWidth: 2
        },
        label: {
          show: false,
          position: 'outside', // 标签显示在外部
          formatter: '{d}%',  // 显示名称和占比
          color: '#333',
          fontSize: 14  // 设置字体大小
        },
        emphasis: {
          label: {
            show: false,
            fontSize: 40,
            fontWeight: 'bold'
          }
        },
        labelLine: {
          show: true
        },
        color: topic.value.palette // 添加符合主题的配色
      }
    ]
  }
  senderPie.setOption(option)
}

function createIncreaseLine() {

  if (increaseLine) {
    increaseLine.dispose()
  }

  const container = document.querySelector<HTMLElement>(".increase-line")
  if (!container) return
  increaseLine = echarts.init(container)

  let option = {
    tooltip: {
      trigger: 'axis', // 设置触发方式为 'axis'，在坐标轴上显示信息
      axisPointer: {
        type: 'cross', // 指示器的类型为交叉型，适用于折线图等
        crossStyle: {
          color: topic.value.crossColor// 设置指示器线的颜色
        },
        lineStyle: {
          color: topic.value.crossColor         // ← 竖线颜色
        },
        axis: 'x',
      },
      formatter: function (params: TooltipItem[]) {
        let result = ''
        params.forEach(item => {
          result = `${item.marker} ${t('growthTotalUsers')} ${item.value}`;
        });
        return result;
      },
      backgroundColor: topic.value.background,  // 设置背景颜色
      borderColor: topic.value.splitLineColor,      // 设置边框颜色
      borderWidth: 1,           // 设置边框宽度
      padding: 10,              // 设置内边距
      textStyle: {
        color: topic.value.color,          // 设置文字颜色
      }
    },
    grid: {
      top: '8%',
      right: '20',
      left: '35',
      bottom: '35'
    },
    xAxis: {
      type: 'category',
      data: userLineData.xdata,
      axisTick: {
        show: false,
        alignWithLabel: false,  // 刻度线与标签对齐,
        lineStyle: {
          color: topic.value.axisColor,
        }
      },
      axisPointer: {
        label: {
          show: false
        }
      },
      axisLine: {
        lineStyle: {
          color: topic.value.axisColor,
          width: 1,
          type: 'solid'
        }
      },
      axisLabel: {
        formatter: function (value: string, index: number) {
          if (index === 0) {
            return '      ' + value;
          }
          if (index === userLineData.xdata.length - 1) {
            return value + '   '
          }
          return value;
        },

      },
      boundaryGap: false,
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        margin: 5, // 增加y轴刻度数字与网格线之间的间距
      },
      boundaryGap: [0, 0.1],
      max: (params: {max: number}) => {
        if (params.max < 8) {
          return 10
        }
      },
      axisLine: {
        show: true,
        lineStyle: {
          color: topic.value.axisColor,
          width: 1,
        }
      },
      axisPointer: {
        label: {
          show: true,
          formatter: (e: {value: number}) => {
            return Math.round(e.value)
          }
        }
      },
      splitLine: {
        show: true, // 显示网格线
        lineStyle: {
          type: 'dashed', // 设置网格线为虚线
          color: topic.value.scaleLineColor   // 设置虚线的颜色
        }
      }
    },
    series: [
      {

        data: userLineData.sdata,
        type: 'line',
        smooth: 0.1,
        symbol: 'none',
        lineStyle: {
          color: topic.value.accent,
          width: 2.5
        },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            {
              offset: 0,
              color: topic.value.areaStart
            },
            {
              offset: 1,
              color: topic.value.areaEnd
            }
          ])
        },
        color: [topic.value.accent],
      }
    ]
  };
  increaseLine.setOption(option);

  const max = Math.max(10, ...userLineData.sdata)

  let left = 35

  if (max > 99) left = 42
  if (max > 999) left = 51
  if (max > 9999) left = 58
  if (max > 99999) left = 66

  increaseLine.setOption({
    grid: {
      left: left
    }
  });
}

function createEmailColumnChart() {

  if (emailColumn) {
    emailColumn.dispose()
  }

  const container = document.querySelector<HTMLElement>(".email-column")
  if (!container) return
  emailColumn = echarts.init(container)

  const option = {
    tooltip: {
      textStyle: {
        color: topic.value.color
      },
      backgroundColor: topic.value.background,
      formatter: function (params: TooltipItem) {
        params.marker
        return `${params.marker} ${params.seriesName}: ${params.value}`
      }
    },
    legend: {
      data: [t('emailReceived'), t('emailSent')],
      top: '0',
      textStyle: {
        color: topic.value.color,  // 图例文字颜色
      }
    },
    grid: {
      left: '18',
      right: '18',
      bottom: '15',
      top: '50',
      containLabel: true
    },
    xAxis: {
      type: 'category',
      data: emailColumnData.daysData,
      axisTick: {
        show: false,
      },
      axisLine: {
        show: true,
        lineStyle: {
          color: topic.value.axisColor,
          width: 1,
        }
      },
    },
    yAxis: {
      max: (params: {max: number}) => {
        if (params.max < 8) {
          return 10
        }
      },
      splitLine: {
        show: true,
        lineStyle: {
          color: topic.value.splitLineColor,  // ← 横线颜色
          type: 'solid',    // dashed=虚线，solid=实线
          width: 1
        }
      },
      axisLine: {
        show: true,
        lineStyle: {
          color: topic.value.axisColor,
          width: 0,
        }
      },
      type: 'value',
      boundaryGap: [0, 0.1],
    },
    series: [
      {
        name: t('emailReceived'),
        type: 'bar',
        stack: 'total', // 堆叠组标识（必须相同）
        barWidth: '60%',
        barMaxWidth: 30,
        emphasis: {
          itemStyle: {
            shadowBlur: 10,
            shadowColor: 'rgba(0,0,0,0.3)',
          }
        },
        data: emailColumnData.receiveData,
        itemStyle: {
          color: topic.value.accent,
        }
      },
      {
        name: t('emailSent'),
        type: 'bar',
        stack: 'total', // 堆叠组标识（必须相同）
        emphasis: {
          itemStyle: {
            shadowBlur: 10,
            shadowColor: 'rgba(0,0,0,0.3)'
          }
        },
        data: emailColumnData.sendData,
        itemStyle: {
          color: topic.value.secondary,
        }
      }
    ]
  };

  emailColumn.setOption(option);
}

function createSendGauge() {
  if (sendGauge) {
    sendGauge.dispose()
  }
  const container = document.querySelector<HTMLElement>(".send-count")
  if (!container) return
  sendGauge = echarts.init(container)
  let option = {
    tooltip: {
      textStyle: {
        color: topic.value.color
      },
      backgroundColor: topic.value.background
    },
    series: [{
      name: t('sentToday'),
      type: 'gauge',
      max: daySendTotal >= 1000 ? 10000 : daySendTotal >= 100 ? 1000 : 100,
      // 进度条颜色（新增）
      progress: {
        show: true,
        roundCap: true,
        itemStyle: {
          color: topic.value.accent
        }
      },
      // 指针颜色（新增）
      pointer: {
        itemStyle: {
          color: topic.value.accent
        }
      },
      axisLabel: {
        color: topic.value.gaugeSplitLine,
      },
      // 轴线背景色（新增）
      axisLine: {
        roundCap: true,
        lineStyle: {
          color: [[1, topic.value.containerBackground]]
        }
      },
      splitLine: {
        lineStyle: {
          color: topic.value.gaugeSplitLine, // 大刻度线颜色
        }
      },
      // 刻度颜色（新增）
      axisTick: {
        lineStyle: {
          color: topic.value.axisColor
        }
      },
      // 中心文字颜色（新增）
      detail: {
        valueAnimation: true,
        formatter: '{value}',
        color: topic.value.color // 黑色文字
      },
      data: [{
        value: daySendTotal,
        name: t('total'),
        // 名称标签颜色（新增）
        title: {
          color: topic.value.color  // 灰色标签
        }
      }]
    }],
    color: [topic.value.accent]
  };
  sendGauge.setOption(option);
}


</script>
<style scoped lang="scss">
.analysis-loading, .analysis-scroll { height: 100%; min-height: 0; background: var(--mail-canvas); }
.analysis-loading { display: grid; place-items: center; width: 100%; }
.analysis { padding: 24px; display: grid; grid-auto-rows: min-content; gap: 24px; min-width: 0; max-width: 1600px; margin: 0 auto; }
.dashboard-heading h1 { font-size: 22px; font-weight: 600; letter-spacing: -.4px; color: var(--mail-ink); line-height: 1.4; }
.dashboard-heading p { margin-top: 6px; color: var(--mail-muted); font-size: 13px; line-height: 1.7; }
.number { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.number-item { min-width: 0; padding: 20px; border: 1px solid var(--mail-border); border-radius: 12px; background: var(--mail-surface); }
.top { display: flex; align-items: center; justify-content: space-between; }
.left { min-width: 0; display: grid; gap: 8px; }
.left > div:first-child { color: var(--mail-muted); font-size: 13px; }
.left :deep(.el-statistic__number) { color: var(--mail-ink); font-size: 30px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -.5px; }
.delete-ratio { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--mail-border); font-size: 12px; color: var(--mail-muted); }
.normal, .deleted { font-weight: 500; margin-left: 4px; font-variant-numeric: tabular-nums; }
.normal { color: var(--mail-ink); }
.deleted { color: var(--mail-muted); }
.picture, .picture-cs { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 24px; }
.picture-item, .picture-cs-item { min-width: 0; border: 1px solid var(--mail-border); border-radius: 12px; background: var(--mail-surface); overflow: hidden; }
.title { padding: 20px 24px 12px; color: var(--mail-ink); font-size: 14px; font-weight: 600; }
.sender-pie, .increase-line, .send-count, .email-column { height: 300px; width: 100%; }
@media(max-width:1279px) { .number { grid-template-columns: repeat(2,minmax(0,1fr)); } }
@media(max-width:900px) { .picture,.picture-cs { grid-template-columns: minmax(0,1fr); } }
@media(max-width:767px) {
 .analysis { padding: 22px 16px; gap: 20px; }
 .number { gap: 12px; }
 .number-item { padding: 18px 16px; }
 .left :deep(.el-statistic__number) { font-size: 26px; }
 .delete-ratio { gap: 8px; margin-top: 12px; }
 .picture, .picture-cs { gap: 20px; }
 .title { padding: 18px 20px 12px; }
 .sender-pie,.send-count { height: 270px; }
 .increase-line,.email-column { height: 280px; }
}
@media(max-width:380px) { .number { grid-template-columns: minmax(0,1fr); } }
</style>
