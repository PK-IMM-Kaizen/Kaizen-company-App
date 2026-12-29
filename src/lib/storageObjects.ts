// Object names in `bucket` for public Storage URLs. Anything else (static /img paths, other
// buckets, external links, empty) is skipped, so a delete can never remove a file it does not own.
export const publicObjectPaths = (bucket: string, values: unknown[]): string[] => {
    const marker = `/storage/v1/object/public/${bucket}/`
    const paths = values.flatMap((v) => {
        if (typeof v !== 'string') return []
        const i = v.indexOf(marker)
        return i === -1 ? [] : [decodeURIComponent(v.slice(i + marker.length).split('?')[0])]
    })
    return [...new Set(paths.filter(Boolean))]
}
