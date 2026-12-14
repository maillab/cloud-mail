import test from 'node:test'
import assert from 'node:assert/strict'
import {mailEntry} from '../src/utils/mail-entry.js'

test('public and admin navigation keeps language and returns to the archive origin', () => {
  const login = mailEntry('https://temp.okkmail.cc/find?address=private', '/login', 'ar')
  assert.equal(login, 'https://panel.okkmail.cc/login?lang=ar')
  assert.equal(mailEntry(login, '/find', 'ar'), 'https://temp.okkmail.cc/find?lang=ar')
})

test('other deployments keep their own login host and port', () => {
  assert.equal(mailEntry('https://temp.example.org', '/login'), 'https://box.example.org/login')
  assert.equal(mailEntry('http://localhost:8080', '/find'), 'http://localhost:8080/find')
})
