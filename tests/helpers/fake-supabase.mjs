// Fake Supabase in-memory untuk route test pengelolaan akun.
// Mencatat setiap insert ke system_logs dan setiap pemanggilan Admin API, tanpa jaringan.
import { register } from 'node:module'

register('./route-hooks.mjs', import.meta.url)

export function createFakeSupabase({ session, profiles = {}, users = {}, passwords = {} } = {}) {
    const state = {
        session, // { id, email } atau null
        profiles: { ...profiles }, // id -> { role }
        users: { ...users }, // id -> { email }
        logs: [],
        calls: [],
        fail: {}, // createUser, deleteUser, updateUserById, profileUpsert, profileUpdate, audit
    }

    const result = (data, error = null) => ({ data, error })

    function handle(q) {
        state.calls.push({ kind: 'db', table: q.table, op: q.op, payload: q.payload, filters: { ...q.filters } })
        if (q.table === 'system_logs' && q.op === 'insert') {
            if (state.fail.audit) return result(null, { message: 'insert ditolak (fake)' })
            state.logs.push(...q.payload)
            return result(null)
        }
        if (q.table === 'system_logs' && q.op === 'select') {
            const rows = state.logs.filter(r => (!q.filters.gte || r.created_at >= q.filters.gte) && (!q.filters.lt || r.created_at < q.filters.lt))
            const [from, to] = q.filters.range ?? [0, rows.length - 1]
            return result(rows.slice(from, to + 1))
        }
        if (q.table === 'profiles') {
            const id = q.filters.id ?? q.payload?.id
            if (q.op === 'select') return result(state.profiles[id] ? { role: state.profiles[id].role } : null)
            if (q.op === 'upsert') {
                if (state.fail.profileUpsert) return result(null, { message: 'upsert gagal (fake)' })
                state.profiles[id] = { role: q.payload.role }
                return result({ role: q.payload.role })
            }
            if (q.op === 'update') {
                if (state.fail.profileUpdate) return result(null, { message: 'update gagal (fake)' })
                if (!state.profiles[id]) return result([])
                Object.assign(state.profiles[id], q.payload)
                return result([{ id }])
            }
        }
        throw new Error(`fake: query tidak didukung ${q.table}.${q.op}`)
    }

    function from(table) {
        const q = { table, op: 'select', payload: undefined, filters: {} }
        const run = () => Promise.resolve().then(() => handle(q))
        const builder = {
            select() { return builder },
            insert(payload) { q.op = 'insert'; q.payload = payload; return builder },
            update(payload) { q.op = 'update'; q.payload = payload; return builder },
            upsert(payload) { q.op = 'upsert'; q.payload = payload; return builder },
            eq(key, value) { q.filters[key] = value; return builder },
            order() { return builder },
            gte(_key, value) { q.filters.gte = value; return builder },
            lt(_key, value) { q.filters.lt = value; return builder },
            range(from, to) { q.filters.range = [from, to]; return builder },
            single: run,
            maybeSingle: run,
            then(onOk, onErr) { return run().then(onOk, onErr) },
        }
        return builder
    }

    let nextId = 0x100
    const authAdmin = {
        async createUser({ email }) {
            state.calls.push({ kind: 'auth', fn: 'createUser', email })
            if (state.fail.createUser) return result({ user: null }, { message: 'User already registered' })
            const id = `aaaaaaaa-aaaa-4aaa-8aaa-${(nextId++).toString(16).padStart(12, '0')}`
            state.users[id] = { email }
            return result({ user: { id, email } })
        },
        async deleteUser(id) {
            state.calls.push({ kind: 'auth', fn: 'deleteUser', id })
            if (state.fail.deleteUser) return result(null, { message: 'delete gagal (fake)' })
            delete state.users[id]
            return result(null)
        },
        async updateUserById(id, attrs) {
            state.calls.push({ kind: 'auth', fn: 'updateUserById', id, keys: Object.keys(attrs) })
            if (state.fail.updateUserById) return result(null, { message: 'update gagal (fake)' })
            return result({ user: { id } })
        },
        async getUserById(id) {
            state.calls.push({ kind: 'auth', fn: 'getUserById', id })
            const u = state.users[id]
            return u ? result({ user: { id, email: u.email } }) : result({ user: null }, { message: 'User not found' })
        },
    }

    globalThis.__fakeSupabase = {
        admin: { from, auth: { admin: authAdmin } },
        server: {
            from,
            auth: {
                // Hanya untuk test regresi /api/auth/login: passwords = { email: password }.
                async signInWithPassword({ email, password }) {
                    const id = Object.keys(state.users).find(k => state.users[k].email === email)
                    return id && passwords[email] === password
                        ? result({ user: { id, email } })
                        : result({ user: null }, { message: 'Invalid login credentials', status: 400, code: 'invalid_credentials' })
                },
                async signOut() {
                    return result(null)
                },
                async getUser() {
                    return state.session
                        ? result({ user: { id: state.session.id, email: state.session.email } })
                        : result({ user: null }, { message: 'Auth session missing!' })
                },
            },
        },
    }
    return state
}

export function jsonRequest(method, url, body, headers = {}) {
    return new Request(`http://localhost${url}`, {
        method,
        headers: { 'content-type': 'application/json', origin: 'http://localhost', host: 'localhost', ...headers },
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })
}
