// Data pendaftar DAD untuk dashboard: pemetaan baris, ekspor CSV, dan ringkasan detail (ZIP).
// Signed URL hanya untuk tampilan. File ekspor memuat path objek, karena signed URL berisi token
// yang bisa dipakai siapa pun yang memegang file selama token berlaku.

export interface DadRegistrant {
    id: string
    namaLengkap: string
    nomorHp: string
    asal: string
    tempatLahir: string
    tanggalLahir: string
    tempatTanggalLahir: string
    nim: string
    alamat_sekarang: string
    prodi: string
    fotoUrl: string
    fotoPath: string
    buktiPembayaranPath: string
    buktiPembayaranUrl: string | null
    status: 'pending' | 'verified' | 'rejected'
    createdAt: string
}

// Object name inside the bucket. Older rows store the full public URL; newer rows store only the name.
export const storagePath = (bucket: string, value: unknown): string => {
    if (typeof value !== 'string' || !value) return ''
    const marker = `/storage/v1/object/public/${bucket}/`
    const i = value.indexOf(marker)
    if (i !== -1) return decodeURIComponent(value.slice(i + marker.length).split('?')[0])
    return /^https?:\/\//.test(value) ? '' : value
}

// CSV opened in Excel: a cell starting with = + - @ (or tab/CR) would run as a formula.
export const csvCell = (text: unknown) => {
    const v = String(text ?? '')
    return `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`
}

// Path bukti pembayaran untuk file ekspor: `dad_payments/<nama-objek>`, atau '' bila tidak ada.
export const buktiExportPath = (item: Pick<DadRegistrant, 'buktiPembayaranPath'>) =>
    item.buktiPembayaranPath ? `dad_payments/${item.buktiPembayaranPath}` : ''

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toDadRegistrant(item: any, signedFoto: Map<string, string>, signedBukti: Map<string, string>): DadRegistrant {
    const fotoPath = storagePath('dad_photos', item.foto_url)
    const buktiPath = storagePath('dad_payments', item.bukti_pembayaran_path)
    const fotoUrl = (fotoPath && signedFoto.get(fotoPath)) || ''
    const buktiUrl = (buktiPath && signedBukti.get(buktiPath)) || null

    return {
        id: item.id,
        namaLengkap: item.nama_lengkap || '-',
        nomorHp: item.nomor_hp || '-',
        asal: item.asal || '-',
        tempatLahir: item.tempat_lahir || '',
        tanggalLahir: item.tanggal_lahir || '',
        tempatTanggalLahir: item.tempat_lahir && item.tanggal_lahir
            ? `${item.tempat_lahir}, ${item.tanggal_lahir}`
            : item.tempat_tanggal_lahir || '-',
        nim: item.nim || '-',
        alamat_sekarang: item.alamat_sekarang || '-',
        prodi: item.prodi || '-',
        fotoUrl: fotoUrl,
        fotoPath,
        buktiPembayaranPath: buktiPath,
        buktiPembayaranUrl: buktiUrl,
        status: item.status || 'pending',
        createdAt: item.created_at
            ? new Date(item.created_at).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'long',
                year: 'numeric'
            })
            : '-'
    }
}

export const buildCsvContent = (items: DadRegistrant[]): string => {
    const delimiter = ';'
    const headerArray = [
        'ID',
        'Nama Lengkap',
        'No. WhatsApp/HP',
        'NIM',
        'Asal',
        'Tempat & Tanggal Lahir',
        'Alamat Sekarang',
        'Prodi',
        'Status',
        'Tanggal Daftar',
        // Judul lama dipertahankan agar kompatibel; isinya path objek, bukan URL.
        'URL Bukti Pembayaran'
    ]
    const headers = headerArray.join(delimiter) + '\n'

    const rows = items
        .map(r => {
            const clean = csvCell
            return [
                clean(r.id),
                clean(r.namaLengkap),
                clean(r.nomorHp),
                clean(r.nim),
                clean(r.asal),
                clean(r.tempatTanggalLahir),
                clean(r.alamat_sekarang),
                clean(r.prodi),
                clean(r.status),
                clean(r.createdAt),
                clean(buktiExportPath(r) || '-')
            ].join(delimiter)
        })
        .join('\n')

    return '\uFEFF' + headers + rows
}

export const buildDetailSummary = (item: DadRegistrant): string => {
    const statusLabel = item.status === 'verified' ? 'Lolos Verifikasi' : item.status === 'rejected' ? 'Ditolak' : 'Menunggu'
    return [
        'DATA DETAIL CALON PESERTA DAD',
        '==============================',
        `ID               : ${item.id}`,
        `Nama Lengkap     : ${item.namaLengkap}`,
        `No. WhatsApp/HP  : ${item.nomorHp}`,
        `NIM              : ${item.nim}`,
        `Program Studi    : ${item.prodi}`,
        `Tempat, Tgl Lahir: ${item.tempatTanggalLahir}`,
        `Asal Daerah      : ${item.asal}`,
        `Domisili Sekarang: ${item.alamat_sekarang}`,
        `Status           : ${statusLabel}`,
        `Tanggal Daftar   : ${item.createdAt}`,
        `Bukti Pembayaran : ${buktiExportPath(item) || 'Belum diunggah'}`
    ].join('\n')
}
