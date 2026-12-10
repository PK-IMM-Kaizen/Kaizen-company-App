// Serialize JSON-LD for <script type="application/ld+json">. JSON.stringify alone does not
// escape "<", so a value such as "</script><script>..." (e.g. a news title) would break out
// of the script element and execute. See node_modules/next/dist/docs/app/guides/json-ld.md.
export function serializeJsonLd(data: unknown): string {
    return JSON.stringify(data).replace(/</g, '\\u003c')
}
