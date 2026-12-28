import type { ChangeEvent } from 'react'

import type { FieldName, FormValues } from '../../../lib/dadRegistration'

// Aturan validasi dipakai bersama dengan server (/api/dad/register).
export {
    validators,
    maxFotoSize,
    maxBuktiSize,
    type FieldName,
    type FormValues,
    type FieldErrors
} from '../../../lib/dadRegistration'

export type FieldBinding = {
    id: string
    name: string
    value: string
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void
    onBlur: () => void
    'aria-invalid': boolean
    'aria-describedby'?: string
}
export type BindFn = (name: FieldName) => FieldBinding

export const steps: { title: string; fields: FieldName[] }[] = [
    { title: 'Data diri', fields: ['namaLengkap', 'nomorHp', 'tempatLahir', 'tanggalLahir'] },
    { title: 'Kampus', fields: ['nim', 'prodi', 'asal', 'alamatSekarang'] },
    { title: 'Foto', fields: [] },
    { title: 'Pembayaran', fields: [] }
]

export const stepFoto = 2
export const stepBayar = 3
export const lastStep = steps.length - 1

export const initialValues: FormValues = {
    namaLengkap: '',
    nomorHp: '',
    tempatLahir: '',
    tanggalLahir: '',
    nim: '',
    prodi: '',
    asal: '',
    alamatSekarang: ''
}
