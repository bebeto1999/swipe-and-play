import { describe, expect, it } from 'vitest';
import { EMPTY_SHA256, amzDate, signRequest, uriEncode } from './sigv4';

// AWS's published Signature Version 4 examples for S3 ("Examples: Signature Calculations in AWS
// Signature Version 4", header-based auth), with the documented example key pair.
const credentials = { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' };
const now = new Date('2013-05-24T00:00:00Z');
const common = { region: 'us-east-1', service: 's3', credentials, now };

describe('SigV4 for the media upload (step 28)', () => {
  it('signs AWS’s GET Object example', () => {
    const signed = signRequest({ ...common, method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'), headers: { Range: 'bytes=0-9' }, payloadHash: EMPTY_SHA256 });
    expect(signed.canonicalRequest).toBe(
      ['GET', '/test.txt', '', 'host:examplebucket.s3.amazonaws.com', 'range:bytes=0-9', `x-amz-content-sha256:${EMPTY_SHA256}`, 'x-amz-date:20130524T000000Z', '', 'host;range;x-amz-content-sha256;x-amz-date', EMPTY_SHA256].join('\n'),
    );
    expect(signed.signature).toBe('f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
    expect(signed.headers.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
    expect(signed.headers.host, 'fetch sets Host itself').toBeUndefined();
    expect(signed.headers['x-amz-date']).toBe('20130524T000000Z');
  });

  it('signs AWS’s GET Bucket (list objects) example, query sorted', () => {
    const signed = signRequest({ ...common, method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/?prefix=J&max-keys=2'), payloadHash: EMPTY_SHA256 });
    expect(signed.canonicalRequest.split('\n')[2]).toBe('max-keys=2&prefix=J');
    expect(signed.signature).toBe('34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7');
  });

  it('encodes as S3 wants and formats the date', () => {
    expect(uriEncode("a b+c!*'()")).toBe('a%20b%2Bc%21%2A%27%28%29');
    expect(uriEncode('clips/a.mp4', true)).toBe('clips/a.mp4');
    expect(amzDate(new Date('2026-11-18T17:05:09.123Z'))).toBe('20261118T170509Z');
  });

  it('never puts the secret in what it sends', () => {
    const signed = signRequest({ ...common, method: 'PUT', url: new URL('https://acct.r2.cloudflarestorage.com/bucket/clips/a.12345678.mp4'), headers: { 'content-type': 'video/mp4' }, payloadHash: EMPTY_SHA256 });
    expect(JSON.stringify(signed.headers)).not.toContain(credentials.secretAccessKey);
    expect(signed.headers.authorization).toContain('SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date');
  });
});
