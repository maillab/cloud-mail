<template>
  <div class="percent">
    <Icon icon="line-md:loading-loop" width="18" height="18" />
    <div>
      <span v-if="value != null" style="margin-right: 5px">{{value}}%</span>
      <span>{{desc}}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
import {Icon} from "@iconify/vue";
defineProps({
  value: [Number,String],
  desc: [String]
})
</script>

<style scoped lang="scss">
.percent {
  display: flex;
  gap: 10px;
}
</style>