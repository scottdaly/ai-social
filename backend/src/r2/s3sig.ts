import { createHmac, createHash } from 'node:crypto'

function hmac(key: Buffer | string, data: string) {
  return createHmac('sha256', key).update(data, 'utf8').digest()
}

function sha256Hex(data: Buffer | string) {
  return createHash('sha256').update(data).digest('hex')
}

function toAmzDate(d: Date) {
  const yyyy = d.getUTCFullYear()
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  const HH = String(d.getUTCHours()).padStart(2, '0')
  const MM = String(d.getUTCMinutes()).padStart(2, '0')
  const SS = String(d.getUTCSeconds()).padStart(2, '0')
  return {
    date: `${yyyy}${mm}${dd}`,
    amz: `${yyyy}${mm}${dd}T${HH}${MM}${SS}Z`
  }
}

export type SigV4Input = {
  method: string
  url: URL
  region: string
  service: string
  accessKeyId: string
  secretAccessKey: string
  headers?: Record<string, string>
  payloadSha256: string
}

export function signAwsV4(input: SigV4Input) {
  const { method, url, region, service, accessKeyId, secretAccessKey } = input
  const headers = Object.fromEntries(Object.entries(input.headers || {}).map(([k, v]) => [k.toLowerCase(), v]))
  headers['host'] = url.host
  headers['x-amz-content-sha256'] = input.payloadSha256
  const now = new Date()
  const { date, amz } = toAmzDate(now)
  headers['x-amz-date'] = amz

  const signedHeadersList = Object.keys(headers).sort()
  const canonicalHeaders = signedHeadersList.map(h => `${h}:${headers[h].trim()}`).join('\n') + '\n'
  const canonicalQuery = url.searchParams.toString()
  const canonicalRequest = [
    method.toUpperCase(),
    url.pathname,
    canonicalQuery,
    canonicalHeaders,
    signedHeadersList.join(';'),
    input.payloadSha256
  ].join('\n')

  const scope = `${date}/${region}/${service}/aws4_request`
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amz,
    scope,
    sha256Hex(Buffer.from(canonicalRequest, 'utf8')),
  ].join('\n')

  const kDate = hmac(Buffer.from('AWS4' + secretAccessKey, 'utf8'), date)
  const kRegion = hmac(kDate, region)
  const kService = hmac(kRegion, service)
  const kSigning = hmac(kService, 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex')
  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeadersList.join(';')}, Signature=${signature}`

  return { headers, authorization }
}

export function sha256HexOfBuffer(buf: Buffer) { return sha256Hex(buf) }
