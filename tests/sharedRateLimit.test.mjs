import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rateLimitKey, sharedRateLimitHit, sharedRateLimitPeek, sharedRateLimitReset } from '../src/lib/sharedRateLimit.ts'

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

test('sharedRateLimitPeek: memanggil rate_limit_peek; error -> null', async () => {
    let seen
    const c = () => ({ rpc: async (fn, args) => { seen = { fn, args }; return { data: false, error: null } } })
    assert.equal(await sharedRateLimitPeek(c, 'k', 10, 900), false)
    assert.deepEqual(seen, { fn: 'rate_limit_peek', args: { p_key: 'k', p_max: 10, p_window_seconds: 900 } })
    assert.equal(await sharedRateLimitPeek(client({ data: null, error: { message: 'x' } }), 'k', 10, 900), null)
})

test('sharedRateLimitReset: true bila berhasil, null bila error atau exception', async () => {
    let seen
    const c = () => ({ rpc: async (fn, args) => { seen = { fn, args }; return { data: null, error: null } } })
    assert.equal(await sharedRateLimitReset(c, 'k'), true)
    assert.deepEqual(seen, { fn: 'rate_limit_reset', args: { p_key: 'k' } })
    assert.equal(await sharedRateLimitReset(client({ data: null, error: { message: 'x' } }), 'k'), null)
    assert.equal(await sharedRateLimitReset(() => { throw new Error('down') }, 'k'), null)
})
