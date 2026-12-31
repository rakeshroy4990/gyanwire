<script setup>
import { computed } from 'vue';
import { STATUS_LABELS } from '../../utils/deepAnalysisStatus.js';

const props=defineProps({
  status:{type:String,default:'unknown'},
  label:{type:String,default:''},
  provisional:Boolean,
});
const status=computed(()=>Object.hasOwn(STATUS_LABELS,props.status)?props.status:'unknown');
const icons={positive:'✓',mixed:'◐',weak:'!',critical:'⚠',info:'i',forecast:'↗',unknown:'—'};
</script>
<template>
  <span class="da-status" :data-da-status="status" :data-provisional="provisional" :title="STATUS_LABELS[status]" role="img" :aria-label="STATUS_LABELS[status]+': '+(provisional && !/^Provisional\b/i.test(label)?'Provisional · ':'')+(label || STATUS_LABELS[status])">
    <span aria-hidden="true">{{ icons[status] }}</span>
    <span>{{ provisional && !/^Provisional\b/i.test(label) ? 'Provisional · ' : '' }}{{ label || STATUS_LABELS[status] }}</span>
  </span>
</template>
