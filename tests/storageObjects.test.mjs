import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicObjectPaths } from '../src/lib/storageObjects.ts'

const base = 'https://x.supabase.co/storage/v1/object/public/'

test('publicObjectPaths hanya mengambil objek di bucket yang diminta', () => {
    assert.deepEqual(publicObjectPaths('news_images', [
        `${base}news_images/covers/a%20b.jpg?t=1`,
        `${base}news_images/gallery/c.png`,
        `${base}news_images/gallery/c.png`,
        `${base}pengurus_photos/profiles/d.jpg`,
        '/img/profile/imm.jpeg',
        'https://pwmu.co/foto.jpg',
        '',
        null,
        undefined,
    ]), ['covers/a b.jpg', 'gallery/c.png'])
})

test('publicObjectPaths kosong bila tidak ada objek Storage', () => {
    assert.deepEqual(publicObjectPaths('ekowir_images', ['/img/x.png', `${base}ekowir_images/`]), [])
})
