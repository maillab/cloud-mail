<template>
  <el-tooltip :content="label" placement="bottom" :disabled="!canHover" :show-after="300" :enterable="false">
    <slot />
  </el-tooltip>
</template>

<script setup lang="ts">
import {useMediaQuery} from '@vueuse/core'

defineProps({label: {type: String, required: true}})
const canHover = useMediaQuery('(min-width: 1025px) and (hover: hover) and (pointer: fine)')
</script>
