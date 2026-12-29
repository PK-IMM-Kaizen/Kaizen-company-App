import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rateLimitKey, sharedRateLimitHit, sharedRateLimitReserve, sharedRateLimitReset, sharedRateLimitSettle } from '../src/lib/sharedRateLimit.ts'

const client = (result) => () => ({ rpc: async (fn, args) => ({ ...result, _fn: fn, _args: args }) })

test('rateLimitKey: hash, bukan nilai mentah, dan tidak peka huruf/spasi', () => {
    const k = rateLimitKey('login-email', ' Admin@Example.org ')
    assert.match(k, /^login-email:[0-9a-f]{32}$/)
    assert.ok(!k.includes('example'))
    assert.equal(k, rateLimitKey('login-email', 'admin@example.org'))
    assert.notEqual(k, rateLimitKey('login-ip', 'admin@example.org'))
})

test('sharedRateLimitHit: meneruskan argumen ke rate_limit_hit', async () => {
    let seen
    const c = () => ({ rpc: async (fn, args) => { seen = { fn, args }; return { data: true, error: null } } })
    assert.equal(await sharedRateLimitHit(c, 'k', 5, 60), true)
    assert.deepEqual(seen, { fn: 'rate_limit_hit', args: { p_key: 'k', p_max: 5, p_window_seconds: 60 } })
})

test('sharedRateLimitHit: false diteruskan (melewati batas)', async () => {
    assert.equal(await sharedRateLimitHit(client({ data: false, error: null }), 'k', 1, 60), false)
})

test('sharedRateLimitHit: error, data aneh, atau exception -> null (pakai batas memori)', async () => {
    assert.equal(await sharedRateLimitHit(client({ data: null, error: { message: 'function does not exist' } }), 'k', 1, 60), null)
    assert.equal(await sharedRateLimitHit(client({ data: 'yes', error: null }), 'k', 1, 60), null)
    assert.equal(await sharedRateLimitHit(() => { throw new Error('not configured') }, 'k', 1, 60), null)
})

test('sharedRateLimitReserve: uuid -> id, null -> blocked, error/aneh/exception -> null', async () => {
    const id = '3f1c2b9e-8a41-4d7e-9b2a-0c5d6e7f8a9b'
    let seen
    const c = (data) => () => ({ rpc: async (fn, args) => { seen = { fn, args }; return { data, error: null } } })
    assert.equal(await sharedRateLimitReserve(c(id), 'ip', 30, 'em', 10, 900), id)
    assert.deepEqual(seen, { fn: 'rate_limit_reserve', args: { p_ip_key: 'ip', p_ip_max: 30, p_email_key: 'em', p_email_max: 10, p_window_seconds: 900 } })
    assert.equal(await sharedRateLimitReserve(c(id), 'ip', 30, null, 10, 900), id)
    assert.deepEqual(seen.args, { p_ip_key: 'ip', p_ip_max: 30, p_email_key: null, p_email_max: null, p_window_seconds: 900 })
    assert.equal(await sharedRateLimitReserve(c(null), 'ip', 30, 'em', 10, 900), 'blocked')
    assert.equal(await sharedRateLimitReserve(c('bukan-uuid'), 'ip', 30, 'em', 10, 900), null)
    assert.equal(await sharedRateLimitReserve(client({ data: null, error: { message: 'x' } }), 'ip', 30, 'em', 10, 900), null)
    assert.equal(await sharedRateLimitReserve(() => { throw new Error('down') }, 'ip', 30, 'em', 10, 900), null)
})

test('sharedRateLimitSettle: commit/release memanggil RPC yang benar; tanpa id tidak memanggil apa pun', async () => {
    const calls = []
    const c = () => ({ rpc: async (fn, args) => { calls.push({ fn, args }); return { data: true, error: null } } })
    assert.equal(await sharedRateLimitSettle(c, 'r1', 'commit'), true)
    assert.equal(await sharedRateLimitSettle(c, 'r2', 'release'), true)
    assert.equal(await sharedRateLimitSettle(c, null, 'release'), null)
    assert.deepEqual(calls, [{ fn: 'rate_limit_commit', args: { p_id: 'r1' } }, { fn: 'rate_limit_release', args: { p_id: 'r2' } }])
    assert.equal(await sharedRateLimitSettle(client({ data: null, error: { message: 'x' } }), 'r3', 'commit'), null)
})

test('sharedRateLimitReset: true bila berhasil, null bila error atau exception', async () => {
    let seen
    const c = () => ({ rpc: async (fn, args) => { seen = { fn, args }; return { data: null, error: null } } })
    assert.equal(await sharedRateLimitReset(c, 'k'), true)
    assert.deepEqual(seen, { fn: 'rate_limit_reset', args: { p_key: 'k' } })
    assert.equal(await sharedRateLimitReset(client({ data: null, error: { message: 'x' } }), 'k'), null)
    assert.equal(await sharedRateLimitReset(() => { throw new Error('down') }, 'k'), null)
})
