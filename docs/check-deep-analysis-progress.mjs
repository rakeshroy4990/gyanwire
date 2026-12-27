import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, relative } from 'node:path'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFileSync(resolve(root, path), 'utf8')
const plan = read('docs/deep-analysis-runbook.md')
const ids = [...plan.matchAll(/^(?:- )?\*\*(\d\d-(?:[A-Z]|GATE))\*\*/gm)].map(m => m[1])
const gates = Array.from({length:25}, (_, i) => String(i+1).padStart(2,'0')+'-GATE')
assert.deepEqual(ids.filter(id => id.endsWith('-GATE')), gates)
assert.equal(ids.length, 127)
assert.equal(new Set(ids).size, ids.length)
function check(rows, getNote) {
  assert.equal(rows.length, ids.length, 'Missing or extra rows')
  let next, completed = 0
  const used = new Set()
  for (const [i, fields] of rows.entries()) {
    const [id, status, path, actual] = fields
    assert.equal(fields.length, 4)
    assert.equal(id, ids[i], 'Incorrect ID or order at '+ids[i])
    assert.ok(['PENDING','ACTIVE','BLOCKED','PASS'].includes(status), id+' invalid status')
    if (next) assert.equal(status, 'PENDING', id+' started before '+next)
    if (status !== 'PASS') next ??= id
    if (status === 'PASS' || status === 'BLOCKED') {
      assert.ok(actual.trim() && actual.trim() !== '-', id+' missing result')
      const folder = resolve(root, 'docs/deep-analysis-evidence', id.slice(0,2))
      const full = resolve(root, path)
      assert.ok(!relative(folder,full).startsWith('..') && !used.has(full), id+' invalid or repeated note')
      used.add(full)
      assert.ok(getNote(path).includes(id), id+' missing ID in note')
      if (status === 'PASS' && id.endsWith('-GATE')) completed++
    }
  }
  return {completed, next}
}
if (process.argv.includes('--self-test')) {
  const test = ids.map(id => [id,'PASS','docs/deep-analysis-evidence/'+id.slice(0,2)+'/'+id+'.md','fixture'])
  const note = path => path
  assert.equal(check(test,note).completed,25)
  assert.throws(()=>check(test.slice(1),note))
  assert.throws(()=>check(test,()=>''))
  const duplicate = structuredClone(test)
  duplicate[1] = duplicate[0]
  assert.throws(()=>check(duplicate,note))
  for (const status of ['PENDING','BLOCKED','ACTIVE','SKIP']) {
    const copy = structuredClone(test)
    copy[0][1] = status
    assert.throws(()=>check(copy,note))
  }
  console.log('Checker self-tests passed using in-memory fixtures.')
}
const [header,...lines] = read('docs/deep-analysis-execution.tsv').trimEnd().split(/\r?\n/)
assert.equal(header, 'id\tstatus\tevidence\tactual')
const result = check(lines.map(line => line.split('\t')), read)
console.log(result.completed+'/25 gates documented. '+(result.next ? 'Next unfinished item '+result.next : 'All rows documented. Review final verification report.'))
