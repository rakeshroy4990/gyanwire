<script setup>
defineProps({
  lines: { type: Array, default: () => [] },
  money: { type: Function, required: true },
});
</script>

<template>
  <details v-if="lines.length" class="portfolio-margins">
    <summary>Margin used</summary>
    <table>
      <caption class="sr-only">Margin used</caption>
      <thead>
        <tr>
          <th scope="col">Book</th>
          <th scope="col">Used</th>
          <th scope="col">Net</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="line in lines" :key="line.book">
          <th scope="row">{{ line.label }}</th>
          <td>{{ line.used == null ? '—' : money(line.used) }}</td>
          <td>{{ line.net == null ? '—' : money(line.net) }}</td>
        </tr>
      </tbody>
    </table>
  </details>
</template>
