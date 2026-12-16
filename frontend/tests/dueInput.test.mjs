import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fromDueInput, toDueInput } from '../src/utils/dueInput.js'

test('tenggat dibaca dan ditulis sebagai WIB, nilai tak berubah tetap persis', () => {
  const original = '2030-01-01T16:30:45.123456Z'
  assert.equal(toDueInput(original), '2030-01-01T23:30')
  assert.equal(fromDueInput('2030-01-01T23:30', original), original)
  assert.equal(fromDueInput('2030-01-02T08:00', original), '2030-01-02T08:00:00+07:00')
  assert.equal(fromDueInput('', original), null)
})
