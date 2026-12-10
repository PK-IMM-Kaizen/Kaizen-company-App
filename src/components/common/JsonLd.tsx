import { serializeJsonLd } from '../../lib/jsonLd'

// Renders schema.org structured data. Type the object with `schema-dts` at the call site.
export default function JsonLd({ data }: { data: object | object[] }) {
    return (
        <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
        />
    )
}
